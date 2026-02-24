"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Car } from "@/types";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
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
  const [liked, setLiked] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [displayLikeCount, setDisplayLikeCount] = useState(car.likes);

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
    setDisplayLikeCount(car.likes);
  }, [car.id, car.likes]);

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

  const handleCardClick = () => {
    router.push(`/garage/${car.id}`);
  };

  return (
    <div onClick={handleCardClick} className="block cursor-pointer">
      <div className="bg-surface border border-border rounded-2xl overflow-hidden card-hover animate-fade-in group">
        <div className="relative overflow-hidden">
          <img
            src={car.images?.[0] ?? "https://images.unsplash.com/photo-1494976388531-d1058494cdd8?w=800&q=80"}
            alt={`${car.year} ${car.make} ${car.model}`}
            className="w-full aspect-[16/10] object-cover group-hover:scale-105 transition-transform duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
          <div className="absolute bottom-3 left-3 right-3">
            <h3 className="text-white font-bold text-lg drop-shadow-lg">
              {car.year} {car.make} {car.model}
            </h3>
            <p className="text-white/80 text-sm drop-shadow">{car.color}</p>
          </div>
          <button
            onClick={handleLike}
            disabled={likeBusy}
            className={`absolute top-3 right-3 p-2 rounded-full glass transition-all ${
              liked
                ? "bg-danger/80 text-white"
                : "bg-black/30 text-white hover:bg-black/50"
            }`}
          >
            <Heart className={`w-4 h-4 ${liked ? "fill-white" : ""}`} />
          </button>
        </div>

        <div className="flex items-center gap-2 p-4 pb-2">
          <Link href={`/user/${car.ownerId}`} onClick={(e) => e.stopPropagation()} className="flex items-center gap-2 hover:opacity-80 transition-opacity">
            <img
              src={car.ownerPhoto}
              alt={car.ownerName}
              className="w-7 h-7 rounded-full object-cover ring-1 ring-border"
            />
            <span className="text-sm font-medium text-text-secondary hover:text-text-primary transition-colors">
              {car.ownerName}
            </span>
          </Link>
          <div className="ml-auto flex items-center gap-1 text-sm text-text-muted">
            <Heart className="w-3.5 h-3.5" />
            {displayLikeCount}
          </div>
        </div>

        <div className="px-4 pb-3">
          <p className="text-sm text-text-secondary leading-relaxed line-clamp-2">
            {car.description}
          </p>
        </div>

        {car.specs && (
          <div className="grid grid-cols-2 gap-2 px-4 pb-3">
            {car.specs.horsepower && (
              <div className="flex items-center gap-1.5 text-xs text-text-muted">
                <Gauge className="w-3.5 h-3.5 text-accent" />
                {car.specs.horsepower} HP
              </div>
            )}
            {car.specs.transmission && (
              <div className="flex items-center gap-1.5 text-xs text-text-muted">
                <Settings2 className="w-3.5 h-3.5 text-primary" />
                {car.specs.transmission.split(" ")[0]}{" "}
                {car.specs.transmission.split(" ")[1]}
              </div>
            )}
          </div>
        )}

        <div className="border-t border-border">
          <div className="flex items-center justify-center gap-1 w-full py-2.5 text-xs font-medium text-primary hover:bg-primary/5 transition-colors">
            View Details <ChevronRight className="w-3.5 h-3.5" />
          </div>
        </div>
      </div>
    </div>
  );
}
