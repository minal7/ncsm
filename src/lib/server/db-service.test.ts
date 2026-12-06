import { describe, it, expect } from "vitest";
import { Timestamp } from "firebase-admin/firestore";
import type { DirectMessage } from "@/types";
import { DbApiError, runDbOperation } from "./db-service";

// We test the public API surface through runDbOperation with a mock Firestore.
// This validates input parsing, validation, and error handling without a real DB.

function mockFirestore() {
  // Minimal Firestore mock that tracks calls without hitting a real backend.
  const docs = new Map<string, Record<string, unknown>>();

  const mockDocRef = (path: string) => ({
    id: path.split("/").pop() || "",
    path,
    get: async () => {
      const data = docs.get(path);
      return {
        exists: !!data,
        id: path.split("/").pop() || "",
        data: () => data || undefined,
        ref: mockDocRef(path),
      };
    },
    set: async (value: Record<string, unknown>) => {
      docs.set(path, value);
    },
    update: async (value: Record<string, unknown>) => {
      const existing = docs.get(path) || {};
      docs.set(path, { ...existing, ...value });
    },
    delete: async () => {
      docs.delete(path);
    },
    collection: (name: string) => mockCollectionRef(`${path}/${name}`),
  });

  const mockCollectionRef = (path: string): Record<string, unknown> => ({
    doc: (id?: string) => {
      const docId = id || `auto_${Date.now()}_${Math.random()}`;
      return mockDocRef(`${path}/${docId}`);
    },
    add: async (data: Record<string, unknown>) => {
      const id = `auto_${Date.now()}_${Math.random()}`;
      docs.set(`${path}/${id}`, data);
      return { id };
    },
    where: () => ({
      get: async () => ({ docs: [], size: 0, empty: true }),
      where: () => ({
        get: async () => ({ docs: [], size: 0, empty: true }),
      }),
    }),
    orderBy: () => ({
      limit: () => ({
        get: async () => ({ docs: [], size: 0, empty: true }),
      }),
      get: async () => {
        const paths = [...docs.keys()].filter(key => key.slice(0, key.lastIndexOf("/")) === path);
        const rows = await Promise.all(paths.map(key => mockDocRef(key).get()));
        return { docs: rows, size: rows.length, empty: rows.length === 0 };
      },
    }),
    get: async () => ({ docs: [], size: 0, empty: true }),
    select: () => ({
      get: async () => ({ docs: [], size: 0, empty: true }),
    }),
  });

  return {
    collection: (name: string) => mockCollectionRef(name),
    collectionGroup: () => ({
      where: () => ({
        get: async () => ({ docs: [], size: 0, empty: true }),
      }),
    }),
    batch: () => {
      const ops: Array<() => void> = [];
      return {
        set: () => ops.push(() => {}),
        update: () => ops.push(() => {}),
        delete: () => ops.push(() => {}),
        commit: async () => {},
      };
    },
    runTransaction: async <T>(fn: (tx: unknown) => Promise<T>) => {
      const tx = {
        get: async (ref: { get: () => Promise<unknown> }) => ref.get(),
        getAll: (...refs: { get: () => Promise<unknown> }[]) => Promise.all(refs.map(ref => ref.get())),
        set: (ref: { path: string }, value: Record<string, unknown>) => docs.set(ref.path, value),
        update: (ref: { path: string }, value: Record<string, unknown>) =>
          docs.set(ref.path, { ...docs.get(ref.path), ...value }),
        delete: () => {},
      };
      return fn(tx);
    },
    _docs: docs,
  } as unknown;
}

describe("DbApiError", () => {
  it("creates error with status, message, and code", () => {
    const err = new DbApiError(400, "test error", "test_code");
    expect(err).toBeInstanceOf(Error);
    expect(err.status).toBe(400);
    expect(err.message).toBe("test error");
    expect(err.code).toBe("test_code");
  });

  it("defaults code to bad_request", () => {
    const err = new DbApiError(400, "test");
    expect(err.code).toBe("bad_request");
  });
});

