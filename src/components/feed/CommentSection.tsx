"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useComments } from "@/hooks/useComments";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { toggleLike, checkLiked } from "@/lib/firestore";
import { Heart, Send, ChevronDown, ChevronUp, X } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface CommentSectionProps {
  postId: string;
  commentCount: number;
}

function CommentLikeButton({
  postId,
  commentId,
  initialCount,
}: {
  postId: string;
  commentId: string;
  initialCount: number;
}) {
  const { user, isDemoMode } = useAuth();
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const [liked, setLiked] = useState(false);
  const [count, setCount] = useState(initialCount);

  const collectionPath = `posts/${postId}/comments`;

  useEffect(() => {
    if (useFirebase && user) {
      checkLiked(collectionPath, commentId, user.uid)
        .then(setLiked)
        .catch(() => {});
    }
  }, [useFirebase, user, collectionPath, commentId]);

  const handleLike = async () => {
    if (useFirebase && user) {
      const nowLiked = await toggleLike(collectionPath, commentId, user.uid);
      setLiked(nowLiked);
      setCount((c) => (nowLiked ? c + 1 : c - 1));
    } else {
      setLiked(!liked);
      setCount((c) => (liked ? c - 1 : c + 1));
    }
  };

  return (
    <button
      onClick={handleLike}
      className={`flex items-center gap-1 text-[10px] transition-colors ${
        liked ? "text-danger" : "text-text-muted hover:text-danger"
      }`}
    >
      <Heart className={`w-3 h-3 ${liked ? "fill-danger" : ""}`} />
      {count > 0 ? count : "Like"}
    </button>
  );
}

export function CommentSection({ postId, commentCount }: CommentSectionProps) {
  const { user } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const { comments, postComment } = useComments(postId);
  const [newComment, setNewComment] = useState("");
  const [replyingTo, setReplyingTo] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const handleSubmit = async () => {
    if (!newComment.trim()) return;
    await postComment(
      newComment.trim(),
      replyingTo?.id,
      replyingTo?.name
    );
    setNewComment("");
    setReplyingTo(null);
  };

  const handleReply = (commentId: string, authorName: string) => {
    setReplyingTo({ id: commentId, name: authorName });
    setNewComment(`@${authorName} `);
  };

  const displayCount = comments.length || commentCount;

  return (
    <div className="border-t border-border">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-1.5 w-full px-4 py-2.5 text-xs font-medium text-text-muted hover:text-text-secondary hover:bg-surface-hover transition-colors"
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
              <div className="flex items-center gap-2 mb-2 px-3 py-1.5 bg-primary/5 border border-primary/10 rounded-lg text-xs text-text-muted">
                Replying to{" "}
                <span className="font-medium text-primary">
                  {replyingTo.name}
                </span>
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
                  <img
                    src={user.photoURL}
                    alt="You"
                    className="w-7 h-7 rounded-full object-cover"
                  />
                ) : (
                  <span className="text-white text-[10px] font-bold">U</span>
                )}
              </div>
              <div className="flex-1 flex gap-1.5">
                <input
                  type="text"
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
                  placeholder={
                    replyingTo
                      ? `Reply to ${replyingTo.name}...`
                      : "Write a comment..."
                  }
                  className="flex-1 bg-surface-hover border border-border rounded-lg px-3 py-1.5 text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/50"
                />
                <button
                  onClick={handleSubmit}
                  disabled={!newComment.trim()}
                  className="p-1.5 bg-primary text-white rounded-lg hover:bg-primary-hover disabled:opacity-40 transition-all"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
          <div className="space-y-3">
            {comments.map((comment) => (
              <div key={comment.id} className="flex gap-2">
                <Link href={`/user/${comment.authorId}`}>
                  <img
                    src={comment.authorPhoto}
                    alt={comment.authorName}
                    className="w-7 h-7 rounded-full object-cover shrink-0"
                  />
                </Link>
                <div className="flex-1 min-w-0">
                  <div className="bg-surface-hover rounded-xl px-3 py-2">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/user/${comment.authorId}`}
                        className="text-xs font-semibold text-text-primary hover:underline"
                      >
                        {comment.authorName}
                      </Link>
                      <span className="text-[10px] text-text-muted">
                        {formatDistanceToNow(comment.createdAt, {
                          addSuffix: true,
                        })}
                      </span>
                    </div>
                    {comment.replyToName && (
                      <span className="text-[10px] text-primary font-medium">
                        @{comment.replyToName}
                      </span>
                    )}
                    <p className="text-xs text-text-secondary mt-0.5">
                      {comment.content}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 mt-1 ml-3">
                    <CommentLikeButton
                      postId={postId}
                      commentId={comment.id}
                      initialCount={comment.likes}
                    />
                    <button
                      onClick={() =>
                        handleReply(comment.id, comment.authorName)
                      }
                      className="text-[10px] text-text-muted hover:text-text-secondary transition-colors"
                    >
                      Reply
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
