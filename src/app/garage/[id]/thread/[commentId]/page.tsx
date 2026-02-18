"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCarComments } from "@/hooks/useCarComments";
import { buildCommentIndex, countDescendants } from "@/lib/commentThreads";
import type { Comment } from "@/types";
import { ArrowLeft, Tag } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

const MAX_THREAD_DEPTH = 4;

function CommentFlairTag({ comment }: { comment: Comment }) {
  if (!comment.authorCarTag) return null;
  return (
    <Link
      href={
        comment.authorCarTag.carId
          ? `/garage/${comment.authorCarTag.carId}`
          : `/garage?car=${encodeURIComponent(
              `${comment.authorCarTag.year} ${comment.authorCarTag.make} ${comment.authorCarTag.model}`
            )}`
      }
      className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-primary/10 text-primary rounded-full text-[10px] font-medium hover:bg-primary/20"
    >
      <Tag className="w-2.5 h-2.5" />
      {comment.authorCarTag.year} {comment.authorCarTag.make} {comment.authorCarTag.model}
    </Link>
  );
}

function ThreadNode({
  comment,
  byParent,
  carId,
  depth,
}: {
  comment: Comment;
  byParent: Map<string, Comment[]>;
  carId: string;
  depth: number;
}) {
  const replies = byParent.get(comment.id) ?? [];
  const hideDeeper = depth >= MAX_THREAD_DEPTH;
  const remainingCount = hideDeeper ? countDescendants(comment.id, byParent) : 0;

  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        <Link href={`/user/${comment.authorId}`}>
          <img
            src={comment.authorPhoto}
            alt={comment.authorName}
            className={`${depth === 0 ? "w-9 h-9" : "w-8 h-8"} rounded-full object-cover shrink-0`}
          />
        </Link>
        <div className="flex-1 min-w-0">
          <div className="bg-surface border border-border rounded-xl px-3 py-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Link href={`/user/${comment.authorId}`} className="text-sm font-semibold text-text-primary hover:underline">
                {comment.authorName}
              </Link>
              <CommentFlairTag comment={comment} />
              <span className="text-xs text-text-muted">
                {formatDistanceToNow(comment.createdAt, { addSuffix: true })}
              </span>
            </div>
            <p className="text-sm text-text-secondary mt-1">{comment.content}</p>
          </div>
        </div>
      </div>

      {!hideDeeper && replies.length > 0 && (
        <div className="ml-8 pl-4 border-l-2 border-border space-y-3">
          {replies.map((reply) => (
            <ThreadNode key={reply.id} comment={reply} byParent={byParent} carId={carId} depth={depth + 1} />
          ))}
        </div>
      )}

      {hideDeeper && replies.length > 0 && (
        <div className="ml-9 space-y-1">
          {replies.slice(0, 3).map((reply) => (
            <Link
              key={reply.id}
              href={`/garage/${carId}/thread/${reply.id}`}
              className="block text-xs font-medium text-primary hover:underline"
            >
              Continue thread with {reply.authorName}
            </Link>
          ))}
          {replies.length > 3 && (
            <div className="text-xs text-text-muted">
              +{replies.length - 3} more branches
            </div>
          )}
          {remainingCount > 0 && (
            <div className="text-xs text-text-muted">
              {remainingCount} deeper repl{remainingCount === 1 ? "y" : "ies"} in this branch
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function CarThreadPage() {
  const params = useParams();
  const router = useRouter();
  const carId = params.id as string;
  const commentId = params.commentId as string;
  const { comments, loading } = useCarComments(carId);

  const { byId, byParent } = useMemo(() => buildCommentIndex(comments), [comments]);
  const rootComment = byId.get(commentId);

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center text-sm text-text-muted">
        Loading thread...
      </div>
    );
  }

  if (!rootComment) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center">
        <p className="text-sm text-text-muted mb-4">Comment thread not found.</p>
        <button
          onClick={() => router.push(`/garage/${carId}`)}
          className="px-4 py-2 rounded-xl bg-primary text-white text-sm"
        >
          Back to Car
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      <div className="flex items-center gap-2 mb-4">
        <button
          onClick={() => router.back()}
          className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-text-primary transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <Link href={`/garage/${carId}`} className="text-sm text-primary hover:underline">
          Open car page
        </Link>
      </div>

      <div className="bg-surface border border-border rounded-2xl p-4">
        <h1 className="text-sm font-semibold text-text-primary mb-4">Thread View (4 levels per page)</h1>
        <ThreadNode comment={rootComment} byParent={byParent} carId={carId} depth={0} />
      </div>
    </div>
  );
}