describe("runDbOperation", () => {
  const db = mockFirestore();

  describe("direct message receipts", () => {
    const first = new Timestamp(1700000000, 1000);
    const second = new Timestamp(1700000000, 2000);

    function thread() {
      const db = mockFirestore() as { _docs: Map<string, Record<string, unknown>> };
      const path = "conversations/thread";
      db._docs.set(path, {
        participants: ["sender", "recipient"], lastMessage: "Second", lastMessageTime: second,
        unreadCounts: { sender: 0, recipient: 2 },
      });
      db._docs.set(`${path}/messages/one`, { senderId: "sender", content: "First", timestamp: first });
      db._docs.set(`${path}/messages/two`, { senderId: "sender", content: "Second", timestamp: second });
      const request = (operation: string, authUid: string, payload: Record<string, unknown>) =>
        runDbOperation({ db: db as never, operation, authUid, payload });
      const deliver = (token: string, uid = "recipient") => request("acknowledgeMessageDeliveries", uid, {
        userId: uid, deliveries: [{ conversationId: "thread", token }],
      });
      const view = (messageIds?: string[], uid = "recipient") => request("markConversationRead", uid, {
        userId: uid, conversationId: "thread", messageIds,
      });
      const list = async (uid = "sender") => {
        const result = await request("listMessages", uid, { conversationId: "thread" }) as { messages: DirectMessage[] };
        return result.messages;
      };
      return { docs: db._docs, path, deliver, view, list };
    }

    it("confirms delivery only for a received inbox snapshot and preserves unread counts", async () => {
      const { docs, path, deliver, list } = thread();
      await deliver(second.valueOf(), "sender");
      expect((await list()).map(m => m.receipt)).toEqual(["sent", "sent"]);
      await deliver(first.valueOf());
      await deliver(new Timestamp(second.seconds + 1, 0).valueOf());
      expect((await list()).map(m => m.receipt)).toEqual(["delivered", "sent"]);
      await deliver(second.valueOf());
      await deliver(first.valueOf());
      expect((await list()).map(m => m.receipt)).toEqual(["delivered", "delivered"]);
      expect(docs.get(path)?.unreadCounts).toEqual({ sender: 0, recipient: 2 });
      expect((await list("recipient")).every(m => m.viewed === false && m.receipt === undefined)).toBe(true);
    });

    it("keeps private views private across opt-in, retries, and subsequent opt-out", async () => {
      const { docs, path, view, list } = thread();
      await view(["one", "one"]);
      expect(docs.get(path)?.unreadCounts).toEqual({ sender: 0, recipient: 2 });
      docs.set("users/recipient", { privacySettings: { sendReadReceipts: true } });
      await view(["one", "two"]);
      docs.set("users/recipient", { privacySettings: { sendReadReceipts: false } });
      await view(["two"]);
      const sent = await list();
      expect(sent.map(m => m.receipt)).toEqual(["delivered", "read"]);
      expect(sent.every(m => !("viewed" in m) && !("readReceiptShared" in m))).toBe(true);
      expect((await list("recipient")).map(m => m.viewed)).toEqual([true, true]);
      expect(docs.get(path)?.unreadCounts).toEqual({ sender: 0, recipient: 0 });
    });

    it("reserves acknowledgments for participants and prevents senders from reading their own messages", async () => {
      const { view, deliver, list } = thread();
      await expect(view(["one"], "outsider")).rejects.toMatchObject({ status: 403 });
      await expect(deliver(second.valueOf(), "outsider")).rejects.toMatchObject({ status: 403 });
      await view(["one"], "sender");
      expect((await list()).map(m => m.receipt)).toEqual(["sent", "sent"]);
    });

    it("continues to clear badges for older clients without creating read receipts", async () => {
      const { docs, path, view, list } = thread();
      docs.set("users/recipient", { privacySettings: { sendReadReceipts: true } });
      await view();
      expect(docs.get(path)?.unreadCounts).toEqual({ sender: 0, recipient: 0 });
      expect((await list()).map(m => m.receipt)).toEqual(["sent", "sent"]);
    });
  });

  it.each([
    [false, false], [false, true], [true, false], [true, true],
  ])("handles standard text with sender key %s and recipient key %s", async (senderKey, recipientKey) => {
    const seededDb = mockFirestore() as { _docs: Map<string, Record<string, unknown>> };
    const conversation = { participants: ["u1", "u2"] };
    seededDb._docs.set("conversations/thread", conversation);
    if (senderKey) seededDb._docs.set("users/u1", { e2eePublicKey: "sender-key" });
    if (recipientKey) seededDb._docs.set("users/u2", { e2eePublicKey: "recipient-key" });

    const send = runDbOperation({
      db: seededDb as never,
      operation: "sendMessage",
      authUid: "u1",
      payload: { conversationId: "thread", senderId: "u1", payload: { content: "See you there" } },
    }) as Promise<{ id: string }>;

    if (senderKey && recipientKey) {
      await expect(send).rejects.toMatchObject({ status: 409, code: "message_encryption_required" });
      expect(seededDb._docs.get("conversations/thread")).toEqual(conversation);
      expect([...seededDb._docs.keys()].some(path => path.includes("/messages/"))).toBe(false);
      return;
    }

    const { id } = await send;
    expect(seededDb._docs.get(`conversations/thread/messages/${id}`)).toMatchObject({ content: "See you there", encrypted: false });
    expect(seededDb._docs.get("conversations/thread")).toMatchObject({ lastMessage: "See you there", lastMessageEncrypted: false });
  });

  it("stores encrypted messages without copying their plaintext into the inbox preview", async () => {
    const seededDb = mockFirestore() as { _docs: Map<string, Record<string, unknown>> };
    seededDb._docs.set("conversations/thread", { participants: ["u1", "u2"] });
    const result = await runDbOperation({
      db: seededDb as never,
      operation: "sendMessage",
      authUid: "u1",
      payload: {
        conversationId: "thread",
        senderId: "u1",
        payload: {
          content: "Private text from an older client",
          previewText: "Private text from an older client",
          encryptedPayload: {
            ciphertext: "wrapped-message",
            iv: "message-iv",
            senderPublicKey: "sender-key",
            recipientPublicKey: "recipient-key",
          },
        },
      },
    }) as { id: string };

    expect(seededDb._docs.get("conversations/thread")).toMatchObject({
      lastMessage: "Encrypted message",
      lastMessageEncrypted: true,
    });
    expect(seededDb._docs.get(`conversations/thread/messages/${result.id}`)).toMatchObject({
      content: "",
      encrypted: true,
      ciphertext: "wrapped-message",
    });
  });

  describe("input validation", () => {
    it("rejects unsupported operations", async () => {
      await expect(
        runDbOperation({ db: db as never, operation: "nonexistent", payload: {}, authUid: "u1" })
      ).rejects.toThrow("Unsupported DB operation");
    });

    it("rejects non-object payloads", async () => {
      await expect(
        runDbOperation({ db: db as never, operation: "listPosts", payload: "bad", authUid: "u1" })
      ).rejects.toThrow("payload must be an object");
    });

    it("coerces null payload to empty object (handled by fallback)", async () => {
      // null payload falls back to {} via `payload || {}` in runDbOperation
      const result = await runDbOperation({ db: db as never, operation: "listPosts", payload: null, authUid: "u1" });
      expect(result).toEqual({ posts: [] });
    });
  });

  describe("listPosts", () => {
    it("returns empty list from empty collection", async () => {
      const result = await runDbOperation({
        db: db as never,
        operation: "listPosts",
        payload: {},
        authUid: "u1",
      });
      expect(result).toEqual({ posts: [] });
    });
  });

  describe("getPost", () => {
    it("returns null for non-existent post", async () => {
      const result = await runDbOperation({
        db: db as never,
        operation: "getPost",
        payload: { postId: "nonexistent" },
        authUid: "u1",
      });
      expect(result).toEqual({ post: null });
    });

    it("rejects missing postId", async () => {
      await expect(
        runDbOperation({ db: db as never, operation: "getPost", payload: {}, authUid: "u1" })
      ).rejects.toThrow("postId must be a string");
    });

    it("rejects invalid postId characters", async () => {
      await expect(
        runDbOperation({
          db: db as never,
          operation: "getPost",
          payload: { postId: "../escape" },
          authUid: "u1",
        })
      ).rejects.toThrow("invalid characters");
    });
  });

  describe("getUser", () => {
    it("returns null for non-existent user", async () => {
      const result = await runDbOperation({
        db: db as never,
        operation: "getUser",
        payload: { uid: "nonexistent" },
        authUid: "u1",
      });
      expect(result).toEqual({ user: null });
    });

    it("applies profile visibility without hiding the public messaging key", async () => {
      const seededDb = mockFirestore() as { _docs: Map<string, Record<string, unknown>> };
      seededDb._docs.set("users/u1", {
        displayName: "Owner",
        email: "owner@example.test",
        location: "Test City",
        bio: "My bio",
        e2eePublicKey: "public-key",
        privacySettings: { profilePublic: false, showLocation: true, showEmail: true, sendReadReceipts: true },
      });
      const request = { db: seededDb as never, operation: "getUser", payload: { uid: "u1" } };

      const peer = await runDbOperation({ ...request, authUid: "u2" }) as { user: Record<string, unknown> };
      expect(peer.user).toMatchObject({ displayName: "Owner", email: "", e2eePublicKey: "public-key" });
      expect(peer.user).not.toHaveProperty("location");
      expect(peer.user).not.toHaveProperty("bio");
      expect(peer.user).not.toHaveProperty("privacySettings.sendReadReceipts");

      const owner = await runDbOperation({ ...request, authUid: "u1" });
      expect(owner).toMatchObject({ user: { email: "owner@example.test", location: "Test City", bio: "My bio" } });
      expect(owner).toHaveProperty("user.privacySettings.sendReadReceipts", true);
    });

    it("returns wrapped backups to the owner but never the legacy key secret", async () => {
      const seededDb = mockFirestore() as { _docs: Map<string, Record<string, unknown>> };
      seededDb._docs.set("users/u1", {
        displayName: "Owner",
        email: "owner@example.com",
        e2eePublicKey: "public-key",
        e2eeKeySecret: "account-secret",
        e2eePrivateKeyBackup: {
          version: 1,
          algorithm: "PBKDF2-AES-GCM",
          iterations: 310000,
          salt: "salt",
          iv: "iv",
          ciphertext: "ciphertext",
        },
        e2eePasskeyBackup: {
          version: 1,
          algorithm: "AES-GCM",
          credentialId: "cred",
          prfSalt: "prf-salt",
          iv: "iv2",
          ciphertext: "ciphertext2",
        },
      });

      const ownerResult = (await runDbOperation({
        db: seededDb as never,
        operation: "getUser",
        payload: { uid: "u1" },
        authUid: "u1",
      })) as { user: Record<string, unknown> | null };
      expect(ownerResult).toMatchObject({
        user: {
          uid: "u1",
          e2eePublicKey: "public-key",
        },
      });
      // Owner needs their own wrapped backups to restore on a new device.
      expect(ownerResult.user).toHaveProperty("e2eePrivateKeyBackup");
      expect(ownerResult.user).toHaveProperty("e2eePasskeyBackup");
      // The legacy decryption secret must never be returned, even to the owner.
      expect(ownerResult.user).not.toHaveProperty("e2eeKeySecret");

      const peerResult = await runDbOperation({
        db: seededDb as never,
        operation: "getUser",
        payload: { uid: "u1" },
        authUid: "u2",
      }) as { user: Record<string, unknown> | null };
      expect(peerResult).toMatchObject({
        user: {
          uid: "u1",
          e2eePublicKey: "public-key",
        },
      });
      // Peers only get the public key; never another user's wrapped backups.
      expect(peerResult.user).not.toHaveProperty("e2eePrivateKeyBackup");
      expect(peerResult.user).not.toHaveProperty("e2eePasskeyBackup");
      expect(peerResult.user).not.toHaveProperty("e2eeKeySecret");
    });
  });

  describe("createPost validation", () => {
    it("rejects if authorId does not match authUid", async () => {
      await expect(
        runDbOperation({
          db: db as never,
          operation: "createPost",
          payload: {
            authorId: "other_user",
            authorName: "Test",
            content: "Hello",
            images: [],
          },
          authUid: "u1",
        })
      ).rejects.toThrow("another user");
    });

    it("rejects empty content", async () => {
      await expect(
        runDbOperation({
          db: db as never,
          operation: "createPost",
          payload: {
            authorId: "u1",
            authorName: "Test",
            content: "",
            images: [],
          },
          authUid: "u1",
        })
      ).rejects.toThrow("content is required");
    });

    it("rejects oversized content", async () => {
      await expect(
        runDbOperation({
          db: db as never,
          operation: "createPost",
          payload: {
            authorId: "u1",
            authorName: "Test",
            content: "x".repeat(5000),
            images: [],
          },
          authUid: "u1",
        })
      ).rejects.toThrow("max length");
    });
  });

  describe("reportPost", () => {
    it("stores one report per post and reporter even when retried", async () => {
      const seededDb = mockFirestore() as { _docs: Map<string, Record<string, unknown>> };
      seededDb._docs.set("posts/p1", { authorId: "u1", content: "Example post" });
      const request = {
        db: seededDb as never,
        operation: "reportPost",
        payload: { postId: "p1" },
        authUid: "u2",
      };
      await expect(runDbOperation(request)).resolves.toEqual({ ok: true });
      const report = seededDb._docs.get("postReports/p1.u2");
      expect(report).toMatchObject({ postId: "p1", postAuthorId: "u1", reporterId: "u2" });
      await expect(runDbOperation(request)).resolves.toEqual({ ok: true });
      expect(seededDb._docs.get("postReports/p1.u2")).toBe(report);
      await expect(runDbOperation({ ...request, authUid: "u1" })).rejects.toThrow("your own post");
    });
  });

  describe("toggleFollow validation", () => {
    it("rejects self-follow", async () => {
      await expect(
        runDbOperation({
          db: db as never,
          operation: "toggleFollow",
          payload: {
            currentUserId: "u1",
            targetUserId: "u1",
            meta: {
              followerName: "A",
              followerPhoto: "",
              followedName: "A",
              followedPhoto: "",
            },
          },
          authUid: "u1",
        })
      ).rejects.toThrow("cannot follow yourself");
    });

    it("rejects if currentUserId does not match authUid", async () => {
      await expect(
        runDbOperation({
          db: db as never,
          operation: "toggleFollow",
          payload: {
            currentUserId: "other",
            targetUserId: "u2",
            meta: {
              followerName: "A",
              followerPhoto: "",
              followedName: "B",
              followedPhoto: "",
            },
          },
          authUid: "u1",
        })
      ).rejects.toThrow("another user");
    });
  });

  describe("toggleBookmark validation", () => {
    it("rejects if userId does not match authUid", async () => {
      await expect(
        runDbOperation({
          db: db as never,
          operation: "toggleBookmark",
          payload: { userId: "other", postId: "p1" },
          authUid: "u1",
        })
      ).rejects.toThrow("another user");
    });
  });

  describe("createNotification validation", () => {
    it("rejects invalid notification type", async () => {
      await expect(
        runDbOperation({
          db: db as never,
          operation: "createNotification",
          payload: {
            notif: {
              userId: "u2",
              actorId: "u1",
              type: "invalid_type",
              actorName: "Test",
              message: "test",
              targetUrl: "/test",
            },
          },
          authUid: "u1",
        })
      ).rejects.toThrow("notif.type is invalid");
    });

    it("rejects if actorId does not match authUid", async () => {
      await expect(
        runDbOperation({
          db: db as never,
          operation: "createNotification",
          payload: {
            notif: {
              userId: "u2",
              actorId: "other",
              type: "like",
              actorName: "Test",
              message: "test",
              targetUrl: "/test",
            },
          },
          authUid: "u1",
        })
      ).rejects.toThrow("another user");
    });
  });

  describe("getOrCreateConversation validation", () => {
    it("rejects conversation with self", async () => {
      await expect(
        runDbOperation({
          db: db as never,
          operation: "getOrCreateConversation",
          payload: {
            userId: "u1",
            userName: "User",
            otherId: "u1",
            otherName: "User",
          },
          authUid: "u1",
        })
      ).rejects.toThrow("conversation with yourself");
    });
  });

  describe("RSVP validation", () => {
    it("rejects invalid RSVP status", async () => {
      await expect(
        runDbOperation({
          db: db as never,
          operation: "rsvpEvent",
          payload: {
            eventId: "e1",
            userId: "u1",
            data: {
              status: "invalid",
              guestCount: 0,
              carsToDisplay: [],
            },
          },
          authUid: "u1",
        })
      ).rejects.toThrow("must be going, interested, or not-going");
    });

    it("rejects guest count above 20", async () => {
      await expect(
        runDbOperation({
          db: db as never,
          operation: "rsvpEvent",
          payload: {
            eventId: "e1",
            userId: "u1",
            data: {
              status: "going",
              guestCount: 25,
              carsToDisplay: [],
            },
          },
          authUid: "u1",
        })
      ).rejects.toThrow("must be <= 20");
    });
  });

  describe("createOrUpdateUser with settings", () => {
    it("accepts notification and privacy settings", async () => {
      // Should not throw
      const result = await runDbOperation({
        db: db as never,
        operation: "createOrUpdateUser",
        payload: {
          uid: "u1",
          data: {
            displayName: "Test User",
            notificationSettings: {
              likes: true,
              comments: false,
              follows: true,
              events: true,
              messages: true,
              email: false,
            },
            privacySettings: {
              profilePublic: true,
              showLocation: false,
              showEmail: false,
              allowDMs: true,
            },
          },
        },
        authUid: "u1",
      });
      expect(result).toEqual({ ok: true });
    });

    it.each(["active", "locked"] as const)(
      "allows an exact published-key repeat while PIN escrow is %s",
      async (status) => {
        const seededDb = mockFirestore() as { _docs: Map<string, Record<string, unknown>> };
        seededDb._docs.set("users/u-key", { e2eePublicKey: "published-key" });
        seededDb._docs.set("messagePinEscrows/u-key", { status });

        await expect(runDbOperation({
          db: seededDb as never,
          operation: "createOrUpdateUser",
          payload: { uid: "u-key", data: { e2eePublicKey: "published-key", displayName: "Same key" } },
          authUid: "u-key",
        })).resolves.toEqual({ ok: true });
      }
    );

    it.each(["active", "locked"] as const)(
      "rejects a different published-key write while PIN escrow is %s",
      async (status) => {
        const seededDb = mockFirestore() as { _docs: Map<string, Record<string, unknown>> };
        seededDb._docs.set("users/u-key", { e2eePublicKey: "published-key" });
        seededDb._docs.set("messagePinEscrows/u-key", { status });

        await expect(runDbOperation({
          db: seededDb as never,
          operation: "createOrUpdateUser",
          payload: { uid: "u-key", data: { e2eePublicKey: "stale-key" } },
          authUid: "u-key",
        })).rejects.toMatchObject({ status: 409, code: "message_pin_owns_key" });
      }
    );

    it("still rejects the legacy server-stored key secret", async () => {
      await expect(
        runDbOperation({
          db: db as never,
          operation: "createOrUpdateUser",
          payload: {
            uid: "u1",
            data: {
              e2eeKeySecret: "server-side-secret",
            },
          },
          authUid: "u1",
        })
      ).rejects.toThrow("key secrets are not allowed");
    });

    it("stores ciphertext-only wrapped backups and returns them to the owner", async () => {
      const seededDb = mockFirestore() as { _docs: Map<string, Record<string, unknown>> };

      const stored = await runDbOperation({
        db: seededDb as never,
        operation: "createOrUpdateUser",
        payload: {
          uid: "u1",
          data: {
            e2eePublicKey: "public-key",
            e2eePrivateKeyBackup: {
              version: 1,
              algorithm: "PBKDF2-AES-GCM",
              iterations: 310000,
              salt: "salt",
              iv: "iv",
              ciphertext: "ciphertext",
            },
            e2eePasskeyBackup: {
              version: 1,
              algorithm: "AES-GCM",
              credentialId: "cred",
              prfSalt: "prf-salt",
              iv: "iv2",
              ciphertext: "ciphertext2",
            },
          },
        },
        authUid: "u1",
      });
      expect(stored).toEqual({ ok: true });

      const owner = (await runDbOperation({
        db: seededDb as never,
        operation: "getUser",
        payload: { uid: "u1" },
        authUid: "u1",
      })) as { user: Record<string, unknown> | null };
      expect(owner.user).toHaveProperty("e2eePrivateKeyBackup");
      expect(owner.user).toHaveProperty("e2eePasskeyBackup");
    });

    it("rejects a structurally invalid wrapped backup", async () => {
      await expect(
        runDbOperation({
          db: db as never,
          operation: "createOrUpdateUser",
          payload: {
            uid: "u1",
            data: {
              e2eePrivateKeyBackup: {
                version: 1,
                algorithm: "rot13", // not an allowed algorithm
                iterations: 310000,
                salt: "salt",
                iv: "iv",
                ciphertext: "ciphertext",
              },
            },
          },
          authUid: "u1",
        })
      ).rejects.toThrow("invalid");
    });
  });

  describe("listCars pagination", () => {
    it("returns empty with default limit", async () => {
      const result = await runDbOperation({
        db: db as never,
        operation: "listCars",
        payload: {},
        authUid: "u1",
      });
      expect(result).toEqual({ cars: [] });
    });
  });

  describe("listEvents pagination", () => {
    it("returns empty with default limit", async () => {
      const result = await runDbOperation({
        db: db as never,
        operation: "listEvents",
        payload: {},
        authUid: "u1",
      });
      expect(result).toEqual({ events: [] });
    });
  });

  describe("getAllUsers / listUsers", () => {
    it("returns empty array", async () => {
      const result = await runDbOperation({
        db: db as never,
        operation: "getAllUsers",
        payload: {},
        authUid: "u1",
      });
      expect(result).toEqual({ users: [] });
    });

    it("listUsers delegates to getAllUsers", async () => {
      const result = await runDbOperation({
        db: db as never,
        operation: "listUsers",
        payload: {},
        authUid: "u1",
      });
      expect(result).toEqual({ users: [] });
    });

    it("does not expose E2EE key material in public user lists", async () => {
      const userDoc = {
        id: "u1",
        data: () => ({
          displayName: "Listed User",
          email: "listed@example.com",
          e2eePublicKey: "public-key",
          e2eeKeySecret: "account-secret",
          e2eePrivateKeyBackup: {
            version: 1,
            algorithm: "PBKDF2-AES-GCM",
            iterations: 310000,
            salt: "salt",
            iv: "iv",
            ciphertext: "ciphertext",
          },
        }),
      };
      const listDb = {
        collection: () => ({
          get: async () => ({ docs: [userDoc], size: 1, empty: false }),
        }),
      };

      const result = await runDbOperation({
        db: listDb as never,
        operation: "getAllUsers",
        payload: {},
        authUid: "u2",
      }) as { users: Array<Record<string, unknown>> };

      expect(result).toEqual({
        users: [
          expect.objectContaining({
            uid: "u1",
            displayName: "Listed User",
          }),
        ],
      });
      expect(result.users[0]).not.toHaveProperty("e2eePublicKey");
      expect(result.users[0]).not.toHaveProperty("e2eePrivateKeyBackup");
      expect(result.users[0]).not.toHaveProperty("e2eeKeySecret");
    });
  });

  describe("getFollowCounts", () => {
    it("returns empty counts object", async () => {
      const result = await runDbOperation({
        db: db as never,
        operation: "getFollowCounts",
        payload: {},
        authUid: "u1",
      });
      expect(result).toEqual({ counts: {} });
    });
  });

  describe("document ID validation", () => {
    const pathTraversalIds = ["../etc/passwd", "foo/bar", "..", ""];

    for (const badId of pathTraversalIds) {
      it(`rejects path traversal id: "${badId}"`, async () => {
        await expect(
          runDbOperation({
            db: db as never,
            operation: "getPost",
            payload: { postId: badId },
            authUid: "u1",
          })
        ).rejects.toThrow();
      });
    }

    it("rejects extremely long IDs", async () => {
      await expect(
        runDbOperation({
          db: db as never,
          operation: "getPost",
          payload: { postId: "a".repeat(300) },
          authUid: "u1",
        })
      ).rejects.toThrow("max length");
    });
  });
});
