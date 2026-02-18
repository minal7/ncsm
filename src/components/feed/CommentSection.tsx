"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useComments } from "@/hooks/useComments";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { toggleLike, checkLiked } from "@/lib/firestore";
import { Heart, Send, ChevronDown, ChevronUp, X, Tag } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import type { Comment } from "@/types";

interface CommentSectionProps {
  postId: string;
  commentCount: number;
  carTag?: { make: string; model: string; year: number; carId?: string };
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
        .catch(() => { });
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
      className={`flex items-center gap-1 text-[10px] transition-colors ${liked ? "text-danger" : "text-text-muted hover:text-danger"
        }`}
    >
      <Heart className={`w-3 h-3 ${liked ? "fill-danger" : ""}`} />
      {count > 0 ? count : "Like"}
    </button>
  );
}

function safeCommentTime(c: Comment): number {
  const t = c.createdAt;
  if (t instanceof Date) return t.getTime();
  if (t && typeof t === "object" && "seconds" in t && typeof (t as { seconds: number }).seconds === "number") {
    return (t as { seconds: number }).seconds * 1000;
  }
  return 0;
}

function useThreadedComments(comments: Comment[]) {
  return useMemo(() => {
    const roots = comments
      .filter((c) => !c.replyTo)
      .sort((a, b) => safeCommentTime(a) - safeCommentTime(b));
    const byParent = new Map<string, Comment[]>();
    for (const c of comments) {
      if (c.replyTo) {
        const list = byParent.get(c.replyTo) ?? [];
        list.push(c);
        byParent.set(c.replyTo, list);
      }
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => safeCommentTime(a) - safeCommentTime(b));
    }
    return { roots, byParent };
  }, [comments]);
}

export function CommentSection({ postId, commentCount, carTag }: CommentSectionProps) {
  const { user } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const { comments, postComment } = useComments(postId);
  const [newComment, setNewComment] = useState("");
  const [replyingTo, setReplyingTo] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const { roots, byParent } = useThreadedComments(comments);

  const handleSubmit = async () => {
    if (!newComment.trim()) return;
    await postComment(newComment.trim(), replyingTo?.id, replyingTo?.name);
    setNewComment("");
    setReplyingTo(null);
  };

  const handleReply = (commentId: string, authorName: string) => {
    setReplyingTo({ id: commentId, name: authorName });
    setNewComment("");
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
              <div className="flex flex-wrap items-center gap-2 mb-2 px-3 py-1.5 bg-primary/5 border border-primary/10 rounded-lg text-xs text-text-muted">
                <span>Replying to</span>
                <span className="font-medium text-primary">{replyingTo.name}</span>
                {carTag && (
                  <Link
                    href={carTag.carId ? `/garage/${carTag.carId}` : `/garage?car=${encodeURIComponent(`${carTag.year} ${carTag.make} ${carTag.model}`)}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-primary/10 text-primary rounded-full text-[10px] font-medium hover:bg-primary/20"
                  >
                    <Tag className="w-2.5 h-2.5" />
                    {carTag.year} {carTag.make} {carTag.model}
                  </Link>
                )}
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
            {!replyingTo && carTag && (
              <div className="flex items-center gap-2 mb-2">
                <Link
                  href={carTag.carId ? `/garage/${carTag.carId}` : `/garage?car=${encodeURIComponent(`${carTag.year} ${carTag.make} ${carTag.model}`)}`}
                  className="inline-flex items-center gap-1 px-2 py-1 bg-primary/10 text-primary rounded-full text-[10px] font-medium hover:bg-primary/20"
                >
                  <Tag className="w-3 h-3" />
                  {carTag.year} {carTag.make} {carTag.model}
                </Link>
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
            {roots.map((comment) => {
              const replies = byParent.get(comment.id) ?? [];
              return (
                <div key={comment.id} className="space-y-2">
                  <div className="flex gap-2">
                    <Link href={`/user/${comment.authorId}`}>
                      <img
                        src={comment.authorPhoto}
                        alt={comment.authorName}
                        className="w-7 h-7 rounded-full object-cover shrink-0"
                      />
                    </Link>
                    <div className="flex-1 min-w-0">
                      <div className="bg-surface-hover rounded-xl px-3 py-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link
                            href={`/user/${comment.authorId}`}
                            className="text-xs font-semibold text-text-primary hover:underline"
                          >
                            {comment.authorName}
                          </Link>
                          {comment.authorCarTag && (
                            <Link
                              href={comment.authorCarTag.carId ? `/garage/${comment.authorCarTag.carId}` : `/garage?car=${encodeURIComponent(`${comment.authorCarTag.year} ${comment.authorCarTag.make} ${comment.authorCarTag.model}`)}`}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-primary/10 text-primary rounded-full text-[10px] font-medium hover:bg-primary/20"
                            >
                              <Tag className="w-2.5 h-2.5" />
                              {comment.authorCarTag.year} {comment.authorCarTag.make} {comment.authorCarTag.model}
                            </Link>
                          )}
                          <span className="text-[10px] text-text-muted">
                            {formatDistanceToNow(comment.createdAt, {
                              addSuffix: true,
                            })}
                          </span>
                        </div>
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
                  {replies.length > 0 && (
                    <div className="ml-6 pl-3 border-l-2 border-border space-y-2">
                      {replies.map((reply) => (
                        <div key={reply.id} className="flex gap-2">
                          <Link href={`/user/${reply.authorId}`}>
                            <img
                              src={reply.authorPhoto}
                              alt={reply.authorName}
                              className="w-6 h-6 rounded-full object-cover shrink-0"
                            />
                          </Link>
                          <div className="flex-1 min-w-0">
                            <div className="bg-surface-hover rounded-xl px-3 py-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <Link
                                  href={`/user/${reply.authorId}`}
                                  className="text-xs font-semibold text-text-primary hover:underline"
                                >
                                  {reply.authorName}
                                </Link>
                                {reply.authorCarTag && (
                                  <Link
                                    href={reply.authorCarTag.carId ? `/garage/${reply.authorCarTag.carId}` : `/garage?car=${encodeURIComponent(`${reply.authorCarTag.year} ${reply.authorCarTag.make} ${reply.authorCarTag.model}`)}`}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-primary/10 text-primary rounded-full text-[10px] font-medium hover:bg-primary/20"
                                  >
                                    <Tag className="w-2.5 h-2.5" />
                                    {reply.authorCarTag.year} {reply.authorCarTag.make} {reply.authorCarTag.model}
                                  </Link>
                                )}
                                <span className="text-[10px] text-text-muted">
                                  {formatDistanceToNow(reply.createdAt, {
                                    addSuffix: true,
                                  })}
                                </span>
                              </div>
                              <p className="text-xs text-text-secondary mt-0.5">
                                {reply.content}
                              </p>
                            </div>
                            <div className="flex items-center gap-3 mt-1 ml-3">
                              <CommentLikeButton
                                postId={postId}
                                commentId={reply.id}
                                initialCount={reply.likes}
                              />
                              <button
                                onClick={() =>
                                  handleReply(reply.id, reply.authorName)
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
                  )}
                </div>
              );
            })}
            {roots.length === 0 && (
              <p className="text-xs text-text-muted py-2">No comments yet.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
