"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { getUser, subscribeFollowers, subscribeFollowing } from "@/lib/firestore";
import { useCars } from "@/hooks/useCars";
import { usePosts } from "@/hooks/usePosts";
import { mockUsers } from "@/lib/mock-data";
import { readDemoProfile } from "@/lib/demo-state";
import { PostCard } from "@/components/feed/PostCard";
import { CarCard } from "@/components/garage/CarCard";
import { EditProfileModal } from "@/components/profile/EditProfileModal";
import type { User as UserType, FollowRelation } from "@/types";
import {
  MapPin,
  Calendar,
  Car,
  FileText,
  Heart,
  Settings,
  Camera,
  Edit3,
  Loader2,
  X,
} from "lucide-react";
import { format } from "date-fns";

type ProfileTab = "cars" | "posts" | "likes";

export default function ProfilePage() {
  const { user, isDemoMode, loading: authLoading, isFirebaseConfigured } = useAuth();
  const { cars: allCars, loading: carsLoading } = useCars();
  const { posts: allPosts, loading: postsLoading, likedPostIds, bookmarkedPostIds } = usePosts();
  const [activeTab, setActiveTab] = useState<ProfileTab>("cars");
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [profile, setProfile] = useState<UserType | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [followers, setFollowers] = useState<FollowRelation[]>([]);
  const [following, setFollowing] = useState<FollowRelation[]>([]);
  const [followListMode, setFollowListMode] = useState<"followers" | "following" | null>(null);
  const useFirebase = isConfigured && isFirebaseConfigured && !isDemoMode && !!user;

  useEffect(() => {
    if (authLoading && isFirebaseConfigured && !isDemoMode) {
      return;
    }
    if (!useFirebase || !user) {
      queueMicrotask(() => {
        setProfile(readDemoProfile(mockUsers[0]!));
        setLoadingProfile(false);
      });
      return;
    }

    queueMicrotask(() => setLoadingProfile(true));
    getUser(user.uid).then((data) => {
      if (data) {
        setProfile(data);
      } else {
        setProfile({
          uid: user.uid,
          displayName: user.displayName || "User",
          email: user.email || "",
          photoURL: user.photoURL || "",
          bio: "",
          location: "",
          joinedAt: new Date(),
          carsCount: 0,
          followersCount: 0,
          followingCount: 0,
        });
      }
      setLoadingProfile(false);
    }).catch(() => setLoadingProfile(false));
  }, [authLoading, isFirebaseConfigured, isDemoMode, useFirebase, user]);

  const currentUid = user?.uid || profile?.uid || "";
  useEffect(() => {
    if (!useFirebase || !currentUid) {
      queueMicrotask(() => {
        setFollowers([]);
        setFollowing([]);
      });
      return;
    }
    const unsubFollowers = subscribeFollowers(currentUid, setFollowers);
    const unsubFollowing = subscribeFollowing(currentUid, setFollowing);
    return () => {
      unsubFollowers();
      unsubFollowing();
    };
  }, [useFirebase, currentUid]);

  const userCars = allCars.filter((car) => car.ownerId === currentUid);
  const userPosts = allPosts.filter((post) => post.authorId === currentUid);
  const likedPosts = allPosts.filter((p) => likedPostIds.has(p.id));
  const contentLoading = carsLoading || postsLoading;
  const carsCountDisplay = contentLoading ? null : userCars.length;
  const followersCount = useFirebase ? followers.length : (profile?.followersCount || 0);
  const followingCount = useFirebase ? following.length : (profile?.followingCount || 0);

  if (loadingProfile || !profile) {
    return <div className="flex justify-center py-20"><Loader2 className="w-5 h-5 text-text-muted animate-spin" /></div>;
  }

  const displayName = profile.displayName;
  const displayPhoto = profile.photoURL;
  const displayBanner = profile.bannerURL || "";

  return (
    <div>
      <div className="bg-surface rounded-2xl shadow-subtle overflow-hidden mb-8">
        <div className="relative h-36 sm:h-52 bg-gradient-to-br from-primary/80 via-secondary/60 to-accent/80 overflow-hidden">
          {displayBanner && (
            <img
              src={displayBanner}
              alt="Profile banner"
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
          <button
            onClick={() => setShowEditProfile(true)}
            className="absolute top-4 right-4 p-2 bg-black/20 hover:bg-black/40 rounded-full glass text-white transition-colors"
            title="Edit profile photos"
          >
            <Camera className="w-4 h-4" />
          </button>
        </div>

        <div className="relative px-5 sm:px-8 pb-8">
          <div className="absolute -top-12 sm:-top-16 left-5 sm:left-8">
            <div className="relative">
              <img
                src={displayPhoto || "https://api.dicebear.com/9.x/avataaars/svg?seed=User"}
                alt={displayName}
                className="w-24 h-24 sm:w-32 sm:h-32 rounded-full border-4 border-surface bg-surface-hover object-cover shadow-elevated"
              />
              <button
                onClick={() => setShowEditProfile(true)}
                className="absolute bottom-1 right-1 p-1.5 bg-primary rounded-full text-white hover:bg-primary-hover transition-colors shadow-subtle"
                title="Change photo"
              >
                <Camera className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="flex justify-end pt-3 mb-8 sm:mb-4 gap-2">
            <button onClick={() => setShowEditProfile(true)} className="flex items-center gap-1.5 px-4 py-2 bg-primary text-white text-[13px] font-medium rounded-full hover:bg-primary-hover transition-all hover:scale-[1.02] active:scale-[0.98]">
              <Edit3 className="w-3.5 h-3.5" />
              Edit Profile
            </button>
            <a href="/settings" className="p-2.5 bg-surface-hover rounded-full hover:bg-border transition-colors">
              <Settings className="w-4 h-4 text-text-secondary" />
            </a>
          </div>

          <div className="mt-2 sm:mt-6">
            <h1 className="text-[22px] sm:text-[28px] font-bold tracking-tight text-text-primary">
              {displayName}
            </h1>
            {profile.bio && (
              <p className="text-[14px] text-text-secondary mt-2 max-w-lg leading-relaxed">
                {profile.bio}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-4 mt-3 text-[13px] text-text-muted">
              {profile.location && (
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  {profile.location}
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                Joined {format(profile.joinedAt instanceof Date ? profile.joinedAt : typeof profile.joinedAt === "object" && profile.joinedAt && "toDate" in profile.joinedAt ? (profile.joinedAt as { toDate: () => Date }).toDate() : new Date(profile.joinedAt), "MMMM yyyy")}
              </div>
            </div>

            <div className="flex items-center gap-8 mt-5">
              <div className="text-center">
                <div className="text-[17px] font-bold text-text-primary">
                  {contentLoading ? "..." : carsCountDisplay}
                </div>
                <div className="text-[11px] text-text-muted">Cars</div>
              </div>
              <button onClick={() => setFollowListMode("followers")} className="text-center hover:opacity-70 transition-opacity">
                <div className="text-[17px] font-bold text-text-primary">
                  {followersCount.toLocaleString()}
                </div>
                <div className="text-[11px] text-text-muted">Followers</div>
              </button>
              <button onClick={() => setFollowListMode("following")} className="text-center hover:opacity-70 transition-opacity">
                <div className="text-[17px] font-bold text-text-primary">
                  {followingCount.toLocaleString()}
                </div>
                <div className="text-[11px] text-text-muted">Following</div>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 mb-8 bg-surface rounded-xl p-1 shadow-subtle">
        <button
          onClick={() => setActiveTab("cars")}
          className={`flex items-center gap-1.5 flex-1 justify-center py-2.5 px-3 rounded-lg text-[13px] font-medium transition-all duration-300 ${
            activeTab === "cars"
              ? "bg-text-primary text-surface shadow-sm"
              : "text-text-muted hover:text-text-secondary"
          }`}
        >
          <Car className="w-4 h-4" />
          Cars ({contentLoading ? "..." : carsCountDisplay})
        </button>
        <button
          onClick={() => setActiveTab("posts")}
          className={`flex items-center gap-1.5 flex-1 justify-center py-2.5 px-3 rounded-lg text-[13px] font-medium transition-all duration-300 ${
            activeTab === "posts"
              ? "bg-text-primary text-surface shadow-sm"
              : "text-text-muted hover:text-text-secondary"
          }`}
        >
          <FileText className="w-4 h-4" />
          Posts ({contentLoading ? "..." : userPosts.length})
        </button>
        <button
          onClick={() => setActiveTab("likes")}
          className={`flex items-center gap-1.5 flex-1 justify-center py-2.5 px-3 rounded-lg text-[13px] font-medium transition-all duration-300 ${
            activeTab === "likes"
              ? "bg-text-primary text-surface shadow-sm"
              : "text-text-muted hover:text-text-secondary"
          }`}
        >
          <Heart className="w-4 h-4" />
          Liked ({contentLoading ? "..." : likedPosts.length})
        </button>
      </div>

      {activeTab === "cars" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {contentLoading ? (
            <div className="col-span-full flex justify-center py-16">
              <Loader2 className="w-5 h-5 text-text-muted animate-spin" />
            </div>
          ) : (
            userCars.map((car) => (
              <CarCard key={car.id} car={car} />
            ))
          )}
          {!contentLoading && userCars.length === 0 && (
            <div className="col-span-full text-center py-16">
              <Car className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-20" />
              <p className="text-[13px] text-text-muted">No cars added yet</p>
            </div>
          )}
        </div>
      )}

      {activeTab === "posts" && (
        <div className="max-w-2xl space-y-4">
          {contentLoading ? (
            <div className="text-center py-16">
              <Loader2 className="w-5 h-5 text-text-muted animate-spin mx-auto" />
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
            <div className="text-center py-16">
              <FileText className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-20" />
              <p className="text-[13px] text-text-muted">No posts yet</p>
            </div>
          )}
        </div>
      )}

      {activeTab === "likes" && (
        <div className="max-w-2xl space-y-4">
          {contentLoading ? (
            <div className="text-center py-16">
              <Loader2 className="w-5 h-5 text-text-muted animate-spin mx-auto" />
            </div>
          ) : (
            likedPosts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                initialLiked={likedPostIds.has(post.id)}
                initialSaved={bookmarkedPostIds.has(post.id)}
                skipStatusFetch
              />
            ))
          )}
          {!contentLoading && likedPosts.length === 0 && (
            <div className="text-center py-16">
              <Heart className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-20" />
              <p className="text-[13px] text-text-muted">No liked posts yet</p>
            </div>
          )}
        </div>
      )}

      <EditProfileModal
        isOpen={showEditProfile}
        onClose={() => setShowEditProfile(false)}
        currentData={{
          displayName: profile.displayName,
          bio: profile.bio || "",
          location: profile.location || "",
          photoURL: profile.photoURL,
          bannerURL: profile.bannerURL || "",
        }}
        onSave={(data) => {
          setProfile((prev) => prev ? { ...prev, ...data } : prev);
        }}
      />

      {followListMode && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setFollowListMode(null)}>
          <div className="bg-surface border border-border rounded-2xl w-full max-w-md max-h-[70vh] flex flex-col shadow-float animate-slide-up" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-border shrink-0">
              <h2 className="text-[17px] font-semibold text-text-primary">{followListMode === "followers" ? "Followers" : "Following"}</h2>
              <button onClick={() => setFollowListMode(null)} className="p-1.5 rounded-full hover:bg-surface-hover transition-colors">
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
                <div className="text-center py-12 text-[13px] text-text-muted">No users found.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
