import type { Comment } from "@/types";

export function commentTimestamp(comment: { createdAt: unknown }): number {
  const t = comment.createdAt;
  if (t instanceof Date) return t.getTime();
  if (t && typeof t === "object" && "seconds" in t && typeof (t as { seconds: number }).seconds === "number") {
    return (t as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export function buildCommentIndex(comments: Comment[]): {
  roots: Comment[];
  byParent: Map<string, Comment[]>;
  byId: Map<string, Comment>;
} {
  const roots = comments
    .filter((c) => !c.replyTo)
    .sort((a, b) => commentTimestamp(a) - commentTimestamp(b));
  const byParent = new Map<string, Comment[]>();
  const byId = new Map<string, Comment>();

  for (const c of comments) {
    byId.set(c.id, c);
    if (!c.replyTo) continue;
    const list = byParent.get(c.replyTo) ?? [];
    list.push(c);
    byParent.set(c.replyTo, list);
  }

  for (const list of byParent.values()) {
    list.sort((a, b) => commentTimestamp(a) - commentTimestamp(b));
  }

  return { roots, byParent, byId };
}

export function countDescendants(commentId: string, byParent: Map<string, Comment[]>): number {
  let total = 0;
  const stack = [...(byParent.get(commentId) ?? [])];
  while (stack.length > 0) {
    const next = stack.pop();
    if (!next) continue;
    total += 1;
    const children = byParent.get(next.id) ?? [];
    for (const child of children) {
      stack.push(child);
    }
  }
  return total;
}
