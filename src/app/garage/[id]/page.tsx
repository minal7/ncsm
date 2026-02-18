"use client";

import { useState, useEffect, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { toggleLike, checkLiked } from "@/lib/firestore";
import { useCars } from "@/hooks/useCars";
import { useCarComments } from "@/hooks/useCarComments";
import { useConversations } from "@/hooks/useMessages";
import { useUserProfile } from "@/hooks/useUser";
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
} from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";

function CarCommentLikeButton({ carId, commentId, initialCount }: { carId: string; commentId: string; initialCount: number }) {
  const { user, isDemoMode } = useAuth();
  const fbActive = isConfigured && !isDemoMode && !!user;
  const [liked, setLiked] = useState(false);
  const [count, setCount] = useState(initialCount);

  useEffect(() => {
    if (fbActive && user) {
      checkLiked(`cars/${carId}/comments`, commentId, user.uid).then(setLiked).catch(() => {});
    }
  }, [fbActive, user, carId, commentId]);

  return (
    <button
      onClick={async () => {
        if (fbActive && user) {
          const nowLiked = await toggleLike(`cars/${carId}/comments`, commentId, user.uid);
          setLiked(nowLiked);
          setCount((c) => (nowLiked ? c + 1 : c - 1));
        } else {
          setLiked(!liked);
          setCount((c) => (liked ? c - 1 : c + 1));
        }
      }}
      className={`flex items-center gap-1 text-xs transition-colors ${liked ? "text-danger" : "text-text-muted hover:text-danger"}`}
    >
      <Heart className={`w-3 h-3 ${liked ? "fill-danger" : ""}`} />
      {count > 0 ? count : "Like"}
    </button>
  );
}

