"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { getUser } from "@/lib/firestore";
import { useCars } from "@/hooks/useCars";
import { usePosts } from "@/hooks/usePosts";
import { mockUsers } from "@/lib/mock-data";
import { PostCard } from "@/components/feed/PostCard";
import { CarCard } from "@/components/garage/CarCard";
import { EditProfileModal } from "@/components/profile/EditProfileModal";
import type { User as UserType } from "@/types";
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
} from "lucide-react";
import { format } from "date-fns";

type ProfileTab = "cars" | "posts" | "likes";

export default function ProfilePage() {
  const { user, isDemoMode } = useAuth();
  const { cars: allCars } = useCars();
  const { posts: allPosts, likedPostIds } = usePosts();
  const [activeTab, setActiveTab] = useState<ProfileTab>("cars");
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [profile, setProfile] = useState<UserType | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const useFirebase = isConfigured && !isDemoMode && !!user;

  useEffect(() => {
    if (!useFirebase || !user) {
      setProfile(mockUsers[0]);
      setLoadingProfile(false);
      return;
    }

    setLoadingProfile(true);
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
  }, [useFirebase, user]);

  const currentUid = user?.uid || profile?.uid || "";
  const userCars = allCars.filter((car) => car.ownerId === currentUid);
  const userPosts = allPosts.filter((post) => post.authorId === currentUid);
  const likedPosts = allPosts.filter((p) => likedPostIds.has(p.id));

  if (loadingProfile || !profile) {
    return <div className="flex justify-center py-20"><Loader2 className="w-6 h-6 text-primary animate-spin" /></div>;
  }

  const displayName = profile.displayName;
  const displayEmail = profile.email;
  const displayPhoto = profile.photoURL;

  return (
    <div>
      <div className="bg-surface border border-border rounded-2xl overflow-hidden mb-6">
        <div className="relative h-32 sm:h-48 bg-gradient-to-r from-primary via-secondary to-accent">
          <div className="absolute inset-0 opacity-20 bg-[url('data:image/svg+xml,%3Csvg%20width%3D%2260%22%20height%3D%2260%22%20viewBox%3D%220%200%2060%2060%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cg%20fill%3D%22none%22%20fill-rule%3D%22evenodd%22%3E%3Cg%20fill%3D%22%23ffffff%22%20fill-opacity%3D%220.4%22%3E%3Cpath%20d%3D%22M36%2034v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6%2034v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6%204V0H4v4H0v2h4v4h2V6h4V4H6z%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E')]" />
          <button onClick={() => alert("Banner image upload coming soon!")} className="absolute top-3 right-3 p-2 bg-black/30 hover:bg-black/50 rounded-full glass text-white transition-colors" title="Change banner">
            <Camera className="w-4 h-4" />
          </button>
        </div>

        <div className="relative px-4 sm:px-6 pb-6">
          <div className="absolute -top-12 sm:-top-16 left-4 sm:left-6">
            <div className="relative">
              <img
                src={displayPhoto || "https://api.dicebear.com/9.x/avataaars/svg?seed=User"}
                alt={displayName}
                className="w-24 h-24 sm:w-32 sm:h-32 rounded-full border-4 border-surface bg-surface-hover object-cover"
              />
              <button onClick={() => alert("Profile photo upload coming soon!")} className="absolute bottom-1 right-1 p-1.5 bg-primary rounded-full text-white hover:bg-primary-hover transition-colors" title="Change photo">
                <Camera className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="flex justify-end pt-3 mb-8 sm:mb-4 gap-2">
            <button onClick={() => setShowEditProfile(true)} className="flex items-center gap-1.5 px-4 py-2 bg-primary text-white text-sm font-medium rounded-xl hover:bg-primary-hover transition-colors">
              <Edit3 className="w-3.5 h-3.5" />
              Edit Profile
            </button>
            <a href="/settings" className="p-2 bg-surface-hover border border-border rounded-xl hover:bg-border transition-colors">
              <Settings className="w-4 h-4 text-text-secondary" />
            </a>
          </div>

          <div className="mt-2 sm:mt-6">
            <h1 className="text-xl sm:text-2xl font-bold text-text-primary">
              {displayName}
            </h1>
            <p className="text-sm text-text-muted mt-0.5">{displayEmail}</p>
            {profile.bio && (
              <p className="text-sm text-text-secondary mt-2 max-w-lg">
                {profile.bio}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-4 mt-3 text-sm text-text-muted">
              {profile.location && (
                <div className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  {profile.location}
                </div>
              )}
              <div className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                Joined {format(profile.joinedAt, "MMMM yyyy")}
              </div>
            </div>

            <div className="flex items-center gap-6 mt-4">
              <div className="text-center">
                <div className="text-lg font-bold text-text-primary">
                  {userCars.length}
                </div>
                <div className="text-xs text-text-muted">Cars</div>
              </div>
              <div className="text-center">
                <div className="text-lg font-bold text-text-primary">
                  {profile.followersCount.toLocaleString()}
                </div>
                <div className="text-xs text-text-muted">Followers</div>
              </div>
              <div className="text-center">
                <div className="text-lg font-bold text-text-primary">
                  {profile.followingCount.toLocaleString()}
                </div>
                <div className="text-xs text-text-muted">Following</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 mb-6 bg-surface border border-border rounded-xl p-1">
        <button
          onClick={() => setActiveTab("cars")}
          className={`flex items-center gap-1.5 flex-1 justify-center py-2.5 px-3 rounded-lg text-sm font-medium transition-all ${
            activeTab === "cars"
              ? "bg-primary text-white shadow-sm"
              : "text-text-muted hover:text-text-secondary"
          }`}
        >
          <Car className="w-4 h-4" />
          Cars ({userCars.length})
        </button>
        <button
          onClick={() => setActiveTab("posts")}
          className={`flex items-center gap-1.5 flex-1 justify-center py-2.5 px-3 rounded-lg text-sm font-medium transition-all ${
            activeTab === "posts"
              ? "bg-primary text-white shadow-sm"
              : "text-text-muted hover:text-text-secondary"
          }`}
        >
          <FileText className="w-4 h-4" />
          Posts ({userPosts.length})
        </button>
        <button
          onClick={() => setActiveTab("likes")}
          className={`flex items-center gap-1.5 flex-1 justify-center py-2.5 px-3 rounded-lg text-sm font-medium transition-all ${
            activeTab === "likes"
              ? "bg-primary text-white shadow-sm"
              : "text-text-muted hover:text-text-secondary"
          }`}
        >
          <Heart className="w-4 h-4" />
          Liked ({likedPosts.length})
        </button>
      </div>

      {activeTab === "cars" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {userCars.map((car) => (
            <CarCard key={car.id} car={car} />
          ))}
          {userCars.length === 0 && (
            <div className="col-span-full text-center py-12">
              <Car className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
              <p className="text-text-muted">No cars added yet</p>
            </div>
          )}
        </div>
      )}

      {activeTab === "posts" && (
        <div className="max-w-2xl space-y-4">
          {userPosts.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
          {userPosts.length === 0 && (
            <div className="text-center py-12">
              <FileText className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
              <p className="text-text-muted">No posts yet</p>
            </div>
          )}
        </div>
      )}

      {activeTab === "likes" && (
        <div className="max-w-2xl space-y-4">
          {likedPosts.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
          {likedPosts.length === 0 && (
            <div className="text-center py-12">
              <Heart className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
              <p className="text-text-muted">No liked posts yet</p>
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
        }}
        onSave={(data) => {
          setProfile((prev) => prev ? { ...prev, ...data } : prev);
        }}
      />
    </div>
  );
}
