import { afterEach, expect, it, vi } from "vitest";
import { clearFirestoreClientCache, createPost, subscribeConversations, subscribePosts } from "./firestore";

vi.mock("./firebase", () => ({
  auth: { currentUser: { uid: "qa-user", getIdToken: async () => "test-token" } },
}));

afterEach(() => {
  clearFirestoreClientCache();
  vi.unstubAllGlobals();
});

it("acknowledges pending inbox deliveries without marking any messages read", async () => {
  const operations: string[] = [];
  const deliveries = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const { operation, payload } = JSON.parse(String(init.body));
    operations.push(operation);
    if (operation === "listConversations") {
      return Response.json({ ok: true, data: { conversations: [
        { id: "pending", deliveryToken: "snapshot", unread: 2 },
        { id: "confirmed", unread: 1 },
      ] } });
    }
    deliveries(payload);
    return Response.json({ ok: true, data: { ok: true } });
  }));
  const unsubscribe = subscribeConversations("qa-user", vi.fn());
  try {
    await vi.waitFor(() => expect(deliveries).toHaveBeenCalledWith({
      userId: "qa-user", deliveries: [{ conversationId: "pending", token: "snapshot" }],
    }));
    expect(operations).toEqual(["listConversations", "acknowledgeMessageDeliveries"]);
  } finally {
    unsubscribe();
  }
});

it("refreshes the feed when a post is created during its initial fetch", async () => {
  const post = {
    authorId: "qa-user",
    authorName: "Test Author",
    authorPhoto: "",
    content: "New post",
    images: [],
  };
  let finishFirstFetch!: (response: Response) => void;
  const firstFetch = new Promise<Response>((resolve) => { finishFirstFetch = resolve; });
  const reply = (data: unknown) => Response.json({ ok: true, data });
  let reads = 0;

  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const { operation } = JSON.parse(String(init.body));
    if (operation === "createPost") return reply({ id: "post-1" });
    reads += 1;
    return reads === 1 ? firstFetch : reply({ posts: [{ ...post, id: "post-1" }] });
  }));

  const onPosts = vi.fn();
  const unsubscribe = subscribePosts(onPosts);
  await vi.waitFor(() => expect(reads).toBe(1));
  await createPost(post);
  finishFirstFetch(reply({ posts: [] }));

  await vi.waitFor(() => expect(onPosts).toHaveBeenCalledWith([
    expect.objectContaining({ id: "post-1", content: "New post" }),
  ]));
  expect(onPosts).toHaveBeenCalledTimes(1);
  unsubscribe();
});