export default function CarDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, isDemoMode } = useAuth();
  const { cars, removeCar } = useCars();
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const car = cars.find((c) => c.id === params.id);

  const carId = car?.id || (params.id as string);
  const { comments, postComment } = useCarComments(carId);
  const { startConversation } = useConversations();
  const ownerProfile = useUserProfile(car?.ownerId || "");

  const owner = ownerProfile.profile;

  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(car?.likes || 0);
  const [showShareToast, setShowShareToast] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [replyingTo, setReplyingTo] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    if (car) setLikeCount(car.likes);
  }, [car]);

  useEffect(() => {
    if (useFirebase && user && car) {
      checkLiked("cars", car.id, user.uid).then(setLiked).catch(() => {});
    }
  }, [useFirebase, user, car]);

  const { roots: rootComments, byParent: repliesByParent } = useMemo(() => {
    const safeTime = (c: { createdAt: unknown }) => {
      const t = c.createdAt;
      if (t instanceof Date) return t.getTime();
      if (t && typeof t === "object" && "seconds" in t && typeof (t as { seconds: number }).seconds === "number") {
        return (t as { seconds: number }).seconds * 1000;
      }
      return 0;
    };
    const roots = comments
      .filter((c) => !c.replyTo)
      .sort((a, b) => safeTime(a) - safeTime(b));
    const byParent = new Map<string, typeof comments>();
    for (const c of comments) {
      if (c.replyTo) {
        const list = byParent.get(c.replyTo) ?? [];
        list.push(c);
        byParent.set(c.replyTo, list);
      }
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => safeTime(a) - safeTime(b));
    }
    return { roots, byParent };
  }, [comments]);

  if (!car) {
    return (
      <div className="text-center py-20">
        <Car className="w-16 h-16 text-text-muted mx-auto mb-4 opacity-30" />
        <h2 className="text-xl font-bold text-text-primary mb-2">Car Not Found</h2>
        <p className="text-text-muted mb-4">This car doesn&apos;t exist or has been removed.</p>
        <button onClick={() => router.push("/garage")} className="px-4 py-2 bg-primary text-white rounded-xl text-sm font-medium hover:bg-primary-hover transition-colors">
          Back to Garage
        </button>
      </div>
    );
  }

  const ownerCars = cars.filter((c) => c.ownerId === car.ownerId && c.id !== car.id);

  const handleLike = async () => {
    if (useFirebase && user && car) {
      const nowLiked = await toggleLike("cars", car.id, user.uid);
      setLiked(nowLiked);
      setLikeCount((c) => (nowLiked ? c + 1 : c - 1));
    } else {
      setLiked(!liked);
      setLikeCount(liked ? likeCount - 1 : likeCount + 1);
    }
  };

  const handleShare = () => {
    navigator.clipboard?.writeText(window.location.href);
    setShowShareToast(true);
    setTimeout(() => setShowShareToast(false), 2000);
  };

  const handleComment = async () => {
    if (!commentText.trim()) return;
    await postComment(commentText.trim(), replyingTo?.id, replyingTo?.name);
    setCommentText("");
    setReplyingTo(null);
  };

  return (
    <div className="max-w-4xl mx-auto">
      <button onClick={() => router.back()} className="flex items-center gap-2 text-sm text-text-muted hover:text-text-primary mb-4 transition-colors">
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      <div className="relative rounded-2xl overflow-hidden mb-6">
        <img src={car.images?.[0] ?? "https://images.unsplash.com/photo-1494976388531-d1058494cdd8?w=800&q=80"} alt={`${car.year} ${car.make} ${car.model}`} className="w-full aspect-[16/9] object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
        <div className="absolute bottom-4 left-4 right-4">
          <h1 className="text-2xl sm:text-3xl font-bold text-white drop-shadow-lg">
            {car.year} {car.make} {car.model}
          </h1>
          <div className="flex items-center gap-2 mt-1">
            <Palette className="w-4 h-4 text-white/70" />
            <span className="text-white/80 text-sm">{car.color}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={handleLike} className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium transition-all ${liked ? "bg-danger/10 text-danger border border-danger/20" : "bg-surface border border-border text-text-secondary hover:bg-surface-hover"}`}>
              <Heart className={`w-4 h-4 ${liked ? "fill-danger" : ""}`} />
              {likeCount}
            </button>
            <button onClick={handleShare} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium bg-surface border border-border text-text-secondary hover:bg-surface-hover transition-colors">
              <Share2 className="w-4 h-4" />
              Share
            </button>
            <button
              onClick={async () => {
                const convId = await startConversation(
                  car.ownerId,
                  car.ownerName,
                  car.ownerPhoto
                );
                router.push(`/messages/${convId}`);
              }}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium bg-primary text-white hover:bg-primary-hover transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              Message Owner
            </button>
            {user?.uid === car.ownerId && (
              <button onClick={async () => { if (confirm("Delete this car? This cannot be undone.")) { await removeCar(car.id); router.push("/garage"); } }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium bg-danger/10 text-danger border border-danger/20 hover:bg-danger/20 transition-colors">
                <Trash2 className="w-4 h-4" />
                Delete
              </button>
            )}
          </div>

          {showShareToast && (
            <div className="fixed bottom-24 left-1/2 -translate-x-1/2 px-4 py-2 bg-surface-elevated border border-border rounded-xl text-sm text-text-primary shadow-lg z-50 animate-fade-in">
              Link copied to clipboard!
            </div>
          )}

          <div className="bg-surface border border-border rounded-2xl p-5">
            <h2 className="text-lg font-semibold text-text-primary mb-3">About This Car</h2>
            <p className="text-sm text-text-secondary leading-relaxed">{car.description}</p>
          </div>

          {car.specs && (
            <div className="bg-surface border border-border rounded-2xl p-5">
              <h2 className="text-lg font-semibold text-text-primary mb-4">Specifications</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {car.specs.engine && (
                  <div className="flex items-start gap-3 p-3 bg-surface-hover rounded-xl">
                    <Cog className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                    <div><div className="text-xs text-text-muted">Engine</div><div className="text-sm font-medium text-text-primary">{car.specs.engine}</div></div>
                  </div>
                )}
                {car.specs.horsepower && (
                  <div className="flex items-start gap-3 p-3 bg-surface-hover rounded-xl">
                    <Gauge className="w-5 h-5 text-accent mt-0.5 shrink-0" />
                    <div><div className="text-xs text-text-muted">Power</div><div className="text-sm font-medium text-text-primary">{car.specs.horsepower} HP</div></div>
                  </div>
                )}
                {car.specs.transmission && (
                  <div className="flex items-start gap-3 p-3 bg-surface-hover rounded-xl">
                    <Settings2 className="w-5 h-5 text-secondary mt-0.5 shrink-0" />
                    <div><div className="text-xs text-text-muted">Transmission</div><div className="text-sm font-medium text-text-primary">{car.specs.transmission}</div></div>
                  </div>
                )}
                {car.specs.drivetrain && (
                  <div className="flex items-start gap-3 p-3 bg-surface-hover rounded-xl">
                    <Car className="w-5 h-5 text-success mt-0.5 shrink-0" />
                    <div><div className="text-xs text-text-muted">Drivetrain</div><div className="text-sm font-medium text-text-primary">{car.specs.drivetrain}</div></div>
                  </div>
                )}
                {car.specs.mileage && (
                  <div className="flex items-start gap-3 p-3 bg-surface-hover rounded-xl">
                    <Calendar className="w-5 h-5 text-warning mt-0.5 shrink-0" />
                    <div><div className="text-xs text-text-muted">Mileage</div><div className="text-sm font-medium text-text-primary">{car.specs.mileage.toLocaleString()} miles</div></div>
                  </div>
                )}
              </div>
            </div>
          )}

          {car.mods && car.mods.length > 0 && (
            <div className="bg-surface border border-border rounded-2xl p-5">
              <h2 className="text-lg font-semibold text-text-primary mb-4">Modifications</h2>
              <div className="flex flex-wrap gap-2">
                {car.mods.map((mod) => (
                  <span key={mod} className="px-3 py-1.5 bg-primary/10 text-primary text-sm rounded-full font-medium">{mod}</span>
                ))}
              </div>
            </div>
          )}

          <div className="bg-surface border border-border rounded-2xl p-5">
            <h2 className="text-lg font-semibold text-text-primary mb-4">Comments ({comments.length})</h2>

            <div className="mb-6">
              {replyingTo && (
                <div className="flex flex-wrap items-center gap-2 mb-2 px-3 py-1.5 bg-primary/5 border border-primary/10 rounded-lg text-xs text-text-muted">
                  <span>Replying to</span>
                  <span className="font-medium text-primary">{replyingTo.name}</span>
                  <Link href={`/garage/${car.id}`} className="inline-flex items-center gap-1 px-2 py-0.5 bg-primary/10 text-primary rounded-full text-xs font-medium hover:bg-primary/20">
                    <Tag className="w-3 h-3" />{car.year} {car.make} {car.model}
                  </Link>
                  <button onClick={() => { setReplyingTo(null); setCommentText(""); }} className="ml-auto p-0.5 hover:bg-surface-hover rounded">
                    <span className="text-text-muted text-xs">✕</span>
                  </button>
                </div>
              )}
              {!replyingTo && (
                <div className="flex items-center gap-2 mb-2">
                  <Link href={`/garage/${car.id}`} className="inline-flex items-center gap-1 px-2.5 py-1 bg-primary/10 text-primary rounded-full text-xs font-medium hover:bg-primary/20">
                    <Tag className="w-3.5 h-3.5" />{car.year} {car.make} {car.model}
                  </Link>
                </div>
              )}
              <div className="flex gap-3">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center shrink-0 overflow-hidden">
                  {user?.photoURL ? (
                    <img src={user.photoURL} alt="You" className="w-8 h-8 rounded-full object-cover" />
                  ) : (
                    <span className="text-white text-xs font-bold">U</span>
                  )}
                </div>
                <div className="flex-1 flex gap-2">
                  <input type="text" value={commentText} onChange={(e) => setCommentText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleComment()} placeholder={replyingTo ? `Reply to ${replyingTo.name}...` : "Add a comment..."} className="flex-1 bg-surface-hover border border-border rounded-xl px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/50" />
                  <button onClick={handleComment} disabled={!commentText.trim()} className="p-2 bg-primary text-white rounded-xl hover:bg-primary-hover disabled:opacity-40 transition-all">
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              {rootComments.map((comment) => {
                const replies = repliesByParent.get(comment.id) ?? [];
                return (
                  <div key={comment.id} className="space-y-3">
                    <div className="flex gap-3">
                      <Link href={`/user/${comment.authorId}`}>
                        <img src={comment.authorPhoto} alt={comment.authorName} className="w-8 h-8 rounded-full object-cover shrink-0" />
                      </Link>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <Link href={`/user/${comment.authorId}`} className="text-sm font-medium text-text-primary hover:underline">{comment.authorName}</Link>
                          {comment.authorCarTag && (
                            <Link
                              href={comment.authorCarTag.carId ? `/garage/${comment.authorCarTag.carId}` : `/garage?car=${encodeURIComponent(`${comment.authorCarTag.year} ${comment.authorCarTag.make} ${comment.authorCarTag.model}`)}`}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-primary/10 text-primary rounded-full text-[10px] font-medium hover:bg-primary/20"
                            >
                              <Tag className="w-2.5 h-2.5" />
                              {comment.authorCarTag.year} {comment.authorCarTag.make} {comment.authorCarTag.model}
                            </Link>
                          )}
                          <span className="text-xs text-text-muted">{formatDistanceToNow(comment.createdAt, { addSuffix: true })}</span>
                        </div>
                        <p className="text-sm text-text-secondary mt-0.5">{comment.content}</p>
                        <div className="flex items-center gap-3 mt-1">
                          <CarCommentLikeButton carId={car.id} commentId={comment.id} initialCount={comment.likes} />
                          <button onClick={() => { setReplyingTo({ id: comment.id, name: comment.authorName }); setCommentText(""); }} className="text-xs text-text-muted hover:text-text-secondary transition-colors">Reply</button>
                        </div>
                      </div>
                    </div>
                    {replies.length > 0 && (
                      <div className="ml-8 pl-4 border-l-2 border-border space-y-3">
                        {replies.map((reply) => (
                          <div key={reply.id} className="flex gap-3">
                            <Link href={`/user/${reply.authorId}`}>
                              <img src={reply.authorPhoto} alt={reply.authorName} className="w-7 h-7 rounded-full object-cover shrink-0" />
                            </Link>
                            <div className="flex-1">
                              <div className="flex items-center gap-2">
                                <Link href={`/user/${reply.authorId}`} className="text-sm font-medium text-text-primary hover:underline">{reply.authorName}</Link>
                                {reply.authorCarTag && (
                                  <Link
                                    href={reply.authorCarTag.carId ? `/garage/${reply.authorCarTag.carId}` : `/garage?car=${encodeURIComponent(`${reply.authorCarTag.year} ${reply.authorCarTag.make} ${reply.authorCarTag.model}`)}`}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-primary/10 text-primary rounded-full text-[10px] font-medium hover:bg-primary/20"
                                  >
                                    <Tag className="w-2.5 h-2.5" />
                                    {reply.authorCarTag.year} {reply.authorCarTag.make} {reply.authorCarTag.model}
                                  </Link>
                                )}
                                <span className="text-xs text-text-muted">{formatDistanceToNow(reply.createdAt, { addSuffix: true })}</span>
                              </div>
                              <p className="text-sm text-text-secondary mt-0.5">{reply.content}</p>
                              <div className="flex items-center gap-3 mt-1">
                                <CarCommentLikeButton carId={car.id} commentId={reply.id} initialCount={reply.likes} />
                                <button onClick={() => { setReplyingTo({ id: reply.id, name: reply.authorName }); setCommentText(""); }} className="text-xs text-text-muted hover:text-text-secondary transition-colors">Reply</button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {rootComments.length === 0 && (
                <p className="text-sm text-text-muted text-center py-4">No comments yet. Be the first!</p>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          {owner && (
            <div className="bg-surface border border-border rounded-2xl p-5">
              <h3 className="text-sm font-semibold text-text-muted uppercase tracking-wider mb-3">Owner</h3>
              <Link href={`/user/${owner.uid}`} className="flex items-center gap-3 mb-3 hover:opacity-80 transition-opacity">
                <img src={owner.photoURL} alt={owner.displayName} className="w-12 h-12 rounded-full object-cover ring-2 ring-border" />
                <div>
                  <div className="font-semibold text-sm text-text-primary">{owner.displayName}</div>
                  {owner.location && (
                    <div className="flex items-center gap-1 text-xs text-text-muted">
                      <MapPin className="w-3 h-3" />{owner.location}
                    </div>
                  )}
                </div>
              </Link>
              {owner.bio && <p className="text-xs text-text-secondary mb-3">{owner.bio}</p>}
              <div className="flex gap-4 mb-3 text-center">
                <div><div className="text-sm font-bold text-text-primary">{owner.carsCount}</div><div className="text-[10px] text-text-muted">Cars</div></div>
                <div><div className="text-sm font-bold text-text-primary">{owner.followersCount.toLocaleString()}</div><div className="text-[10px] text-text-muted">Followers</div></div>
              </div>
              <div className="flex gap-2">
                <Link href={`/user/${owner.uid}`} className="flex-1 py-2 text-center bg-surface-hover border border-border rounded-xl text-xs font-medium text-text-secondary hover:bg-border transition-colors">
                  View Profile
                </Link>
                <button
                  onClick={ownerProfile.toggleFollow}
                  disabled={ownerProfile.followBusy}
                  className={`flex items-center justify-center gap-1 flex-1 py-2 rounded-xl text-xs font-medium transition-colors ${
                    ownerProfile.isFollowing
                      ? "bg-surface-hover border border-border text-text-secondary hover:bg-danger/10 hover:text-danger"
                      : "bg-primary text-white hover:bg-primary-hover"
                  } disabled:opacity-60`}
                >
                  <UserPlus className="w-3 h-3" /> {ownerProfile.isFollowing ? "Following" : "Follow"}
                </button>
              </div>
            </div>
          )}

          {ownerCars.length > 0 && (
            <div className="bg-surface border border-border rounded-2xl p-5">
              <h3 className="text-sm font-semibold text-text-muted uppercase tracking-wider mb-3">More from {car.ownerName}</h3>
              <div className="space-y-3">
                {ownerCars.map((otherCar) => (
                  <Link key={otherCar.id} href={`/garage/${otherCar.id}`} className="flex items-center gap-3 p-2 rounded-xl hover:bg-surface-hover transition-colors">
                    <img src={otherCar.images?.[0] ?? "https://images.unsplash.com/photo-1494976388531-d1058494cdd8?w=400&q=80"} alt={`${otherCar.year} ${otherCar.make} ${otherCar.model}`} className="w-16 h-12 rounded-lg object-cover" />
                    <div>
                      <div className="text-sm font-medium text-text-primary">{otherCar.year} {otherCar.make} {otherCar.model}</div>
                      {otherCar.specs?.horsepower && <div className="text-xs text-text-muted">{otherCar.specs.horsepower} HP</div>}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="bg-surface border border-border rounded-2xl p-5">
            <h3 className="text-sm font-semibold text-text-muted uppercase tracking-wider mb-2">Added to Garage</h3>
            <p className="text-sm text-text-primary">{format(car.createdAt, "MMMM d, yyyy")}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
