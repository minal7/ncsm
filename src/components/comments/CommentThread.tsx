"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronDown, ChevronRight, Heart, Loader2, Tag } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { Avatar } from "@/components/layout/Avatar";
import { useAuth } from "@/contexts/AuthContext";
import { buildCommentIndex } from "@/lib/commentThreads";
import { isConfigured } from "@/lib/firebase";
import { checkLiked, createNotification, toggleLike } from "@/lib/firestore";
import type { Comment } from "@/types";
import { CommentComposer } from "./CommentComposer";
import styles from "./CommentThread.module.css";

type ThreadSource = {
  section: "post" | "garage";
  itemId: string;
};

type PostComment = (content: string, replyTo?: string, replyToName?: string) => Promise<void>;

type CommentThreadProps = ThreadSource & {
  comments: Comment[];
  loading: boolean;
  postComment: PostComment;
  focusedId?: string;
};

// Continue from the last visible parent so deeper replies have room on mobile.
const MAX_INLINE_DEPTH = 5;

function CommentLikeButton({ section, itemId, comment }: ThreadSource & { comment: Comment }) {
  const { user, isDemoMode } = useAuth();
  const live = isConfigured && !isDemoMode && !!user;
  const collectionPath = `${section === "post" ? "posts" : "cars"}/${itemId}/comments`;
  const [liked, setLiked] = useState(false);
  const [busy, setBusy] = useState(false);
  const count = comment.likes + (!live && liked ? 1 : 0);

  useEffect(() => {
    if (!live || !user) return;
    let active = true;
    checkLiked(collectionPath, comment.id, user.uid)
      .then((value) => { if (active) setLiked(value); })
      .catch(() => {});
    return () => { active = false; };
  }, [live, user, collectionPath, comment.id]);

  async function like() {
    if (busy) return;
    if (!live || !user) {
      setLiked(!liked);
      return;
    }
    setBusy(true);
    try {
      const nowLiked = await toggleLike(collectionPath, comment.id, user.uid, {
        userName: user.displayName || "User",
        userPhoto: user.photoURL || "",
      });
      setLiked(nowLiked);
      if (nowLiked && comment.authorId !== user.uid) {
        createNotification({
          userId: comment.authorId,
          type: "like",
          actorId: user.uid,
          actorName: user.displayName || "User",
          actorPhoto: user.photoURL || "",
          message: section === "post" ? "liked your comment" : "liked your car comment",
          targetUrl: `/${section}/${itemId}/thread/${comment.id}`,
        }).catch(() => {});
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <button onClick={like} disabled={busy} aria-label="Like comment" aria-pressed={liked}
      className={`inline-flex items-center gap-1 py-1 ${liked ? "text-danger" : "hover:text-danger"}`}>
      <Heart className={`size-3.5 ${liked ? "fill-danger" : ""}`} />
      {count || "Like"}
    </button>
  );
}

function CommentNode({ section, itemId, comment, byParent, depth, postComment }: ThreadSource & {
  comment: Comment;
  byParent: Map<string, Comment[]>;
  depth: number;
  postComment: PostComment;
}) {
  const router = useRouter();
  const [replyOpen, setReplyOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const replyButton = useRef<HTMLButtonElement>(null);
  const replyField = useRef<HTMLTextAreaElement>(null);
  const repliesId = useId();
  const replies = byParent.get(comment.id) ?? [];
  const atEdge = depth === MAX_INLINE_DEPTH;
  const permalink = `/${section}/${itemId}/thread/${comment.id}`;
  const tag = comment.authorCarTag;
  const tagName = tag ? `${tag.year} ${tag.make} ${tag.model}` : "";

  function closeReply() {
    setReplyOpen(false);
    replyButton.current?.focus({ preventScroll: true });
  }

  return (
    <li>
      <div className={`${styles.entry} ${replies.length > 0 && !collapsed ? styles.connected : ""} flex gap-2 pb-3`}>
        <Link href={`/user/${comment.authorId}`} className="h-fit shrink-0">
          <Avatar src={comment.authorPhoto} name={comment.authorName} className="size-7" />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex min-h-7 flex-wrap items-center gap-x-2 text-xs [overflow-wrap:anywhere]">
            <Link href={`/user/${comment.authorId}`} className="font-semibold text-text-primary hover:underline">
              {comment.authorName}
            </Link>
            {tag && (
              <Link href={tag.carId ? `/garage/${tag.carId}` : `/garage?car=${encodeURIComponent(tagName)}`}
                className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                <Tag className="size-2.5" />{tagName}
              </Link>
            )}
            <time dateTime={comment.createdAt.toISOString()} className="text-[11px] text-text-muted">
              {formatDistanceToNow(comment.createdAt, { addSuffix: true })}
            </time>
          </div>
          <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-text-secondary [overflow-wrap:anywhere]">{comment.content}</p>
          <div className="flex flex-wrap items-center gap-x-3 text-[11px] font-medium text-text-muted">
            <CommentLikeButton section={section} itemId={itemId} comment={comment} />
            <button ref={replyButton} aria-expanded={replyOpen}
              onClick={() => {
                setReplyOpen(true);
                setCollapsed(false);
                replyField.current?.focus();
              }}
              className="py-1 hover:text-text-primary">Reply</button>
            {replies.length > 0 && !atEdge && (
              <button aria-controls={repliesId} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}
                aria-label={`${collapsed ? "Show" : "Hide"} replies to ${comment.authorName}`}
                className="inline-flex items-center gap-0.5 py-1 hover:text-text-primary">
                {collapsed ? <ChevronRight className="size-3" /> : <ChevronDown className="size-3" />}
                {replies.length} {replies.length === 1 ? "reply" : "replies"}
              </button>
            )}
          </div>
          {replyOpen && (
            <div className="mt-1">
              <CommentComposer label={`Reply to ${comment.authorName}`} sendLabel="Send reply" replyField={replyField}
                onCancel={closeReply}
                onSubmit={async (text) => {
                  await postComment(text, comment.id, comment.authorName);
                  setCollapsed(false);
                  closeReply();
                  if (atEdge) router.push(permalink);
                }}
              />
            </div>
          )}
        </div>
      </div>
      {replies.length > 0 && (
        <ul id={repliesId} aria-label={`Replies to ${comment.authorName}`} className={styles.replies} hidden={collapsed}>
          {atEdge ? (
            <li>
              <Link href={permalink} className="inline-flex min-h-7 items-center gap-1 text-xs font-semibold text-primary hover:underline">
                Continue this thread <ChevronRight className="size-3" />
              </Link>
            </li>
          ) : replies.map((reply) => (
            <CommentNode key={reply.id} section={section} itemId={itemId} comment={reply}
              byParent={byParent} depth={depth + 1} postComment={postComment} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function CommentThread({ section, itemId, comments, loading, postComment, focusedId }: CommentThreadProps) {
  const { user } = useAuth();
  const { roots, byParent, byId } = useMemo(() => buildCommentIndex(comments), [comments]);
  const focused = focusedId ? byId.get(focusedId) : undefined;
  const visibleRoots = focusedId ? (focused ? [focused] : []) : roots;

  return (
    <>
      {!focusedId && (
        <div className="mb-4 flex items-start gap-2">
          <Avatar src={user?.photoURL} name={user?.displayName || "You"} className="mt-1 size-7" />
          <div className="min-w-0 flex-1">
            <CommentComposer label={section === "post" ? "Write a comment" : "Add a comment"}
              sendLabel={section === "post" ? "Send comment" : "Send car comment"} onSubmit={postComment} />
          </div>
        </div>
      )}
      {focused?.replyTo && (
        <Link href={`/${section}/${itemId}/thread/${focused.replyTo}`}
          className="mb-3 inline-flex items-center gap-1 text-xs text-primary hover:underline">
          <ArrowLeft className="size-3" /> Parent comment
        </Link>
      )}
      {loading ? (
        <div role="status" aria-label="Loading comments" className="flex justify-center py-4">
          <Loader2 className="size-4 animate-spin text-primary" />
        </div>
      ) : visibleRoots.length ? (
        <ul aria-label="Comments" className={styles.tree}>
          {visibleRoots.map((comment) => (
            <CommentNode key={comment.id} section={section} itemId={itemId} comment={comment}
              byParent={byParent} depth={0} postComment={postComment} />
          ))}
        </ul>
      ) : (
        <p className="py-2 text-xs text-text-muted">{focusedId ? "Comment thread not found." : "No comments yet."}</p>
      )}
    </>
  );
}

export function FocusedCommentThread(props: CommentThreadProps & { focusedId: string }) {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-2xl">
      <nav aria-label="Thread navigation" className="mb-4 flex items-center gap-3 text-[13px]">
        <button onClick={() => router.back()} className="inline-flex items-center gap-1 text-text-muted hover:text-text-primary">
          <ArrowLeft className="size-4" /> Back
        </button>
        <Link href={`/${props.section}/${props.itemId}`} className="text-primary hover:underline">
          {props.section === "post" ? "Open full post" : "Open car page"}
        </Link>
      </nav>
      <section className="rounded-2xl bg-surface p-4 shadow-subtle">
        <h1 className="mb-4 text-base font-semibold text-text-primary">Comment thread</h1>
        <CommentThread {...props} />
      </section>
    </div>
  );
}
