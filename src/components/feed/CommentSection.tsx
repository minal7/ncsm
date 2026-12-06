"use client";

import { Avatar } from "@/components/layout/Avatar";
import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useComments } from "@/hooks/useComments";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { checkLiked, createNotification, toggleLike } from "@/lib/firestore";
import { buildCommentIndex, countDescendants } from "@/lib/commentThreads";
import { Heart, Send, ChevronDown, ChevronUp, X, Tag, Loader2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import type { Comment } from "@/types";

interface CommentSectionProps {
  postId: string;
  commentCount: number;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onCommentAdded?: () => void;
  postAuthor?: {
    id: string;
    name: string;
    photo: string;
  };
}

const MAX_INLINE_DEPTH = 3; // 0..3 = 4 levels shown inline

function CommentLikeButton({
  postId,
  commentId,
  count,
  targetAuthor,
}: {
  postId: string;
  commentId: string;
  count: number;
  targetAuthor: { id: string; name: string; photo: string };
}) {
  const { user, isDemoMode } = useAuth();
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const [liked, setLiked] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [displayCount, setDisplayCount] = useState(count);

  const collectionPath = `posts/${postId}/comments`;

  useEffect(() => {
    if (useFirebase && user) {
      checkLiked(collectionPath, commentId, user.uid)
        .then(setLiked)
        .catch(() => {});
    }
  }, [useFirebase, user, collectionPath, commentId]);

  useEffect(() => {
    setDisplayCount(count);
  }, [count, commentId]);

  const handleLike = async () => {
    if (likeBusy) return;
    setLikeBusy(true);
    try {
      if (useFirebase && user) {
        const nowLiked = await toggleLike(collectionPath, commentId, user.uid, {
          userName: user.displayName || "User",
          userPhoto: user.photoURL || "",
        });
        const delta = nowLiked === liked ? 0 : nowLiked ? 1 : -1;
        setLiked(nowLiked);
        if (delta !== 0) {
          setDisplayCount((value) => Math.max(0, value + delta));
        }
        if (nowLiked && targetAuthor.id !== user.uid) {
          createNotification({
            userId: targetAuthor.id,
            type: "like",
            actorId: user.uid,
            actorName: user.displayName || "User",
            actorPhoto: user.photoURL || "",
            message: "liked your comment",
            targetUrl: `/post/${postId}/thread/${commentId}`,
          }).catch(() => {});
        }
      } else {
        setLiked((prev) => {
          const next = !prev;
          setDisplayCount((value) => (next ? value + 1 : Math.max(0, value - 1)));
          return next;
        });
      }
    } finally {
      setLikeBusy(false);
    }
  };

  return (
    <button
      onClick={handleLike}
      disabled={likeBusy}
      className={`flex items-center gap-1 text-[10px] transition-colors ${
        liked ? "text-danger" : "text-text-muted hover:text-danger"
      }`}
    >
      <Heart className={`w-3 h-3 ${liked ? "fill-danger" : ""}`} />
      {displayCount > 0 ? displayCount : "Like"}
    </button>
  );
}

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
  postId,
  byParent,
  depth,
  onReply,
}: {
  comment: Comment;
  postId: string;
  byParent: Map<string, Comment[]>;
  depth: number;
  onReply: (commentId: string, authorName: string) => void;
}) {
  const replies = byParent.get(comment.id) ?? [];
  const avatarClass = depth === 0 ? "w-7 h-7" : "w-6 h-6";
  const replyContainerClass =
    depth >= 2 ? "space-y-2 mt-2" : "ml-6 pl-3 border-l-2 border-border space-y-2";
  const hideDeeper = depth >= MAX_INLINE_DEPTH;
  const remainingCount = hideDeeper ? countDescendants(comment.id, byParent) : 0;

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Link href={`/user/${comment.authorId}`}>
          <Avatar src={comment.authorPhoto} name={comment.authorName}
            className={`${avatarClass} rounded-full object-cover shrink-0`}
          />
        </Link>
        <div className="flex-1 min-w-0">
          <div className="bg-surface-hover rounded-2xl px-3 py-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                href={`/user/${comment.authorId}`}
                className="text-[12px] font-semibold text-text-primary hover:underline"
              >
                {comment.authorName}
              </Link>
              <CommentFlairTag comment={comment} />
              <span className="text-[11px] text-text-muted">
                {formatDistanceToNow(comment.createdAt, {
                  addSuffix: true,
                })}
              </span>
            </div>
            <p className="text-[13px] text-text-secondary mt-0.5">{comment.content}</p>
          </div>
          <div className="flex items-center gap-3 mt-1 ml-3">
            <CommentLikeButton
              postId={postId}
              commentId={comment.id}
              count={comment.likes}
              targetAuthor={{ id: comment.authorId, name: comment.authorName, photo: comment.authorPhoto }}
            />
            <button
              onClick={() => onReply(comment.id, comment.authorName)}
              className="text-[10px] text-text-muted hover:text-text-secondary transition-colors"
            >
              Reply
            </button>
          </div>
        </div>
      </div>

      {replies.length > 0 && !hideDeeper && (
        <div className={replyContainerClass}>
          {replies.map((reply) => (
            <ThreadNode
              key={reply.id}
              comment={reply}
              postId={postId}
              byParent={byParent}
              depth={depth + 1}
              onReply={onReply}
            />
          ))}
        </div>
      )}

      {hideDeeper && remainingCount > 0 && (
        <div className="ml-8">
          <Link
            href={`/post/${postId}/thread/${comment.id}`}
            className="inline-flex text-[11px] font-medium text-primary hover:underline"
          >
            View {remainingCount} more repl{remainingCount === 1 ? "y" : "ies"} in thread
          </Link>
        </div>
      )}
    </div>
  );
}

