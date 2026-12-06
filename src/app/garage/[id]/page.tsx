"use client";

import { Avatar } from "@/components/layout/Avatar";
import { useState, useEffect, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { toggleLike, checkLiked, createNotification } from "@/lib/firestore";
import { useCars } from "@/hooks/useCars";
import { useCarComments } from "@/hooks/useCarComments";
import { useConversations } from "@/hooks/useMessages";
import { useUserProfile } from "@/hooks/useUser";
import { DEMO_USER_ID, readDemoIds, writeDemoId } from "@/lib/demo-state";
import { EditCarModal, type EditCarData } from "@/components/garage/EditCarModal";
import { buildCommentIndex, countDescendants } from "@/lib/commentThreads";
import type { Car as CarType, Comment } from "@/types";
import {
  ArrowLeft,
  Heart,
  Share2,
  MessageCircle,
  Gauge,
  Settings2,
  Cog,
  Calendar,
  Palette,
  Car,
  Send,
  UserPlus,
  MapPin,
  Trash2,
  Tag,
  Loader2,
  SquarePen,
} from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";

const MAX_INLINE_DEPTH = 3;

function CarCommentLikeButton({
  carId,
  commentId,
  count,
  targetAuthor,
}: {
  carId: string;
  commentId: string;
  count: number;
  targetAuthor: { id: string; name: string; photo: string };
}) {
  const { user, isDemoMode } = useAuth();
  const fbActive = isConfigured && !isDemoMode && !!user;
  const [liked, setLiked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [displayCount, setDisplayCount] = useState(count);

  useEffect(() => {
    if (fbActive && user) {
      checkLiked(`cars/${carId}/comments`, commentId, user.uid).then(setLiked).catch(() => {});
    }
  }, [fbActive, user, carId, commentId]);

  useEffect(() => {
    setDisplayCount(count);
  }, [count, commentId]);

  return (
    <button
      onClick={async () => {
        if (busy) return;
        setBusy(true);
        try {
          if (fbActive && user) {
            const nowLiked = await toggleLike(`cars/${carId}/comments`, commentId, user.uid, {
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
                message: "liked your car comment",
                targetUrl: `/garage/${carId}/thread/${commentId}`,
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
          setBusy(false);
        }
      }}
      disabled={busy}
      className={`flex items-center gap-1 text-[11px] transition-colors ${liked ? "text-danger" : "text-text-muted hover:text-danger"}`}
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

function CarCommentThreadNode({
  comment,
  carId,
  byParent,
  depth,
  onReply,
}: {
  comment: Comment;
  carId: string;
  byParent: Map<string, Comment[]>;
  depth: number;
  onReply: (id: string, name: string) => void;
}) {
  const replies = byParent.get(comment.id) ?? [];
  const hideDeeper = depth >= MAX_INLINE_DEPTH;
  const remainingCount = hideDeeper ? countDescendants(comment.id, byParent) : 0;
  const replyContainerClass =
    depth >= 2 ? "space-y-3 mt-2" : "ml-8 pl-4 border-l-2 border-border space-y-3";
  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        <Link href={`/user/${comment.authorId}`}>
          <Avatar src={comment.authorPhoto} name={comment.authorName}
            className={`${depth === 0 ? "w-8 h-8" : "w-7 h-7"} rounded-full object-cover shrink-0`}
          />
        </Link>
        <div className="flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Link href={`/user/${comment.authorId}`} className="text-[13px] font-medium text-text-primary hover:underline">
              {comment.authorName}
            </Link>
            <CommentFlairTag comment={comment} />
            <span className="text-[11px] text-text-muted">{formatDistanceToNow(comment.createdAt, { addSuffix: true })}</span>
          </div>
          <p className="text-[13px] text-text-secondary mt-0.5">{comment.content}</p>
          <div className="flex items-center gap-3 mt-1">
            <CarCommentLikeButton
              carId={carId}
              commentId={comment.id}
              count={comment.likes}
              targetAuthor={{ id: comment.authorId, name: comment.authorName, photo: comment.authorPhoto }}
            />
            <button
              onClick={() => onReply(comment.id, comment.authorName)}
              className="text-[11px] text-text-muted hover:text-text-secondary transition-colors"
            >
              Reply
            </button>
          </div>
        </div>
      </div>
      {replies.length > 0 && !hideDeeper && (
        <div className={replyContainerClass}>
          {replies.map((reply) => (
            <CarCommentThreadNode
              key={reply.id}
              comment={reply}
              carId={carId}
              byParent={byParent}
              depth={depth + 1}
              onReply={onReply}
            />
          ))}
        </div>
      )}
      {hideDeeper && remainingCount > 0 && (
        <div className="ml-8">
          <Link href={`/garage/${carId}/thread/${comment.id}`} className="text-[11px] font-medium text-primary hover:underline">
            View {remainingCount} more repl{remainingCount === 1 ? "y" : "ies"} in thread
          </Link>
        </div>
      )}
    </div>
  );
}

export default function CarDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, isDemoMode } = useAuth();
  const userId = user?.uid;
  const { cars, loading: carsLoading, removeCar, updateCar } = useCars();
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const car = cars.find((c) => c.id === params.id);

  const carId = car?.id || (params.id as string);
  const { comments, loading: commentsLoading, postComment } = useCarComments(
    carId,
    car
      ? {
          id: car.ownerId,
          name: car.ownerName,
          photo: car.ownerPhoto,
        }
      : undefined
  );
  const { startConversation } = useConversations();
  const ownerProfileId = car && user?.uid === car.ownerId ? "" : car?.ownerId || "";
  const ownerProfile = useUserProfile(ownerProfileId);

  const owner = ownerProfile.profile;

  const [liked, setLiked] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [displayLikeCount, setDisplayLikeCount] = useState(car?.likes || 0);
  const [actionError, setActionError] = useState("");
  const [showShareToast, setShowShareToast] = useState(false);
  const [shareError, setShareError] = useState("");
  const [commentText, setCommentText] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const [commentError, setCommentError] = useState("");
  const [replyingTo, setReplyingTo] = useState<{ id: string; name: string } | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    if (car) {
      setDisplayLikeCount(car.likes + (isDemoMode && readDemoIds("likedCars").has(car.id) ? 1 : 0));
    }
  }, [car, isDemoMode]);

  useEffect(() => {
    const activeCarId = car?.id;
    if (!activeCarId) return;

    if (!useFirebase || !userId) {
      setLiked(isDemoMode ? readDemoIds("likedCars").has(activeCarId) : false);
      return;
    }

    let isActive = true;
    checkLiked("cars", activeCarId, userId)
      .then((result) => {
        if (!isActive) return;
        setLiked(result);
      })
      .catch(() => {});

    return () => {
      isActive = false;
    };
  }, [isDemoMode, useFirebase, userId, car?.id]);

  const { roots: rootComments, byParent: repliesByParent } = useMemo(
    () => buildCommentIndex(comments),
    [comments]
  );

  if (carsLoading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="w-6 h-6 text-primary animate-spin" />
      </div>
    );
  }

  if (!car) {
    return (
      <div className="text-center py-20">
        <Car className="w-16 h-16 text-text-muted mx-auto mb-4 opacity-30" />
        <h2 className="text-[20px] font-bold text-text-primary mb-2">Car Not Found</h2>
        <p className="text-text-muted mb-4">This car doesn&apos;t exist or has been removed.</p>
        <button onClick={() => router.push("/garage")} className="px-4 py-2 bg-primary text-white rounded-full text-[13px] font-medium hover:bg-primary-hover transition-colors">
          Back to Garage
        </button>
      </div>
    );
  }

  const ownerCars = cars.filter((c) => c.ownerId === car.ownerId && c.id !== car.id);
  const ownerCarsCount = cars.filter((c) => c.ownerId === car.ownerId).length;
  const ownerFollowersCount = ownerProfile.followersCount;
  const isOwner = (user?.uid || (isDemoMode ? DEMO_USER_ID : "")) === car.ownerId;

  const handleLike = async () => {
    if (likeBusy) return;
    setLikeBusy(true);
    try {
      if (useFirebase && user && car) {
        const nowLiked = await toggleLike("cars", car.id, user.uid, {
          userName: user.displayName || "User",
          userPhoto: user.photoURL || "",
        });
        const delta = nowLiked === liked ? 0 : nowLiked ? 1 : -1;
        setLiked(nowLiked);
        if (delta !== 0) {
          setDisplayLikeCount((value) => Math.max(0, value + delta));
        }
        if (nowLiked && car.ownerId !== user.uid) {
          createNotification({
            userId: car.ownerId,
            type: "like",
            actorId: user.uid,
            actorName: user.displayName || "User",
            actorPhoto: user.photoURL || "",
            message: "liked your car",
            targetUrl: `/garage/${car.id}`,
          }).catch(() => {});
        }
      } else {
        if (!isDemoMode) {
          setActionError("Sign in or enter Demo mode to like cars.");
          return;
        }
        setLiked((prev) => {
          const next = !prev;
          setDisplayLikeCount((value) => (next ? value + 1 : Math.max(0, value - 1)));
          writeDemoId("likedCars", car.id, next);
          return next;
        });
      }
    } finally {
      setLikeBusy(false);
    }
  };

  const handleShare = async () => {
    setShareError("");
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShowShareToast(true);
      setTimeout(() => setShowShareToast(false), 2000);
    } catch {
      setShareError(`Could not copy the link. Share this URL instead: ${window.location.href}`);
    }
  };

  const handleComment = async () => {
    if (!commentText.trim() || sendingComment) return;
    setSendingComment(true);
    setCommentError("");
    try {
      await postComment(commentText.trim(), replyingTo?.id, replyingTo?.name);
      setCommentText("");
      setReplyingTo(null);
    } catch (error) {
      setCommentError(error instanceof Error ? error.message : "Could not send your comment.");
    } finally {
      setSendingComment(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Delete this car? This cannot be undone.")) return;
    await removeCar(car.id);
    router.push("/garage");
  };

  const handleSaveEdit = async (data: EditCarData) => {
    const specs: NonNullable<CarType["specs"]> = {};
    if (data.engine.trim()) specs.engine = data.engine.trim();
    if (data.transmission.trim()) specs.transmission = data.transmission.trim();
    if (data.drivetrain.trim()) specs.drivetrain = data.drivetrain.trim();

    const parsedHorsepower = Number.parseInt(data.horsepower, 10);
    if (!Number.isNaN(parsedHorsepower)) {
      specs.horsepower = parsedHorsepower;
    }
    const parsedMileage = Number.parseInt(data.mileage, 10);
    if (!Number.isNaN(parsedMileage)) {
      specs.mileage = parsedMileage;
    }
    const parsedYear = Number.parseInt(data.year, 10);

    setSavingEdit(true);
    try {
      await updateCar(car.id, {
        make: data.make.trim(),
        model: data.model.trim(),
        year: Number.isNaN(parsedYear) ? car.year : parsedYear,
        color: data.color.trim(),
        description: data.description.trim(),
        specs: Object.keys(specs).length > 0 ? specs : null,
        mods: data.mods.map((mod) => mod.trim()).filter(Boolean),
      });
      setShowEditModal(false);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      <button onClick={() => router.back()} className="flex items-center gap-2 text-[13px] text-text-muted hover:text-text-primary mb-4 transition-colors">
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      <div className="relative rounded-2xl overflow-hidden mb-6">
        <img src={car.images?.[0] ?? "https://images.unsplash.com/photo-1494976388531-d1058494cdd8?w=800&q=80"} alt={`${car.year} ${car.make} ${car.model}`} className="w-full aspect-[16/9] object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
        <div className="absolute bottom-4 left-4 right-4">
          <h1 className="text-[28px] sm:text-3xl font-bold text-white drop-shadow-lg">
            {car.year} {car.make} {car.model}
          </h1>
          <div className="flex items-center gap-2 mt-1">
            <Palette className="w-4 h-4 text-white/70" />
            <span className="text-white/80 text-[13px]">{car.color}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleLike}
              disabled={likeBusy}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-medium transition-all ${
                liked
                  ? "bg-danger/10 text-danger border border-danger/20"
                  : "bg-surface shadow-subtle text-text-secondary hover:bg-surface-hover"
              }`}
            >
              <Heart className={`w-4 h-4 ${liked ? "fill-danger" : ""}`} />
              {displayLikeCount}
            </button>
            <button onClick={handleShare} className="flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-medium bg-surface shadow-subtle text-text-secondary hover:bg-surface-hover transition-colors">
              <Share2 className="w-4 h-4" />
              Share
            </button>
            {!isOwner && (
              <button
                onClick={async () => {
                  const convId = await startConversation(
                    car.ownerId,
                    car.ownerName,
                    car.ownerPhoto
                  );
                  router.push(`/messages/${convId}`);
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-medium bg-primary text-white hover:bg-primary-hover transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                Message Owner
              </button>
            )}
          </div>

          {actionError && <p role="alert" className="text-xs text-danger">{actionError}</p>}

          {showShareToast && (
            <div className="fixed bottom-24 left-1/2 -translate-x-1/2 px-4 py-2 bg-surface-elevated rounded-2xl text-[13px] text-text-primary shadow-lg z-50 animate-fade-in">
              Link copied to clipboard!
            </div>
          )}
          {shareError && <p role="alert" className="mt-2 break-words text-xs text-danger">{shareError}</p>}

          <div className="bg-surface rounded-2xl shadow-subtle p-5">
            <h2 className="text-[17px] font-semibold text-text-primary mb-3">About This Car</h2>
            <p className="text-[13px] text-text-secondary leading-relaxed">{car.description}</p>
          </div>

          {car.specs && (
            <div className="bg-surface rounded-2xl shadow-subtle p-5">
              <h2 className="text-[17px] font-semibold text-text-primary mb-4">Specifications</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {car.specs.engine && (
                  <div className="flex items-start gap-3 p-3 bg-surface-hover rounded-xl">
                    <Cog className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                    <div><div className="text-[11px] text-text-muted">Engine</div><div className="text-[13px] font-medium text-text-primary">{car.specs.engine}</div></div>
                  </div>
                )}
                {car.specs.horsepower && (
                  <div className="flex items-start gap-3 p-3 bg-surface-hover rounded-xl">
                    <Gauge className="w-5 h-5 text-accent mt-0.5 shrink-0" />
                    <div><div className="text-[11px] text-text-muted">Power</div><div className="text-[13px] font-medium text-text-primary">{car.specs.horsepower} HP</div></div>
                  </div>
                )}
                {car.specs.transmission && (
                  <div className="flex items-start gap-3 p-3 bg-surface-hover rounded-xl">
                    <Settings2 className="w-5 h-5 text-secondary mt-0.5 shrink-0" />
                    <div><div className="text-[11px] text-text-muted">Transmission</div><div className="text-[13px] font-medium text-text-primary">{car.specs.transmission}</div></div>
                  </div>
                )}
                {car.specs.drivetrain && (
                  <div className="flex items-start gap-3 p-3 bg-surface-hover rounded-xl">
                    <Car className="w-5 h-5 text-success mt-0.5 shrink-0" />
                    <div><div className="text-[11px] text-text-muted">Drivetrain</div><div className="text-[13px] font-medium text-text-primary">{car.specs.drivetrain}</div></div>
                  </div>
                )}
                {car.specs.mileage && (
                  <div className="flex items-start gap-3 p-3 bg-surface-hover rounded-xl">
                    <Calendar className="w-5 h-5 text-warning mt-0.5 shrink-0" />
                    <div><div className="text-[11px] text-text-muted">Mileage</div><div className="text-[13px] font-medium text-text-primary">{car.specs.mileage.toLocaleString()} miles</div></div>
                  </div>
                )}
              </div>
            </div>
          )}

          {car.mods && car.mods.length > 0 && (
            <div className="bg-surface rounded-2xl shadow-subtle p-5">
              <h2 className="text-[17px] font-semibold text-text-primary mb-4">Modifications</h2>
              <div className="flex flex-wrap gap-2">
                {car.mods.map((mod) => (
                  <span key={mod} className="px-3 py-1.5 bg-primary/10 text-primary text-[13px] rounded-full font-medium">{mod}</span>
                ))}
              </div>
            </div>
          )}

          <div className="bg-surface rounded-2xl shadow-subtle p-5">
            <h2 className="text-[17px] font-semibold text-text-primary mb-4">
              Comments ({commentsLoading ? "..." : comments.length})
            </h2>

            <div className="mb-6">
              {replyingTo && (
                <div className="flex flex-wrap items-center gap-2 mb-2 px-3 py-1.5 bg-primary/5 border border-primary/10 rounded-lg text-[11px] text-text-muted">
                  <span>Replying to</span>
                  <span className="font-medium text-primary">{replyingTo.name}</span>
                  <button onClick={() => { setReplyingTo(null); setCommentText(""); }} className="ml-auto p-0.5 hover:bg-surface-hover rounded">
                    <span className="text-text-muted text-[11px]">✕</span>
                  </button>
                </div>
              )}
              <div className="flex gap-3">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center shrink-0 overflow-hidden">
                  {user?.photoURL ? (
                    <img src={user.photoURL} alt="You" className="w-8 h-8 rounded-full object-cover" />
                  ) : (
                    <span className="text-white text-[11px] font-bold">U</span>
                  )}
                </div>
                <div className="flex-1 flex gap-2">
                  <input type="text" value={commentText} disabled={sendingComment} onChange={(e) => setCommentText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleComment()} placeholder={replyingTo ? `Reply to ${replyingTo.name}...` : "Add a comment..."} className="flex-1 bg-surface-hover border-none shadow-subtle rounded-xl px-3 py-2 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30" />
                  <button onClick={handleComment} disabled={!commentText.trim() || sendingComment} aria-label="Send car comment" className="p-2 bg-primary text-white rounded-full hover:bg-primary-hover disabled:opacity-40 transition-all">
                    <Send className="w-4 h-4" />
                  </button>
                </div>
                {commentError && <p role="alert" className="mt-2 text-xs text-danger">{commentError}</p>}
              </div>
            </div>

            <div className="space-y-4">
              {commentsLoading ? (
                <div className="flex justify-center py-4">
                  <Loader2 className="w-5 h-5 text-text-muted animate-spin" />
                </div>
              ) : (
                rootComments.map((comment) => (
                  <CarCommentThreadNode
                    key={comment.id}
                    comment={comment}
                    carId={car.id}
                    byParent={repliesByParent}
                    depth={0}
                    onReply={(id, name) => {
                      setReplyingTo({ id, name });
                      setCommentText("");
                    }}
                  />
                ))
              )}
              {!commentsLoading && rootComments.length === 0 && (
                <p className="text-[13px] text-text-muted text-center py-4">No comments yet. Be the first!</p>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          {isOwner && (
            <div className="bg-surface rounded-2xl shadow-subtle p-5">
              <h3 className="text-[13px] font-semibold text-text-muted uppercase tracking-wider mb-3">Manage Listing</h3>
              <p className="text-[11px] text-text-secondary mb-4">
                This is your car listing. Update the details or remove it from your garage.
              </p>
              <div className="space-y-2">
                <button
                  onClick={() => setShowEditModal(true)}
                  className="w-full flex items-center justify-center gap-1.5 py-2 rounded-full text-[11px] font-medium bg-primary text-white hover:bg-primary-hover transition-colors"
                >
                  <SquarePen className="w-3.5 h-3.5" />
                  Edit Details
                </button>
                <button
                  onClick={handleDelete}
                  className="w-full flex items-center justify-center gap-1.5 py-2 rounded-full text-[11px] font-medium bg-danger/10 text-danger border border-danger/20 hover:bg-danger/20 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Listing
                </button>
              </div>
            </div>
          )}

          {!isOwner && owner && (
            <div className="bg-surface rounded-2xl shadow-subtle p-5">
              <h3 className="text-[13px] font-semibold text-text-muted uppercase tracking-wider mb-3">Owner</h3>
              <Link href={`/user/${owner.uid}`} className="flex items-center gap-3 mb-3 hover:opacity-80 transition-opacity">
                <Avatar src={owner.photoURL} name={owner.displayName} className="w-12 h-12 rounded-full object-cover ring-2 ring-border" />
                <div>
                  <div className="font-semibold text-[13px] text-text-primary">{owner.displayName}</div>
                  {owner.location && (
                    <div className="flex items-center gap-1 text-[11px] text-text-muted">
                      <MapPin className="w-3 h-3" />{owner.location}
                    </div>
                  )}
                </div>
              </Link>
              {owner.bio && <p className="text-[11px] text-text-secondary mb-3">{owner.bio}</p>}
              <div className="flex gap-4 mb-3 text-center">
                <div><div className="text-[13px] font-bold text-text-primary">{ownerCarsCount}</div><div className="text-[10px] text-text-muted">Cars</div></div>
                <div><div className="text-[13px] font-bold text-text-primary">{ownerProfile.loading ? "..." : ownerFollowersCount.toLocaleString()}</div><div className="text-[10px] text-text-muted">Followers</div></div>
              </div>
              <div className="flex gap-2">
                <Link href={`/user/${owner.uid}`} className="flex-1 py-2 text-center bg-surface-hover shadow-subtle rounded-full text-[11px] font-medium text-text-secondary hover:bg-border transition-colors">
                  View Profile
                </Link>
                <button
                  onClick={ownerProfile.toggleFollow}
                  disabled={ownerProfile.followBusy}
                  className={`flex items-center justify-center gap-1 flex-1 py-2 rounded-full text-[11px] font-medium transition-colors ${
                    ownerProfile.isFollowing
                      ? "bg-surface-hover shadow-subtle text-text-secondary hover:bg-danger/10 hover:text-danger"
                      : "bg-primary text-white hover:bg-primary-hover"
                  } disabled:opacity-60`}
                >
                  <UserPlus className="w-3 h-3" /> {ownerProfile.isFollowing ? "Following" : "Follow"}
                </button>
              </div>
            </div>
          )}

          {ownerCars.length > 0 && (
            <div className="bg-surface rounded-2xl shadow-subtle p-5">
              <h3 className="text-[13px] font-semibold text-text-muted uppercase tracking-wider mb-3">
                {isOwner ? "Your Other Cars" : `More from ${car.ownerName}`}
              </h3>
              <div className="space-y-3">
                {ownerCars.map((otherCar) => (
                  <Link key={otherCar.id} href={`/garage/${otherCar.id}`} className="flex items-center gap-3 p-2 rounded-xl hover:bg-surface-hover transition-colors">
                    <img src={otherCar.images?.[0] ?? "https://images.unsplash.com/photo-1494976388531-d1058494cdd8?w=400&q=80"} alt={`${otherCar.year} ${otherCar.make} ${otherCar.model}`} className="w-16 h-12 rounded-lg object-cover" />
                    <div>
                      <div className="text-[13px] font-medium text-text-primary">{otherCar.year} {otherCar.make} {otherCar.model}</div>
                      {otherCar.specs?.horsepower && <div className="text-[11px] text-text-muted">{otherCar.specs.horsepower} HP</div>}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="bg-surface rounded-2xl shadow-subtle p-5">
            <h3 className="text-[13px] font-semibold text-text-muted uppercase tracking-wider mb-2">Added to Garage</h3>
            <p className="text-[13px] text-text-primary">{format(car.createdAt, "MMMM d, yyyy")}</p>
          </div>
        </div>
      </div>
      {isOwner && showEditModal && (
        <EditCarModal
          isOpen={showEditModal}
          car={car}
          saving={savingEdit}
          onClose={() => setShowEditModal(false)}
          onSave={handleSaveEdit}
        />
      )}
    </div>
  );
}
