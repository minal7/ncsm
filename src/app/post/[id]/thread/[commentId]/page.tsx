"use client";

import { Avatar } from "@/components/layout/Avatar";
import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useComments } from "@/hooks/useComments";
import { usePosts } from "@/hooks/usePosts";
import { isConfigured } from "@/lib/firebase";
import { buildCommentIndex, countDescendants } from "@/lib/commentThreads";
import { checkLiked, createNotification, toggleLike } from "@/lib/firestore";
import type { Comment } from "@/types";
import { ArrowLeft, Tag, Send, Heart, X } from "lucide-react";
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

function ThreadCommentLikeButton({
  postId,
  comment,
}: {
  postId: string;
  comment: Comment;
}) {
  const { user, isDemoMode } = useAuth();
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const [liked, setLiked] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [displayCount, setDisplayCount] = useState(comment.likes);
  const collectionPath = `posts/${postId}/comments`;

  useEffect(() => {
    if (!useFirebase || !user) return;
    checkLiked(collectionPath, comment.id, user.uid)
      .then(setLiked)
      .catch(() => {});
  }, [useFirebase, user, collectionPath, comment.id]);

  useEffect(() => {
    setDisplayCount(comment.likes);
  }, [comment.id, comment.likes]);

  const handleLike = async () => {
    if (likeBusy) return;
    setLikeBusy(true);
    try {
      if (!useFirebase || !user) {
        setLiked((prev) => {
          const next = !prev;
          setDisplayCount((value) => (next ? value + 1 : Math.max(0, value - 1)));
          return next;
        });
        return;
      }
      const nowLiked = await toggleLike(collectionPath, comment.id, user.uid, {
        userName: user.displayName || "User",
        userPhoto: user.photoURL || "",
      });
      const delta = nowLiked === liked ? 0 : nowLiked ? 1 : -1;
      setLiked(nowLiked);
      if (delta !== 0) {
        setDisplayCount((value) => Math.max(0, value + delta));
      }
      if (nowLiked && comment.authorId !== user.uid) {
        createNotification({
          userId: comment.authorId,
          type: "like",
          actorId: user.uid,
          actorName: user.displayName || "User",
          actorPhoto: user.photoURL || "",
          message: "liked your comment",
          targetUrl: `/post/${postId}/thread/${comment.id}`,
        }).catch(() => {});
      }
    } finally {
      setLikeBusy(false);
    }
  };

  return (
    <button onClick={handleLike} disabled={likeBusy} className={`flex items-center gap-1 text-[11px] ${liked ? "text-danger" : "text-text-muted hover:text-danger"}`}>
      <Heart className={`w-3 h-3 ${liked ? "fill-danger" : ""}`} />
      {displayCount > 0 ? displayCount : "Like"}
    </button>
  );
}