export function CommentSection({ postId, commentCount, expanded, onExpandedChange, onCommentAdded, postAuthor }: CommentSectionProps) {
  const { user } = useAuth();
  const { comments, loading, postComment } = useComments(postId, postAuthor, { enabled: expanded });
  const [newComment, setNewComment] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [replyingTo, setReplyingTo] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const { roots, byParent } = useMemo(() => buildCommentIndex(comments), [comments]);

  const handleSubmit = async () => {
    if (!newComment.trim() || sending) return;
    setSending(true);
    setSendError("");
    try {
      await postComment(newComment.trim(), replyingTo?.id, replyingTo?.name);
      onCommentAdded?.();
      setNewComment("");
      setReplyingTo(null);
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "Could not send your comment.");
    } finally {
      setSending(false);
    }
  };

  const handleReply = (commentId: string, authorName: string) => {
    setReplyingTo({ id: commentId, name: authorName });
    setNewComment("");
  };

  const displayCount = expanded
    ? loading
      ? commentCount
      : comments.length || commentCount
    : commentCount;

  return (
    <div className="border-t border-border">
      <button
        onClick={() => onExpandedChange(!expanded)}
        aria-expanded={expanded}
        className="flex items-center gap-1.5 w-full px-4 py-2.5 text-[12px] font-medium text-text-muted hover:text-text-secondary transition-colors"
      >
        {expanded ? (
          <ChevronUp className="w-3.5 h-3.5" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5" />
        )}
        {displayCount > 0
          ? `${displayCount} comment${displayCount !== 1 ? "s" : ""}`
          : "Add a comment"}
      </button>
      {expanded && (
        <div className="px-4 pb-4 animate-fade-in">
          <div className="mb-4">
            {replyingTo && (
              <div className="flex flex-wrap items-center gap-2 mb-2 px-3 py-1.5 bg-primary/5 border border-primary/10 rounded-lg text-[12px] text-text-muted">
                <span>Replying to</span>
                <span className="font-medium text-primary">{replyingTo.name}</span>
                <button
                  onClick={() => {
                    setReplyingTo(null);
                    setNewComment("");
                  }}
                  className="ml-auto p-0.5 hover:bg-surface-hover rounded"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
            <div className="flex gap-2">
              <div className="w-7 h-7 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center shrink-0 mt-0.5 overflow-hidden">
                {user?.photoURL ? (
                  <img src={user.photoURL} alt="You" className="w-7 h-7 rounded-full object-cover" />
                ) : (
                  <span className="text-white text-[10px] font-bold">U</span>
                )}
              </div>
              <div className="flex-1 flex gap-1.5">
                <input
                  type="text"
                  value={newComment}
                  disabled={sending}
                  onChange={(e) => setNewComment(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
                  placeholder={replyingTo ? `Reply to ${replyingTo.name}...` : "Write a comment..."}
                  className="flex-1 bg-surface-hover border-none rounded-xl px-3 py-1.5 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                <button
                  onClick={handleSubmit}
                  disabled={!newComment.trim() || sending}
                  aria-label="Send comment"
                  className="p-1.5 bg-primary text-white rounded-full hover:bg-primary-hover disabled:opacity-40 transition-all"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {sendError && <p role="alert" className="mt-2 text-xs text-danger">{sendError}</p>}
          </div>

          <div className="space-y-3">
            {loading ? (
              <div className="flex justify-center py-4">
                <Loader2 className="w-4 h-4 text-primary animate-spin" />
              </div>
            ) : (
              <>
                {roots.map((comment) => (
                  <ThreadNode
                    key={comment.id}
                    comment={comment}
                    postId={postId}
                    byParent={byParent}
                    depth={0}
                    onReply={handleReply}
                  />
                ))}
                {roots.length === 0 && (
                  <p className="text-[12px] text-text-muted py-2">No comments yet.</p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
