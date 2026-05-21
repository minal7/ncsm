import { describe, it, expect } from "vitest";
import { commentTimestamp, buildCommentIndex, countDescendants } from "./commentThreads";
import type { Comment } from "@/types";

function makeComment(overrides: Partial<Comment> & { id: string }): Comment {
  return {
    postId: "post1",
    authorId: "u1",
    authorName: "User",
    authorPhoto: "",
    content: "test",
    likes: 0,
    createdAt: new Date("2025-01-01T12:00:00Z"),
    ...overrides,
  };
}

describe("commentTimestamp", () => {
  it("handles Date objects", () => {
    const d = new Date("2025-06-01T00:00:00Z");
    expect(commentTimestamp({ createdAt: d })).toBe(d.getTime());
  });

  it("handles Firestore Timestamp-like objects", () => {
    const ts = { seconds: 1700000000 };
    expect(commentTimestamp({ createdAt: ts })).toBe(1700000000 * 1000);
  });

  it("returns 0 for invalid values", () => {
    expect(commentTimestamp({ createdAt: null })).toBe(0);
    expect(commentTimestamp({ createdAt: undefined })).toBe(0);
    expect(commentTimestamp({ createdAt: "not a date" })).toBe(0);
  });
});

describe("buildCommentIndex", () => {
  it("separates root comments from replies", () => {
    const comments = [
      makeComment({ id: "root1" }),
      makeComment({ id: "reply1", replyTo: "root1" }),
      makeComment({ id: "root2" }),
    ];
    const { roots, byParent } = buildCommentIndex(comments);
    expect(roots.map((c) => c.id)).toEqual(["root1", "root2"]);
    expect(byParent.get("root1")?.map((c) => c.id)).toEqual(["reply1"]);
  });

  it("sorts roots by creation time ascending", () => {
    const comments = [
      makeComment({ id: "b", createdAt: new Date("2025-01-02T00:00:00Z") }),
      makeComment({ id: "a", createdAt: new Date("2025-01-01T00:00:00Z") }),
      makeComment({ id: "c", createdAt: new Date("2025-01-03T00:00:00Z") }),
    ];
    const { roots } = buildCommentIndex(comments);
    expect(roots.map((c) => c.id)).toEqual(["a", "b", "c"]);
  });

  it("sorts replies by creation time ascending", () => {
    const comments = [
      makeComment({ id: "root" }),
      makeComment({ id: "reply2", replyTo: "root", createdAt: new Date("2025-01-03T00:00:00Z") }),
      makeComment({ id: "reply1", replyTo: "root", createdAt: new Date("2025-01-02T00:00:00Z") }),
    ];
    const { byParent } = buildCommentIndex(comments);
    expect(byParent.get("root")?.map((c) => c.id)).toEqual(["reply1", "reply2"]);
  });

  it("builds byId index for all comments", () => {
    const comments = [
      makeComment({ id: "root" }),
      makeComment({ id: "reply", replyTo: "root" }),
    ];
    const { byId } = buildCommentIndex(comments);
    expect(byId.has("root")).toBe(true);
    expect(byId.has("reply")).toBe(true);
    expect(byId.get("root")?.id).toBe("root");
  });

  it("handles empty array", () => {
    const { roots, byParent, byId } = buildCommentIndex([]);
    expect(roots).toEqual([]);
    expect(byParent.size).toBe(0);
    expect(byId.size).toBe(0);
  });
});

describe("countDescendants", () => {
  it("counts direct children", () => {
    const comments = [
      makeComment({ id: "root" }),
      makeComment({ id: "child1", replyTo: "root" }),
      makeComment({ id: "child2", replyTo: "root" }),
    ];
    const { byParent } = buildCommentIndex(comments);
    expect(countDescendants("root", byParent)).toBe(2);
  });

  it("counts nested descendants recursively", () => {
    const comments = [
      makeComment({ id: "root" }),
      makeComment({ id: "child", replyTo: "root" }),
      makeComment({ id: "grandchild", replyTo: "child" }),
      makeComment({ id: "great-grandchild", replyTo: "grandchild" }),
    ];
    const { byParent } = buildCommentIndex(comments);
    expect(countDescendants("root", byParent)).toBe(3);
    expect(countDescendants("child", byParent)).toBe(2);
    expect(countDescendants("grandchild", byParent)).toBe(1);
  });

  it("returns 0 for leaf comments", () => {
    const comments = [
      makeComment({ id: "root" }),
      makeComment({ id: "leaf", replyTo: "root" }),
    ];
    const { byParent } = buildCommentIndex(comments);
    expect(countDescendants("leaf", byParent)).toBe(0);
  });

  it("returns 0 for unknown comment id", () => {
    const { byParent } = buildCommentIndex([]);
    expect(countDescendants("nonexistent", byParent)).toBe(0);
  });

  it("handles branching thread trees", () => {
    const comments = [
      makeComment({ id: "root" }),
      makeComment({ id: "branch-a", replyTo: "root" }),
      makeComment({ id: "branch-b", replyTo: "root" }),
      makeComment({ id: "a-child1", replyTo: "branch-a" }),
      makeComment({ id: "a-child2", replyTo: "branch-a" }),
      makeComment({ id: "b-child1", replyTo: "branch-b" }),
    ];
    const { byParent } = buildCommentIndex(comments);
    expect(countDescendants("root", byParent)).toBe(5);
    expect(countDescendants("branch-a", byParent)).toBe(2);
    expect(countDescendants("branch-b", byParent)).toBe(1);
  });
});