function ThreadNode({
  comment,
  byParent,
  postId,
  depth,
  onReply,
}: {
  comment: Comment;
  byParent: Map<string, Comment[]>;
  postId: string;
  depth: number;
  onReply: (id: string, name: string) => void;
}) {
  const replies = byParent.get(comment.id) ?? [];
  const hideDeeper = depth >= MAX_THREAD_DEPTH;
  const remainingCount = hideDeeper ? countDescendants(comment.id, byParent) : 0;

  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        <Link href={`/user/${comment.authorId}`}>
          <Avatar src={comment.authorPhoto} name={comment.authorName}
            className={`${depth === 0 ? "w-9 h-9" : "w-8 h-8"} rounded-full object-cover shrink-0`}
          />
        </Link>
        <div className="flex-1 min-w-0">
          <div className="bg-surface rounded-xl shadow-subtle px-3 py-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Link href={`/user/${comment.authorId}`} className="text-[13px] font-semibold text-text-primary hover:underline">
                {comment.authorName}
              </Link>
              <CommentFlairTag comment={comment} />
              <span className="text-[11px] text-text-muted">
                {formatDistanceToNow(comment.createdAt, { addSuffix: true })}
              </span>
            </div>
            <p className="text-[13px] text-text-secondary mt-1">{comment.content}</p>
          </div>
          <div className="flex items-center gap-3 mt-1 ml-1">
            <ThreadCommentLikeButton postId={postId} comment={comment} />
            <button onClick={() => onReply(comment.id, comment.authorName)} className="text-[11px] text-text-muted hover:text-text-secondary">
              Reply
            </button>
          </div>
        </div>
      </div>

      {!hideDeeper && replies.length > 0 && (
        <div className="ml-8 pl-4 border-l-2 border-border space-y-3">
          {replies.map((reply) => (
            <ThreadNode key={reply.id} comment={reply} byParent={byParent} postId={postId} depth={depth + 1} onReply={onReply} />
          ))}
        </div>
      )}

      {hideDeeper && replies.length > 0 && (
        <div className="ml-9 space-y-1">
          {replies.slice(0, 3).map((reply) => (
            <Link
              key={reply.id}
              href={`/post/${postId}/thread/${reply.id}`}
              className="block text-[11px] font-medium text-primary hover:underline"
            >
              Continue thread with {reply.authorName}
            </Link>
          ))}
          {replies.length > 3 && (
            <div className="text-[11px] text-text-muted">
              +{replies.length - 3} more branches
            </div>
          )}
          {remainingCount > 0 && (
            <div className="text-[11px] text-text-muted">
              {remainingCount} deeper repl{remainingCount === 1 ? "y" : "ies"} in this branch
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function PostThreadPage() {
  const params = useParams();
  const router = useRouter();
  const postId = params.id as string;
  const commentId = params.commentId as string;
  const { posts } = usePosts();
  const post = posts.find((p) => p.id === postId);
  const postAuthor = post
    ? { id: post.authorId, name: post.authorName, photo: post.authorPhoto }
    : undefined;
  const { comments, loading, postComment } = useComments(postId, postAuthor);
  const [replyingTo, setReplyingTo] = useState<{ id: string; name: string } | null>(null);
  const [replyText, setReplyText] = useState("");

  const { byId, byParent } = useMemo(() => buildCommentIndex(comments), [comments]);
  const rootComment = byId.get(commentId);

  const handleReplySubmit = async () => {
    if (!replyText.trim() || !rootComment) return;
    const target = replyingTo || { id: rootComment.id, name: rootComment.authorName };
    await postComment(replyText.trim(), target.id, target.name);
    setReplyText("");
    setReplyingTo(null);
  };

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center text-[13px] text-text-muted">
        Loading thread...
      </div>
    );
  }

  if (!rootComment) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center">
        <p className="text-[13px] text-text-muted mb-4">Comment thread not found.</p>
        <button
          onClick={() => router.push(`/post/${postId}`)}
          className="px-4 py-2 rounded-full bg-primary text-white text-[13px]"
        >
          Back to Post
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      <div className="flex items-center gap-2 mb-4">
        <button
          onClick={() => router.back()}
          className="inline-flex items-center gap-1 text-[13px] text-text-muted hover:text-text-primary transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <Link href={`/post/${postId}`} className="text-[13px] text-primary hover:underline">
          Open full post
        </Link>
      </div>

      <div className="bg-surface rounded-2xl shadow-subtle p-4">
        <h1 className="text-[13px] font-semibold text-text-primary mb-4">Thread View (4 levels per page)</h1>

        <div className="mb-4">
          {replyingTo && (
            <div className="flex items-center gap-2 mb-2 px-3 py-1.5 bg-primary/5 border border-primary/10 rounded-lg text-[11px] text-text-muted">
              <span>Replying to</span>
              <span className="font-medium text-primary">{replyingTo.name}</span>
              <button onClick={() => setReplyingTo(null)} className="ml-auto p-0.5 hover:bg-surface-hover rounded">
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
          <div className="flex gap-2">
            <input
              type="text"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleReplySubmit()}
              placeholder={replyingTo ? `Reply to ${replyingTo.name}...` : `Reply to ${rootComment.authorName}...`}
              className="flex-1 bg-surface-hover border-none shadow-subtle rounded-lg px-3 py-2 text-[11px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <button onClick={handleReplySubmit} disabled={!replyText.trim()} className="p-2 bg-primary text-white rounded-full hover:bg-primary-hover disabled:opacity-40">
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <ThreadNode
          comment={rootComment}
          byParent={byParent}
          postId={postId}
          depth={0}
          onReply={(id, name) => setReplyingTo({ id, name })}
        />
      </div>
    </div>
  );
}
