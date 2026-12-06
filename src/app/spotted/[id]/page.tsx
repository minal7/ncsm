"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import Link from "next/link";
import { SpottedMap } from "@/components/spotted/SpottedMap";
import { getSpot } from "@/lib/firestore";
import { mockSpots } from "@/lib/mock-data";
import type { Spot } from "@/types";
import {
  ArrowLeft,
  Calendar,
  Car as CarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Palette,
  Share2,
  Sparkles,
  Loader2,
  StickyNote,
  User as UserIcon,
  X,
} from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";

async function copyLink(url: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // Fall through to the legacy clipboard API for non-secure contexts.
  }

  const textarea = document.createElement("textarea");
  textarea.value = url;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand("copy");
  } finally {
    document.body.removeChild(textarea);
  }
}

export default function SpotDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, loading: authLoading, isDemoMode, isFirebaseConfigured } = useAuth();
  const useMockData = isDemoMode || !isFirebaseConfigured;
  const spotId = typeof params.id === "string" ? params.id : Array.isArray(params.id) ? params.id[0] : "";

  const [spot, setSpot] = useState<Spot | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [shareToast, setShareToast] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    if (!spotId) return;
    if (useMockData) {
      const demoSpot = mockSpots.find((item) => item.id === spotId) || null;
      setSpot(demoSpot);
      setLoading(false);
      setNotFound(!demoSpot);
      return;
    }
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      setNotFound(true);
      return;
    }
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setNotFound(false);
      try {
        const result = await getSpot(spotId);
        if (cancelled) return;
        if (!result) setNotFound(true);
        else setSpot(result);
      } catch {
        if (!cancelled) setNotFound(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [authLoading, spotId, user, useMockData]);

  const handleShare = async () => {
    if (!(await copyLink(window.location.href))) return;
    setShareToast(true);
    window.setTimeout(() => setShareToast(false), 2000);
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="w-6 h-6 text-primary animate-spin" />
      </div>
    );
  }

  if (notFound || !spot) {
    return (
      <div className="text-center py-20">
        <MapPin className="w-16 h-16 text-text-muted mx-auto mb-4 opacity-30" />
        <h2 className="text-[20px] font-bold text-text-primary mb-2">Spot Not Found</h2>
        <p className="text-text-muted mb-4">This spot doesn&apos;t exist or has been removed.</p>
        <button
          onClick={() => router.push("/spotted")}
          className="px-4 py-2 bg-primary text-white rounded-full text-[13px] font-medium hover:bg-primary-hover transition-colors"
        >
          Back to Spotted
        </button>
      </div>
    );
  }

  const title = [spot.year, spot.make, spot.model].filter(Boolean).join(" ") || "Unknown vehicle";
  const ageMs = now - spot.createdAt.getTime();
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const onMap = ageMs < weekMs;
  const images = spot.images;
  const hasImages = images.length > 0;

  return (
    <div className="max-w-4xl mx-auto">
      <button
        onClick={() => router.back()}
        className="flex items-center gap-2 text-[13px] text-text-muted hover:text-text-primary mb-4 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      {/* Hero image */}
      <div className="relative rounded-2xl overflow-hidden mb-3">
        {hasImages ? (
          <button
            type="button"
            onClick={() => setLightboxIndex(0)}
            className="block w-full cursor-zoom-in"
            aria-label="View photo full screen"
          >
            <img
              src={images[0]}
              alt={title}
              className="w-full aspect-[16/9] object-cover bg-surface-hover"
            />
          </button>
        ) : (
          <div className="w-full aspect-[16/9] bg-surface-hover flex items-center justify-center">
            <CarIcon className="w-12 h-12 text-text-muted opacity-40" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent pointer-events-none" />
        <div className="absolute bottom-4 left-4 right-4 pointer-events-none">
          <h1 className="text-[28px] sm:text-3xl font-bold text-white drop-shadow-lg">{title}</h1>
          {spot.color && (
            <div className="flex items-center gap-2 mt-1">
              <Palette className="w-4 h-4 text-white/70" />
              <span className="text-white/80 text-[13px]">{spot.color}</span>
            </div>
          )}
        </div>
      </div>

      {/* Thumbnails */}
      {images.length > 1 && (
        <div className="flex gap-2 mb-6 flex-wrap">
          {images.map((src, i) => (
            <button
              key={src}
              type="button"
              onClick={() => setLightboxIndex(i)}
              className="w-20 h-16 rounded-lg overflow-hidden bg-surface-hover ring-1 ring-border hover:ring-primary transition-all cursor-zoom-in"
            >
              <img src={src} alt={`${title} photo ${i + 1}`} className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {lightboxIndex !== null && hasImages && (
        <Lightbox
          images={images}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onIndexChange={setLightboxIndex}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column */}
        <div className="lg:col-span-2 space-y-6">
          {/* Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleShare}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-medium bg-surface shadow-subtle text-text-secondary hover:bg-surface-hover transition-colors"
            >
              <Share2 className="w-4 h-4" />
              Share
            </button>
            <Link
              href="/spotted"
              className="flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-medium bg-surface shadow-subtle text-text-secondary hover:bg-surface-hover transition-colors"
            >
              <MapPin className="w-4 h-4" />
              All spots
            </Link>
          </div>

          {shareToast && (
            <div className="fixed bottom-24 left-1/2 -translate-x-1/2 px-4 py-2 bg-surface-elevated rounded-2xl text-[13px] text-text-primary shadow-lg z-50 animate-fade-in">
              Link copied to clipboard!
            </div>
          )}

          {/* Specs */}
          <div className="bg-surface rounded-2xl shadow-subtle p-5">
            <h2 className="text-[17px] font-semibold text-text-primary mb-4">Identification</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <SpecRow icon={<CarIcon className="w-5 h-5 text-primary" />} label="Make" value={spot.make || "Unknown"} />
              <SpecRow icon={<CarIcon className="w-5 h-5 text-accent" />} label="Model" value={spot.model || "Unknown"} />
              {spot.year && (
                <SpecRow icon={<Calendar className="w-5 h-5 text-secondary" />} label="Year" value={String(spot.year)} />
              )}
              {spot.color && (
                <SpecRow icon={<Palette className="w-5 h-5 text-success" />} label="Color" value={spot.color} />
              )}
              {spot.confidence != null && (
                <SpecRow
                  icon={<Sparkles className="w-5 h-5 text-warning" />}
                  label="AI confidence"
                  value={`${Math.round(spot.confidence * 100)}%`}
                />
              )}
            </div>
          </div>

          {spot.notes && (
            <div className="bg-surface rounded-2xl shadow-subtle p-5">
              <h2 className="text-[17px] font-semibold text-text-primary mb-3 flex items-center gap-2">
                <StickyNote className="w-4 h-4 text-primary" />
                Notes
              </h2>
              <p className="text-[13px] text-text-secondary leading-relaxed whitespace-pre-wrap">
                {spot.notes}
              </p>
            </div>
          )}

          {/* Map */}
          <div className="bg-surface rounded-2xl shadow-subtle p-5">
            <h2 className="text-[17px] font-semibold text-text-primary mb-3 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-primary" />
              Where it was spotted
            </h2>
            {spot.locationLabel && (
              <p className="text-[13px] text-text-secondary mb-3">{spot.locationLabel}</p>
            )}
            <SpottedMap spots={[spot]} />
            <p className="text-[11px] text-text-muted mt-2">
              {spot.coordinates.lat.toFixed(5)}, {spot.coordinates.lng.toFixed(5)}
            </p>
          </div>
        </div>

        {/* Right column */}
        <div className="space-y-6">
          <div className="bg-surface rounded-2xl shadow-subtle p-5">
            <h3 className="text-[13px] font-semibold text-text-muted uppercase tracking-wider mb-3">
              Spotted by
            </h3>
            <Link
              href={`/user/${spot.spotterId}`}
              className="flex items-center gap-3 hover:opacity-80 transition-opacity"
            >
              {spot.spotterPhoto ? (
                <img
                  src={spot.spotterPhoto}
                  alt={spot.spotterName}
                  className="w-12 h-12 rounded-full object-cover ring-2 ring-border"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center">
                  <UserIcon className="w-5 h-5 text-white" />
                </div>
              )}
              <div>
                <div className="font-semibold text-[13px] text-text-primary">
                  {spot.spotterName}
                </div>
                <div className="flex items-center gap-1 text-[11px] text-text-muted">
                  <Clock className="w-3 h-3" />
                  {formatDistanceToNow(spot.createdAt, { addSuffix: true })}
                </div>
              </div>
            </Link>
          </div>

          <div className="bg-surface rounded-2xl shadow-subtle p-5">
            <h3 className="text-[13px] font-semibold text-text-muted uppercase tracking-wider mb-2">
              Spotted on
            </h3>
            <p className="text-[13px] text-text-primary">
              {format(spot.createdAt, "MMMM d, yyyy 'at' p")}
            </p>
            <p className="text-[11px] text-text-muted mt-2">
              {onMap
                ? "Visible on the map for 7 days from when it was posted."
                : "No longer shown on the public map (older than 7 days)."}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function SpecRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-3 p-3 bg-surface-hover rounded-xl">
      <div className="mt-0.5 shrink-0">{icon}</div>
      <div>
        <div className="text-[11px] text-text-muted">{label}</div>
        <div className="text-[13px] font-medium text-text-primary">{value}</div>
      </div>
    </div>
  );
}

function Lightbox({
  images,
  index,
  onClose,
  onIndexChange,
}: {
  images: string[];
  index: number;
  onClose: () => void;
  onIndexChange: (next: number) => void;
}) {
  const hasMultiple = images.length > 1;

  const goPrev = useCallback(() => {
    onIndexChange((index - 1 + images.length) % images.length);
  }, [index, images.length, onIndexChange]);

  const goNext = useCallback(() => {
    onIndexChange((index + 1) % images.length);
  }, [index, images.length, onIndexChange]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && hasMultiple) goPrev();
      else if (e.key === "ArrowRight" && hasMultiple) goNext();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose, goPrev, goNext, hasMultiple]);

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/90 flex items-center justify-center animate-fade-in"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20 transition-colors"
        aria-label="Close"
      >
        <X className="w-5 h-5" />
      </button>

      {hasMultiple && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            className="absolute left-3 sm:left-6 w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20 transition-colors"
            aria-label="Previous photo"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            className="absolute right-3 sm:right-6 w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20 transition-colors"
            aria-label="Next photo"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </>
      )}

      <img
        src={images[index]}
        alt={`Photo ${index + 1}`}
        onClick={(e) => e.stopPropagation()}
        className="max-w-[92vw] max-h-[88vh] object-contain rounded-lg"
      />

      {hasMultiple && (
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-white/10 text-white text-[12px]">
          {index + 1} / {images.length}
        </div>
      )}
    </div>
  );
}
