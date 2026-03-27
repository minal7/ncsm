import { describe, it, expect } from "vitest";
import { sortPostsForFeed, toEpochMs } from "./feedRanking";
import type { Post } from "@/types";

function makePost(overrides: Partial<Post> & { id: string }): Post {
  return {
    authorId: "u1",
    authorName: "User",
    authorPhoto: "",
    content: "test",
    images: [],
    likes: 0,
    comments: 0,
    createdAt: new Date("2025-01-01T12:00:00Z"),
    ...overrides,
  };
}

describe("toEpochMs", () => {
  it("converts Date objects", () => {
    const d = new Date("2025-06-01T00:00:00Z");
    expect(toEpochMs(d)).toBe(d.getTime());
  });

  it("converts Firestore Timestamp-like objects", () => {
    const ts = { seconds: 1700000000 };
    expect(toEpochMs(ts)).toBe(1700000000 * 1000);
  });

  it("converts string dates", () => {
    expect(toEpochMs("2025-01-01T00:00:00Z")).toBe(new Date("2025-01-01T00:00:00Z").getTime());
  });

  it("converts numeric timestamps", () => {
    expect(toEpochMs(1700000000000)).toBe(1700000000000);
  });

  it("returns 0 for invalid values", () => {
    expect(toEpochMs(null)).toBe(0);
    expect(toEpochMs(undefined)).toBe(0);
    expect(toEpochMs("garbage")).toBe(0);
  });
});

describe("sortPostsForFeed", () => {
  const now = new Date("2025-06-15T12:00:00Z").getTime();

  describe("latest filter", () => {
    it("sorts by creation date descending", () => {
      const posts = [
        makePost({ id: "old", createdAt: new Date("2025-06-14T00:00:00Z") }),
        makePost({ id: "new", createdAt: new Date("2025-06-15T00:00:00Z") }),
        makePost({ id: "mid", createdAt: new Date("2025-06-14T12:00:00Z") }),
      ];
      const sorted = sortPostsForFeed(posts, "latest", now);
      expect(sorted.map((p) => p.id)).toEqual(["new", "mid", "old"]);
    });

    it("handles empty array", () => {
      expect(sortPostsForFeed([], "latest", now)).toEqual([]);
    });

    it("handles single post", () => {
      const posts = [makePost({ id: "only" })];
      expect(sortPostsForFeed(posts, "latest", now)).toHaveLength(1);
    });
  });

  describe("hot filter", () => {
    it("ranks posts with more engagement higher", () => {
      const posts = [
        makePost({
          id: "low",
          likes: 1,
          comments: 0,
          createdAt: new Date("2025-06-15T10:00:00Z"),
        }),
        makePost({
          id: "high",
          likes: 50,
          comments: 20,
          createdAt: new Date("2025-06-15T10:00:00Z"),
        }),
      ];
      const sorted = sortPostsForFeed(posts, "hot", now);
      expect(sorted[0].id).toBe("high");
    });

    it("uses creation date as tiebreaker for similar scores", () => {
      const posts = [
        makePost({
          id: "older",
          likes: 0,
          comments: 0,
          createdAt: new Date("2025-06-15T10:00:00Z"),
        }),
        makePost({
          id: "newer",
          likes: 0,
          comments: 0,
          createdAt: new Date("2025-06-15T11:00:00Z"),
        }),
      ];
      const sorted = sortPostsForFeed(posts, "hot", now);
      // With identical engagement, newer post should rank first (higher createdAt)
      expect(sorted[0].id).toBe("newer");
    });
  });

  describe("trending filter", () => {
    it("ranks highly-engaged recent posts above old low-engagement posts", () => {
      const posts = [
        makePost({
          id: "old-boring",
          likes: 1,
          comments: 0,
          createdAt: new Date("2025-06-10T00:00:00Z"),
        }),
        makePost({
          id: "new-popular",
          likes: 30,
          comments: 15,
          createdAt: new Date("2025-06-15T08:00:00Z"),
        }),
      ];
      const sorted = sortPostsForFeed(posts, "trending", now);
      expect(sorted[0].id).toBe("new-popular");
    });

    it("uses creation date as final tiebreaker for equal scores", () => {
      // Two posts with identical metrics but different times
      const posts = [
        makePost({
          id: "earlier",
          likes: 0,
          comments: 0,
          createdAt: new Date("2025-06-15T09:00:00Z"),
        }),
        makePost({
          id: "later",
          likes: 0,
          comments: 0,
          createdAt: new Date("2025-06-15T10:00:00Z"),
        }),
      ];
      const sorted = sortPostsForFeed(posts, "trending", now);
      // Newer post should be first when scores tie
      expect(sorted[0].id).toBe("later");
    });

    it("does not mutate original array", () => {
      const posts = [
        makePost({ id: "a", likes: 5, createdAt: new Date("2025-06-15T10:00:00Z") }),
        makePost({ id: "b", likes: 10, createdAt: new Date("2025-06-15T10:00:00Z") }),
      ];
      const original = [...posts];
      sortPostsForFeed(posts, "trending", now);
      expect(posts.map((p) => p.id)).toEqual(original.map((p) => p.id));
    });

    it("handles posts with media and car tags as ranking features", () => {
      const base = {
        likes: 5,
        comments: 2,
        createdAt: new Date("2025-06-15T10:00:00Z"),
      };
      const posts = [
        makePost({ id: "plain", ...base }),
        makePost({
          id: "rich",
          ...base,
          images: ["img.jpg"],
          carTag: { make: "Toyota", model: "Supra", year: 2024 },
        }),
      ];
      const sorted = sortPostsForFeed(posts, "trending", now);
      // Rich post has media and flair features, should score slightly higher
      expect(sorted[0].id).toBe("rich");
    });
  });

  describe("edge cases", () => {
    it("handles posts with zero engagement", () => {
      const posts = [
        makePost({ id: "a", likes: 0, comments: 0 }),
        makePost({ id: "b", likes: 0, comments: 0 }),
      ];
      // Should not throw
      expect(() => sortPostsForFeed(posts, "trending", now)).not.toThrow();
      expect(() => sortPostsForFeed(posts, "hot", now)).not.toThrow();
    });

    it("handles posts with very old dates", () => {
      const posts = [
        makePost({ id: "ancient", createdAt: new Date("2000-01-01T00:00:00Z"), likes: 100 }),
        makePost({ id: "recent", createdAt: new Date("2025-06-15T11:00:00Z"), likes: 5 }),
      ];
      const sorted = sortPostsForFeed(posts, "hot", now);
      expect(sorted[0].id).toBe("recent");
    });

    it("handles Firestore Timestamp-like createdAt values", () => {
      const posts = [
        makePost({
          id: "ts",
          createdAt: { seconds: Math.floor(now / 1000) - 3600 } as unknown as Date,
        }),
        makePost({
          id: "date",
          createdAt: new Date(now - 7200000),
        }),
      ];
      expect(() => sortPostsForFeed(posts, "trending", now)).not.toThrow();
    });

    it("large post set sorts without errors", () => {
      const posts = Array.from({ length: 200 }, (_, i) =>
        makePost({
          id: `post-${i}`,
          likes: Math.floor(Math.random() * 100),
          comments: Math.floor(Math.random() * 50),
          createdAt: new Date(now - Math.random() * 7 * 24 * 60 * 60 * 1000),
        })
      );
      const sorted = sortPostsForFeed(posts, "trending", now);
      expect(sorted).toHaveLength(200);
    });
  });
});
