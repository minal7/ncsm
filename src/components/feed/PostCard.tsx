"use client";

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
} from "@/lib/firestore";
import { Heart, MessageCircle, Share2, Bookmark, MoreHorizontal, Tag, Trash2, Flag, Link2, ExternalLink } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { CommentSection } from "./CommentSection";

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
  const hasLikedOverride = typeof initialLiked === "boolean";
  const hasSavedOverride = typeof initialSaved === "boolean";
  const [liked, setLiked] = useState(
    hasLikedOverride ? Boolean(initialLiked) : post.isLiked || false
  );
  const [likeBusy, setLikeBusy] = useState(false);
  const [displayLikeCount, setDisplayLikeCount] = useState(post.likes);
  const [displayCommentCount, setDisplayCommentCount] = useState(post.comments);
  const [saved, setSaved] = useState(hasSavedOverride ? Boolean(initialSaved) : false);
  const [showShareToast, setShowShareToast] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showReportToast, setShowReportToast] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const isOwner = user?.uid === post.authorId;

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
    setDisplayLikeCount(post.likes);
  }, [post.id, post.likes]);

  useEffect(() => {
    setDisplayCommentCount(post.comments);
  }, [post.id, post.comments]);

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
        setLiked((prev) => {
          const next = !prev;
          setDisplayLikeCount((count) => (next ? count + 1 : Math.max(0, count - 1)));
          return next;
        });
      }
    } finally {
      setLikeBusy(false);
    }
  };

  const handleBookmark = async () => {
    try {
      if (useFirebase && user) {
        const nowSaved = await toggleBookmark(user.uid, post.id);
        setSaved(nowSaved);
      } else {
        setSaved(!saved);
      }
    } catch {
      // Silently handle bookmark errors
    }
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/post/${post.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setShowShareToast(true);
      setTimeout(() => setShowShareToast(false), 2000);
    } catch {
      // Clipboard not available (e.g. non-HTTPS)
    }
  };

  const handleDelete = () => {
    if (onDelete) onDelete(post.id);
    setShowDeleteConfirm(false);
    setShowMenu(false);
  };

  return (
    <article className="bg-surface rounded-2xl shadow-subtle overflow-hidden card-hover animate-fade-in">
      <div className="flex items-center gap-3 p-5 pb-3">
        <Link href={`/user/${post.authorId}`}>
          <img src={post.authorPhoto} alt={post.authorName}
            className="w-10 h-10 rounded-full bg-surface-hover object-cover hover:opacity-80 transition-opacity" />
        </Link>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Link href={`/user/${post.authorId}`} className="font-semibold text-[13px] text-text-primary truncate hover:text-primary transition-colors">{post.authorName}</Link>
            {post.carTag && (
              <Link href={post.carTag.carId ? `/garage/${post.carTag.carId}` : `/garage?car=${encodeURIComponent(`${post.carTag.year} ${post.carTag.make} ${post.carTag.model}`)}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 bg-primary/8 text-primary rounded-full text-[10px] font-medium hover:bg-primary/12 transition-colors">
                <Tag className="w-2.5 h-2.5" />{post.carTag.year} {post.carTag.make} {post.carTag.model}
              </Link>
            )}
          </div>
          <Link href={`/post/${post.id}`} className="text-[11px] text-text-muted hover:text-text-secondary transition-colors">{formatDistanceToNow(post.createdAt, { addSuffix: true })}</Link>
        </div>
        <div className="relative" ref={menuRef}>
          <button onClick={() => setShowMenu(!showMenu)} className="p-1.5 rounded-full hover:bg-surface-hover transition-colors">
            <MoreHorizontal className="w-4 h-4 text-text-muted" />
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
                    onClick={() => { setShowReportToast(true); setShowMenu(false); setTimeout(() => setShowReportToast(false), 3000); }}
                    className="flex items-center gap-2.5 w-full px-3.5 py-2 text-[13px] text-text-secondary hover:bg-surface-hover transition-colors"
                  >
                    <Flag className="w-4 h-4" /> Report Post
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="px-5 pb-3">
        <p className="text-[14px] text-text-primary leading-relaxed">{post.content}</p>
      </div>
      {post.images?.length > 0 && post.images[0] && (
        <div className="relative mx-5 mb-3 rounded-xl overflow-hidden">
          <img src={post.images[0]} alt="Post image" className="w-full aspect-[16/10] object-cover" />
        </div>
      )}
      <div className="flex items-center justify-between px-5 py-3 border-t border-border">
        <div className="flex items-center gap-0.5">
          <button onClick={handleLike} disabled={likeBusy}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium transition-all ${liked ? "text-danger bg-danger/8" : "text-text-muted hover:bg-surface-hover hover:text-text-secondary"}`}>
            <Heart className={`w-4 h-4 transition-all ${liked ? "fill-danger scale-110" : ""}`} />{displayLikeCount}
          </button>
          <button onClick={() => setShowComments(!showComments)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium text-text-muted hover:bg-surface-hover hover:text-text-secondary transition-colors">
            <MessageCircle className="w-4 h-4" />{displayCommentCount}
          </button>
          <button onClick={handleShare} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium text-text-muted hover:bg-surface-hover hover:text-text-secondary transition-colors">
            <Share2 className="w-4 h-4" />
          </button>
        </div>
        <button onClick={handleBookmark} className={`p-2 rounded-full transition-all ${saved ? "text-accent bg-accent/8" : "text-text-muted hover:bg-surface-hover"}`}>
          <Bookmark className={`w-4 h-4 ${saved ? "fill-accent" : ""}`} />
        </button>
      </div>
      {showShareToast && (
        <div className="mx-5 mb-3 px-4 py-2.5 bg-surface-hover rounded-xl text-[12px] text-text-primary text-center animate-fade-in">
          Link copied to clipboard
        </div>
      )}
      {showReportToast && (
        <div className="mx-5 mb-3 px-4 py-2.5 bg-warning/8 border border-warning/15 rounded-xl text-[12px] text-text-primary text-center animate-fade-in">
          Post reported. Our team will review it.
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
        forceExpanded={showComments}
        postAuthor={{
          id: post.authorId,
          name: post.authorName,
          photo: post.authorPhoto,
        }}
      />
    </article>
  );
}
