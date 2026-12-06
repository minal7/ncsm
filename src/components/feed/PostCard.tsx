"use client";

import { Avatar } from "@/components/layout/Avatar";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { Post } from "@/types";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import {
  toggleLike,
  checkLiked,
  toggleBookmark,
  checkBookmarked,
  createNotification,
  reportPost,
} from "@/lib/firestore";
import { Heart, MessageCircle, Share2, Bookmark, MoreHorizontal, Tag, Trash2, Flag, Link2, ExternalLink } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { CommentSection } from "./CommentSection";
import { DEMO_USER_ID, readDemoComments, readDemoIds, writeDemoId } from "@/lib/demo-state";

interface PostCardProps {
  post: Post;
  onDelete?: (postId: string) => void;
  initialLiked?: boolean;
  initialSaved?: boolean;
  skipStatusFetch?: boolean;
}

export function PostCard({
  post,
  onDelete,
  initialLiked,
  initialSaved,
  skipStatusFetch = false,
}: PostCardProps) {
  const { user, isDemoMode } = useAuth();
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const hasLikedOverride = !isDemoMode && typeof initialLiked === "boolean";
  const hasSavedOverride = !isDemoMode && typeof initialSaved === "boolean";
  const [liked, setLiked] = useState(
    hasLikedOverride ? Boolean(initialLiked) : isDemoMode ? readDemoIds("likedPosts").has(post.id) : post.isLiked || false
  );
  const [likeBusy, setLikeBusy] = useState(false);
  const [displayLikeCount, setDisplayLikeCount] = useState(
    post.likes + (isDemoMode && readDemoIds("likedPosts").has(post.id) ? 1 : 0)
  );
  const [displayCommentCount, setDisplayCommentCount] = useState(post.comments);
  const [saved, setSaved] = useState(hasSavedOverride ? Boolean(initialSaved) : isDemoMode ? readDemoIds("savedPosts").has(post.id) : false);
  const [showShareToast, setShowShareToast] = useState(false);
  const [actionError, setActionError] = useState("");
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showReportToast, setShowReportToast] = useState(false);
  const [reportError, setReportError] = useState("");
  const [reporting, setReporting] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const isOwner = (user?.uid || (isDemoMode ? DEMO_USER_ID : "")) === post.authorId;

  useEffect(() => {
    if (!useFirebase || !user || skipStatusFetch) return;

    if (!hasLikedOverride) {
      checkLiked("posts", post.id, user.uid).then(setLiked).catch(() => { });
    }
    if (!hasSavedOverride) {
      checkBookmarked(user.uid, post.id).then(setSaved).catch(() => { });
    }
  }, [useFirebase, user, post.id, hasLikedOverride, hasSavedOverride, skipStatusFetch]);

  useEffect(() => {
    if (!hasLikedOverride) {
      setLiked(post.isLiked || false);
    }
  }, [post.id, post.isLiked, hasLikedOverride]);

  useEffect(() => {
    if (hasLikedOverride) {
      setLiked(Boolean(initialLiked));
    }
  }, [post.id, hasLikedOverride, initialLiked]);

  useEffect(() => {
    if (hasSavedOverride) {
      setSaved(Boolean(initialSaved));
    }
  }, [post.id, hasSavedOverride, initialSaved]);

  useEffect(() => {
    setDisplayLikeCount(post.likes + (isDemoMode && readDemoIds("likedPosts").has(post.id) ? 1 : 0));
  }, [isDemoMode, post.id, post.likes]);

  useEffect(() => {
    setDisplayCommentCount(post.comments + (isDemoMode ? readDemoComments("posts", post.id).length : 0));
  }, [isDemoMode, post.id, post.comments]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowMenu(false);
    };
    if (showMenu) document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [showMenu]);

  const handleLike = async () => {
    if (likeBusy) return;
    setLikeBusy(true);
    setActionError("");
    try {
      if (useFirebase && user) {
        const nowLiked = await toggleLike("posts", post.id, user.uid, {
          userName: user.displayName || "User",
          userPhoto: user.photoURL || "",
        });
        const delta = nowLiked === liked ? 0 : nowLiked ? 1 : -1;
        setLiked(nowLiked);
        if (delta !== 0) {
          setDisplayLikeCount((count) => Math.max(0, count + delta));
        }
        if (nowLiked && post.authorId !== user.uid) {
          createNotification({
            userId: post.authorId,
            type: "like",
            actorId: user.uid,
            actorName: user.displayName || "User",
            actorPhoto: user.photoURL || "",
            message: "liked your post",
            targetUrl: `/post/${post.id}`,
          }).catch(() => {});
        }
      } else {
        if (!isDemoMode) {
          setActionError("Sign in or enter Demo mode to like posts.");
          return;
        }
        setLiked((prev) => {
          const next = !prev;
          setDisplayLikeCount((count) => (next ? count + 1 : Math.max(0, count - 1)));
          writeDemoId("likedPosts", post.id, next);
          return next;
        });
      }
    } catch {
      setActionError("Could not update this like. Please try again.");
    } finally {
      setLikeBusy(false);
    }
  };

  const handleBookmark = async () => {
    if (bookmarkBusy) return;
    setBookmarkBusy(true);
    setActionError("");
    try {
      if (useFirebase && user) {
        const nowSaved = await toggleBookmark(user.uid, post.id);
        setSaved(nowSaved);
      } else {
        if (!isDemoMode) {
          setActionError("Sign in or enter Demo mode to save posts.");
          return;
        }
        const nextSaved = !saved;
        setSaved(!saved);
        writeDemoId("savedPosts", post.id, nextSaved);
      }
    } catch {
      setActionError("Could not update this bookmark. Please try again.");
    } finally {
      setBookmarkBusy(false);
    }
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/post/${post.id}`;
    setActionError("");
    try {
      await navigator.clipboard.writeText(url);
      setShowShareToast(true);
      setTimeout(() => setShowShareToast(false), 2000);
    } catch {
      setActionError(`Could not copy the link. Share this URL instead: ${url}`);
    }
  };

  const handleReport = async () => {
    if (reporting) return;
    setShowMenu(false);
    setReportError("");
    if (!useFirebase || !user) {
      setReportError("Sign in to report posts.");
      return;
    }
    setReporting(true);
    try {
      await reportPost(post.id);
      setShowReportToast(true);
      window.setTimeout(() => setShowReportToast(false), 3000);
    } catch (error) {
      setReportError(error instanceof Error ? error.message : "Unable to report this post.");
    } finally {
      setReporting(false);
    }
  };

  const handleDelete = () => {
    if (onDelete) onDelete(post.id);
    setShowDeleteConfirm(false);
    setShowMenu(false);
  };

  return (
    <article className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="flex items-center gap-3 p-5 pb-3">
        <Link href={`/user/${post.authorId}`}>
          <Avatar src={post.authorPhoto} name={post.authorName}
            className="w-10 h-10 rounded-full bg-surface-hover object-cover hover:opacity-80 transition-opacity" />
        </Link>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Link href={`/user/${post.authorId}`} className="truncate text-sm font-semibold text-text-primary transition-colors hover:text-primary sm:text-base">{post.authorName}</Link>
            {post.carTag && (
              <Link href={post.carTag.carId ? `/garage/${post.carTag.carId}` : `/garage?car=${encodeURIComponent(`${post.carTag.year} ${post.carTag.make} ${post.carTag.model}`)}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--engage-accent)] transition-colors hover:underline">
                <Tag className="w-2.5 h-2.5" />{post.carTag.year} {post.carTag.make} {post.carTag.model}
              </Link>
            )}
          </div>
          <Link href={`/post/${post.id}`} className="text-[11px] text-text-muted hover:text-text-secondary transition-colors">{formatDistanceToNow(post.createdAt, { addSuffix: true })}</Link>
        </div>
        <div className="relative" ref={menuRef}>
          <button onClick={() => setShowMenu(!showMenu)} aria-label="Post options" aria-expanded={showMenu} className="grid size-10 place-items-center rounded-md hover:bg-surface-hover transition-colors">
            <MoreHorizontal className="size-5 text-text-secondary" aria-hidden="true" />
          </button>
          {showMenu && (
            <div className="absolute right-0 top-full mt-1 w-48 bg-surface-elevated border border-border rounded-2xl shadow-float z-20 py-1.5 animate-fade-in">
              <button onClick={handleShare} className="flex items-center gap-2.5 w-full px-3.5 py-2 text-[13px] text-text-secondary hover:bg-surface-hover transition-colors">
                <Link2 className="w-4 h-4" /> Copy Link
              </button>
              <Link href={`/post/${post.id}`} className="flex items-center gap-2.5 w-full px-3.5 py-2 text-[13px] text-text-secondary hover:bg-surface-hover transition-colors">
                <ExternalLink className="w-4 h-4" /> View Post
              </Link>
              {isOwner && (
                <>
                  <div className="border-t border-border my-1.5" />
                  <button onClick={() => { setShowDeleteConfirm(true); setShowMenu(false); }}
                    className="flex items-center gap-2.5 w-full px-3.5 py-2 text-[13px] text-danger hover:bg-danger/5 transition-colors">
                    <Trash2 className="w-4 h-4" /> Delete Post
                  </button>
                </>
              )}
              {!isOwner && (
                <>
                  <div className="border-t border-border my-1.5" />
                  <button
                    onClick={handleReport}
                    disabled={reporting}
                    className="flex items-center gap-2.5 w-full px-3.5 py-2 text-[13px] text-text-secondary hover:bg-surface-hover transition-colors"
                  >
                    <Flag className="w-4 h-4" /> {reporting ? "Reporting..." : "Report Post"}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="px-5 pb-3">
        <p className="text-sm leading-relaxed text-text-primary sm:text-[0.95rem]">{post.content}</p>
      </div>
      {post.images?.some(Boolean) && (
        <div className={`relative mx-3 mb-2 overflow-hidden rounded-lg sm:mx-4 ${post.images.filter(Boolean).length > 1 ? "grid grid-cols-2 gap-1" : ""}`}>
          {post.images.filter(Boolean).slice(0, 4).map((image, index) => (
            <img
              key={`${image}-${index}`}
              src={image}
              alt={`Post image ${index + 1}`}
              className={`w-full object-cover ${post.images.filter(Boolean).length > 1 ? "aspect-square" : "aspect-[16/10] sm:aspect-[16/8]"}`}
            />
          ))}
        </div>
      )}
      <div className="flex items-center justify-between gap-1 px-2 py-1.5 sm:px-3.5">
        <div className="flex items-center gap-0.5">
          <button onClick={handleLike} disabled={likeBusy} aria-label="Like post" aria-pressed={liked}
            className={`flex min-h-10 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors sm:text-sm ${liked ? "bg-primary/10 text-primary" : "text-text-secondary hover:bg-surface-hover"}`}>
            <Heart className={`size-4 ${liked ? "fill-primary" : ""}`} />{displayLikeCount}
          </button>
          <button onClick={() => setShowComments(!showComments)} aria-label="Comments" aria-expanded={showComments} className="flex min-h-10 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-hover sm:text-sm">
            <MessageCircle className="w-4 h-4" />{displayCommentCount}
          </button>
          <button onClick={handleShare} aria-label="Share post" className="flex min-h-10 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-hover sm:text-sm">
            <Share2 className="w-4 h-4" />
            <span className="hidden sm:inline">Share</span>
          </button>
        </div>
        <button onClick={handleBookmark} disabled={bookmarkBusy} aria-label="Bookmark post" aria-pressed={saved} className={`flex min-h-10 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors sm:text-sm ${saved ? "bg-primary/10 text-primary" : "text-text-secondary hover:bg-surface-hover"}`}>
          <Bookmark className={`w-4 h-4 ${saved ? "fill-primary" : ""}`} />
          <span className="hidden sm:inline">{saved ? "Saved" : "Save"}</span>
        </button>
      </div>
      {actionError && <p role="alert" className="mx-5 mb-3 break-words text-xs text-danger">{actionError}</p>}
      {showShareToast && (
        <div className="mx-5 mb-3 px-4 py-2.5 bg-surface-hover rounded-xl text-[12px] text-text-primary text-center animate-fade-in">
          Link copied to clipboard
        </div>
      )}
      {showReportToast && (
        <div className="mx-5 mb-3 px-4 py-2.5 bg-warning/8 border border-warning/15 rounded-xl text-[12px] text-text-primary text-center animate-fade-in">
          Post reported.
        </div>
      )}
      {reportError && (
        <div className="mx-5 mb-3 px-4 py-2.5 bg-danger/8 border border-danger/15 rounded-xl text-[12px] text-danger text-center animate-fade-in">
          {reportError}
        </div>
      )}
      {showDeleteConfirm && (
        <div className="mx-5 mb-4 p-4 bg-danger/5 border border-danger/10 rounded-2xl animate-fade-in">
          <p className="text-[13px] text-text-primary font-medium mb-3">Delete this post? This can&apos;t be undone.</p>
          <div className="flex gap-2">
            <button onClick={() => setShowDeleteConfirm(false)} className="flex-1 py-2 bg-surface-hover rounded-xl text-[12px] font-medium text-text-secondary hover:bg-border transition-colors">Cancel</button>
            <button onClick={handleDelete} className="flex-1 py-2 bg-danger text-white rounded-xl text-[12px] font-medium hover:bg-danger/90 transition-colors">Delete</button>
          </div>
        </div>
      )}
      <CommentSection
        postId={post.id}
        commentCount={displayCommentCount}
        expanded={showComments}
        onExpandedChange={setShowComments}
        onCommentAdded={() => setDisplayCommentCount((count) => count + 1)}
        postAuthor={{
          id: post.authorId,
          name: post.authorName,
          photo: post.authorPhoto,
        }}
      />
    </article>
  );
}
