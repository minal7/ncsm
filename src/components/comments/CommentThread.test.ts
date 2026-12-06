import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DomUtils, parseDocument } from "htmlparser2";
import { describe, expect, it, vi } from "vitest";
import type { Comment } from "@/types";
import { CommentThread } from "./CommentThread";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

function comment(id: string, replyTo?: string): Comment {
  return {
    id, replyTo, postId: "item", authorId: "user", authorName: "Same author",
    authorPhoto: "", content: id, likes: 0, createdAt: new Date("2026-01-01"),
  };
}

function render(comments: Comment[], section: "post" | "garage", focusedId?: string) {
  return parseDocument(renderToStaticMarkup(createElement(CommentThread, {
    section, itemId: "item", comments, focusedId, loading: false, postComment: vi.fn(),
  })));
}

describe.each(["post", "garage"] as const)("%s comment threads", (section) => {
  it("puts a fourth-level reply in the selected comment's own list when the sibling has the same author", () => {
    const doc = render([
      comment("root"), comment("first", "root"), comment("second", "first"),
      comment("selected", "second"), comment("sibling", "second"), comment("answer", "selected"),
    ], section);
    const directReplies = new Map<string, string[]>();
    for (const item of DomUtils.getElementsByTagName("li", doc.children)) {
      const [body] = DomUtils.getElementsByTagName("p", item.children);
      const [list] = DomUtils.getElementsByTagName("ul", item.children, false);
      const children = DomUtils.getElementsByTagName("li", list?.children ?? [], false);
      directReplies.set(DomUtils.textContent(body), children.map((child) =>
        DomUtils.textContent(DomUtils.getElementsByTagName("p", child.children)[0])
      ));
    }
    expect(directReplies.get("second")).toEqual(["selected", "sibling"]);
    expect(directReplies.get("selected")).toEqual(["answer"]);
    expect(directReplies.get("sibling")).toEqual([]);
  });

  it("continues from the exact boundary parent and exposes every sibling in its focused view", () => {
    const chain = Array.from({ length: 6 }, (_, i) => comment(`level-${i}`, i ? `level-${i - 1}` : undefined));
    const children = ["one", "two", "three", "four"].map((id) => comment(id, "level-5"));
    const comments = [...chain, ...children];
    const full = render(comments, section);
    const continuation = DomUtils.getElementsByTagName("a", full.children)
      .find((link) => DomUtils.textContent(link).trim() === "Continue this thread");
    expect(continuation?.attribs.href).toBe(`/${section}/item/thread/level-5`);
    const focused = render(comments, section, "level-5");
    expect(DomUtils.getElementsByTagName("p", focused.children).map((p) => DomUtils.textContent(p)))
      .toEqual(["level-5", "one", "two", "three", "four"]);
  });
});
