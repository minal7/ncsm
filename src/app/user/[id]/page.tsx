"use client";

import { Avatar } from "@/components/layout/Avatar";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import Link from "next/link";
import { useUserProfile } from "@/hooks/useUser";
import { useCars } from "@/hooks/useCars";
import { usePosts } from "@/hooks/usePosts";
import { useConversations } from "@/hooks/useMessages";
import { PostCard } from "@/components/feed/PostCard";
import { CarCard } from "@/components/garage/CarCard";
import {
  ArrowLeft,
  MapPin,
  Calendar,
  Car,
  FileText,
  UserPlus,
  UserCheck,
  MessageCircle,
  Loader2,
  X,
  Lock,
} from "lucide-react";
import { format } from "date-fns";

type ProfileTab = "cars" | "posts";

export default function UserProfilePage() {
  const params = useParams();
  const router = useRouter();
  const { user: currentUser } = useAuth();
  const uid = params.id as string;
  const isSelf = currentUser?.uid === uid;
  const {
    profile: user,
    isFollowing,
    followBusy,
    followers,
    following,
    followersCount,
    followingCount,
    loading,
    toggleFollow,
  } = useUserProfile(uid);
  const { cars: allCars, loading: carsLoading } = useCars();
  const { posts: allPosts, loading: postsLoading, likedPostIds, bookmarkedPostIds } = usePosts();
  const { startConversation } = useConversations();
  const [activeTab, setActiveTab] = useState<ProfileTab>("cars");
  const [followListMode, setFollowListMode] = useState<"followers" | "following" | null>(null);
  const [messageError, setMessageError] = useState("");
  const [startingConversation, setStartingConversation] = useState(false);

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="w-6 h-6 text-primary animate-spin" /></div>;
  }

  if (!user) {
    return (
      <div className="text-center py-20">
        <h2 className="text-[20px] font-bold text-text-primary mb-2">User Not Found</h2>
        <p className="text-text-muted mb-4">This user doesn&apos;t exist.</p>
        <button onClick={() => router.back()} className="px-4 py-2 bg-primary text-white rounded-full text-[13px] font-medium hover:bg-primary-hover transition-colors">Go Back</button>
      </div>
    );
  }

  const isProfilePrivate = !isSelf && user.privacySettings?.profilePublic === false;
  const canMessage = user.privacySettings?.allowDMs !== false;
  const userCars = isProfilePrivate ? [] : allCars.filter((car) => car.ownerId === user.uid);
  const userPosts = isProfilePrivate ? [] : allPosts.filter((post) => post.authorId === user.uid);
  const followerCount = followersCount;
  const contentLoading = carsLoading || postsLoading;
  const carsCount = isProfilePrivate ? null : contentLoading ? null : userCars.length;

  return (
    <div>
      <button onClick={() => router.back()} className="flex items-center gap-2 text-[13px] text-text-muted hover:text-text-primary mb-4 transition-colors">
        <ArrowLeft className="w-4 h-4" /> Back
      </button>

      {/* Profile Header */}
      <div className="bg-surface rounded-2xl shadow-subtle overflow-hidden mb-6">
        <div className="relative h-32 sm:h-48 bg-gradient-to-r from-primary via-secondary to-accent overflow-hidden">
          {!isProfilePrivate && user.bannerURL && (
            <img
              src={user.bannerURL}
              alt={`${user.displayName} banner`}
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 opacity-20 bg-[url('data:image/svg+xml,%3Csvg%20width%3D%2260%22%20height%3D%2260%22%20viewBox%3D%220%200%2060%2060%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cg%20fill%3D%22none%22%20fill-rule%3D%22evenodd%22%3E%3Cg%20fill%3D%22%23ffffff%22%20fill-opacity%3D%220.4%22%3E%3Cpath%20d%3D%22M36%2034v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6%2034v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6%204V0H4v4H0v2h4v4h2V6h4V4H6z%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E')]" />
        </div>
        <div className="relative px-4 sm:px-6 pb-6">
          <div className="absolute -top-12 sm:-top-16 left-4 sm:left-6">
            <Avatar src={user.photoURL} name={user.displayName} className="w-24 h-24 sm:w-32 sm:h-32 rounded-full border-4 border-surface bg-surface-hover object-cover" />
          </div>
          <div className="flex justify-end pt-3 mb-8 sm:mb-4 gap-2">
            {!isSelf && (
              <>
                {canMessage && <button
                  disabled={startingConversation}
                  onClick={async () => {
                    if (!currentUser) {
                      router.push("/signin");
                      return;
                    }
                    setStartingConversation(true);
                    setMessageError("");
                    try {
                      const convId = await startConversation(user.uid, user.displayName, user.photoURL);
                      if (!convId) throw new Error("Could not start a conversation.");
                      router.push(`/messages/${convId}`);
                    } catch (error) {
                      setMessageError(error instanceof Error ? error.message : "Could not start a conversation.");
                    } finally {
                      setStartingConversation(false);
                    }
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 bg-surface-hover border border-border rounded-full text-[13px] font-medium text-text-secondary hover:bg-border transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> Message
                </button>}
                <button
                  onClick={toggleFollow}
                  disabled={followBusy}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-medium transition-all disabled:opacity-60 ${
                    isFollowing
                      ? "bg-surface-hover border border-border text-text-secondary hover:bg-danger/10 hover:text-danger hover:border-danger/20"
                      : "bg-primary text-white hover:bg-primary-hover"
                  }`}
                >
                  {isFollowing ? (<><UserCheck className="w-3.5 h-3.5" /> Following</>) : (<><UserPlus className="w-3.5 h-3.5" /> Follow</>)}
                </button>
              </>
            )}
          </div>
          <div className="mt-2 sm:mt-6">
            <h1 className="text-[20px] sm:text-[28px] font-bold text-text-primary">{user.displayName}</h1>
            {messageError && <p role="alert" className="mt-2 text-[13px] text-danger">{messageError}</p>}
            {!isProfilePrivate && user.email && user.privacySettings?.showEmail === true && (
              <p className="text-[13px] text-text-muted mt-0.5">{user.email}</p>
            )}
            {!isProfilePrivate && user.bio && <p className="text-[13px] text-text-secondary mt-2 max-w-lg">{user.bio}</p>}
            <div className="flex flex-wrap items-center gap-4 mt-3 text-[13px] text-text-muted">
              {!isProfilePrivate && user.location && (<div className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{user.location}</div>)}
              <div className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />Joined {format(user.joinedAt instanceof Date ? user.joinedAt : typeof user.joinedAt === "object" && user.joinedAt && "toDate" in user.joinedAt ? (user.joinedAt as { toDate: () => Date }).toDate() : new Date(user.joinedAt), "MMMM yyyy")}</div>
            </div>
            <div className="flex items-center gap-6 mt-4">
              <div className="text-center"><div className="text-[17px] font-bold text-text-primary">{isProfilePrivate ? "—" : contentLoading ? "..." : carsCount}</div><div className="text-[11px] text-text-muted">Cars</div></div>
              <button onClick={() => setFollowListMode("followers")} className="text-center hover:opacity-80 transition-opacity">
                <div className="text-[17px] font-bold text-text-primary">{followerCount.toLocaleString()}</div>
                <div className="text-[11px] text-text-muted">Followers</div>
              </button>
              <button onClick={() => setFollowListMode("following")} className="text-center hover:opacity-80 transition-opacity">
                <div className="text-[17px] font-bold text-text-primary">{followingCount.toLocaleString()}</div>
                <div className="text-[11px] text-text-muted">Following</div>
              </button>
            </div>
          </div>
        </div>
      </div>

      {isProfilePrivate ? (
        <div className="bg-surface rounded-2xl shadow-subtle p-6 mb-6 text-center">
          <Lock className="w-8 h-8 text-text-muted mx-auto mb-2" />
          <h2 className="text-[15px] font-semibold text-text-primary">This profile is private</h2>
          <p className="text-[12px] text-text-muted mt-1">Only this person&apos;s identity and public interactions are visible.</p>
        </div>
      ) : (<>
      {/* Tabs */}
      <div className="flex items-center gap-1 mb-6 bg-surface shadow-subtle rounded-xl p-1">
        <button onClick={() => setActiveTab("cars")} className={`flex items-center gap-1.5 flex-1 justify-center py-2.5 px-3 rounded-lg text-[13px] font-medium transition-all ${activeTab === "cars" ? "bg-primary text-white shadow-sm" : "text-text-muted hover:text-text-secondary"}`}>
          <Car className="w-4 h-4" /> Cars ({contentLoading ? "..." : userCars.length})
        </button>
        <button onClick={() => setActiveTab("posts")} className={`flex items-center gap-1.5 flex-1 justify-center py-2.5 px-3 rounded-lg text-[13px] font-medium transition-all ${activeTab === "posts" ? "bg-primary text-white shadow-sm" : "text-text-muted hover:text-text-secondary"}`}>
          <FileText className="w-4 h-4" /> Posts ({contentLoading ? "..." : userPosts.length})
        </button>
      </div>

      {activeTab === "cars" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {contentLoading ? (
            <div className="col-span-full flex justify-center py-12">
              <Loader2 className="w-5 h-5 text-primary animate-spin" />
            </div>
          ) : (
            userCars.map((car) => <CarCard key={car.id} car={car} />)
          )}
          {!contentLoading && userCars.length === 0 && (
            <div className="col-span-full text-center py-12"><Car className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" /><p className="text-text-muted">No cars yet</p></div>
          )}
        </div>
      )}

      {activeTab === "posts" && (
        <div className="max-w-2xl space-y-4">
          {contentLoading ? (
            <div className="text-center py-12">
              <Loader2 className="w-5 h-5 text-primary animate-spin mx-auto" />
            </div>
          ) : (
            userPosts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                initialLiked={likedPostIds.has(post.id)}
                initialSaved={bookmarkedPostIds.has(post.id)}
                skipStatusFetch
              />
            ))
          )}
          {!contentLoading && userPosts.length === 0 && (
            <div className="text-center py-12"><FileText className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" /><p className="text-text-muted">No posts yet</p></div>
          )}
        </div>
      )}
      </>)}

      {followListMode && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setFollowListMode(null)}>
          <div className="bg-surface rounded-2xl shadow-subtle w-full max-w-md max-h-[70vh] flex flex-col animate-slide-up" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b border-border shrink-0">
              <h2 className="text-[17px] font-bold text-text-primary">{followListMode === "followers" ? "Followers" : "Following"}</h2>
              <button onClick={() => setFollowListMode(null)} className="p-1 rounded-lg hover:bg-surface-hover transition-colors">
                <X className="w-5 h-5 text-text-muted" />
              </button>
            </div>
            <div className="overflow-y-auto">
              {(followListMode === "followers" ? followers : following).length > 0 ? (
                (followListMode === "followers" ? followers : following).map((row) => {
                  const targetId = followListMode === "followers" ? row.followerId : row.followedId;
                  const targetName = followListMode === "followers" ? row.followerName : row.followedName;
                  const targetPhoto = followListMode === "followers" ? row.followerPhoto : row.followedPhoto;
                  return (
                    <Link
                      key={row.id}
                      href={`/user/${targetId}`}
                      onClick={() => setFollowListMode(null)}
                      className="flex items-center gap-3 p-4 border-b border-border last:border-b-0 hover:bg-surface-hover transition-colors"
                    >
                      <img
                        src={targetPhoto || "https://api.dicebear.com/9.x/avataaars/svg?seed=User"}
                        alt={targetName}
                        className="w-10 h-10 rounded-full object-cover"
                      />
                      <div className="text-[13px] font-medium text-text-primary">{targetName}</div>
                    </Link>
                  );
                })
              ) : (
                <div className="text-center py-10 text-[13px] text-text-muted">No users found.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
