"use client";

import { Avatar } from "@/components/layout/Avatar";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Car } from "@/types";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { readDemoIds, writeDemoId } from "@/lib/demo-state";
import { toggleLike, checkLiked, createNotification } from "@/lib/firestore";
import {
  Heart,
  Gauge,
  Settings2,
  ChevronRight,
} from "lucide-react";

interface CarCardProps {
  car: Car;
}

export function CarCard({ car }: CarCardProps) {
  const router = useRouter();
  const { user, isDemoMode } = useAuth();
  const userId = user?.uid;
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const [liked, setLiked] = useState(() => isDemoMode ? readDemoIds("likedCars").has(car.id) : false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [displayLikeCount, setDisplayLikeCount] = useState(
    car.likes + (isDemoMode && readDemoIds("likedCars").has(car.id) ? 1 : 0)
  );

  useEffect(() => {
    if (!useFirebase || !userId) {
      setLiked(false);
      return;
    }

    let isActive = true;
    checkLiked("cars", car.id, userId)
      .then((result) => {
        if (!isActive) return;
        setLiked(result);
      })
      .catch(() => {});

    return () => {
      isActive = false;
    };
  }, [useFirebase, userId, car.id]);

  useEffect(() => {
    setDisplayLikeCount(car.likes + (isDemoMode && readDemoIds("likedCars").has(car.id) ? 1 : 0));
  }, [car.id, car.likes, isDemoMode]);

  const handleLike = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (likeBusy) return;
    setLikeBusy(true);
    try {
      if (useFirebase && user) {
        const nowLiked = await toggleLike("cars", car.id, user.uid, {
          userName: user.displayName || "User",
          userPhoto: user.photoURL || "",
        });
        const delta = nowLiked === liked ? 0 : nowLiked ? 1 : -1;
        setLiked(nowLiked);
        if (delta !== 0) {
          setDisplayLikeCount((count) => Math.max(0, count + delta));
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
        if (!isDemoMode) return;
        setLiked((prev) => {
          const next = !prev;
          setDisplayLikeCount((count) => (next ? count + 1 : Math.max(0, count - 1)));
          writeDemoId("likedCars", car.id, next);
          return next;
        });
      }
    } finally {
      setLikeBusy(false);
    }
  };

  const handleCardClick = () => {
    router.push(`/garage/${car.id}`);
  };

  return (
    <div onClick={handleCardClick} className="block cursor-pointer">
      <div className="bg-surface rounded-2xl shadow-subtle overflow-hidden card-hover animate-fade-in group">
        <div className="relative overflow-hidden">
          <img
            src={car.images?.[0] ?? "https://images.unsplash.com/photo-1494976388531-d1058494cdd8?w=800&q=80"}
            alt={`${car.year} ${car.make} ${car.model}`}
            className="w-full aspect-[16/10] object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
          <div className="absolute bottom-3 left-4 right-4">
            <h3 className="text-white font-semibold text-[17px] tracking-tight drop-shadow-lg">
              {car.year} {car.make} {car.model}
            </h3>
            <p className="text-white/70 text-[12px] mt-0.5">{car.color}</p>
          </div>
          <button
            onClick={handleLike}
            disabled={likeBusy}
            className={`absolute top-3 right-3 p-2.5 rounded-full glass transition-all duration-300 ${
              liked
                ? "bg-danger/80 text-white scale-110"
                : "bg-black/20 text-white/80 hover:bg-black/40 hover:text-white"
            }`}
          >
            <Heart className={`w-4 h-4 ${liked ? "fill-white" : ""}`} />
          </button>
        </div>

        <div className="p-4">
          <div className="flex items-center gap-2.5 mb-3">
            <Link href={`/user/${car.ownerId}`} onClick={(e) => e.stopPropagation()} className="flex items-center gap-2 hover:opacity-80 transition-opacity">
              <Avatar src={car.ownerPhoto} name={car.ownerName}
                className="w-6 h-6 rounded-full object-cover"
              />
              <span className="text-[12px] font-medium text-text-secondary">
                {car.ownerName}
              </span>
            </Link>
            <div className="ml-auto flex items-center gap-1 text-[12px] text-text-muted">
              <Heart className="w-3 h-3" />
              {displayLikeCount}
            </div>
          </div>

          {car.description && (
            <p className="text-[13px] text-text-secondary leading-relaxed line-clamp-2 mb-3">
              {car.description}
            </p>
          )}

          {car.specs && (
            <div className="flex items-center gap-4 mb-3">
              {car.specs.horsepower && (
                <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                  <Gauge className="w-3.5 h-3.5 text-primary" />
                  {car.specs.horsepower} HP
                </div>
              )}
              {car.specs.transmission && (
                <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                  <Settings2 className="w-3.5 h-3.5 text-secondary" />
                  {car.specs.transmission.split(" ")[0]}{" "}
                  {car.specs.transmission.split(" ")[1]}
                </div>
              )}
            </div>
          )}

          <div className="pt-3 border-t border-border">
            <div className="flex items-center justify-center gap-1 text-[12px] font-medium text-primary hover:text-primary-hover transition-colors">
              View Details <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
