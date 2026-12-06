"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { useImageUpload } from "@/hooks/useImageUpload";
import { useSpots } from "@/hooks/useSpots";
import { createSpot } from "@/lib/firestore";
import { mockSpots } from "@/lib/mock-data";
import { DiscoveryPreview } from "@/components/home/DiscoveryPreview";
import { PageHeading } from "@/components/layout/PageHeading";
import { SpottedMap } from "@/components/spotted/SpottedMap";
import { VehiclePicker } from "@/components/spotted/VehiclePicker";
import type { Spot } from "@/types";
import {
  Camera,
  MapPin,
  Loader2,
  Sparkles,
  X,
  Send,
  Crosshair,
  Clock,
} from "lucide-react";

type Identification = {
  make: string;
  model: string;
  year?: number;
  color?: string;
  notes?: string;
  confidence?: number;
};

type LatLng = { lat: number; lng: number };

function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("Could not read file."));
        return;
      }
      const commaIdx = result.indexOf(",");
      const meta = result.slice(0, commaIdx);
      const data = result.slice(commaIdx + 1);
      const mimeMatch = meta.match(/data:([^;]+)/);
      const mimeType = mimeMatch ? mimeMatch[1] : file.type || "image/jpeg";
      resolve({ base64: data, mimeType });
    };
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

function formatRelativeTime(date: Date): string {
  const diff = Date.now() - date.getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function hasManualIdentification(value: Identification | null): boolean {
  return Boolean(
    value &&
    (value.make.trim() || value.model.trim() || value.year != null || value.color?.trim() || value.notes?.trim())
  );
}

export default function SpottedPage() {
  const { user, isDemoMode } = useAuth();
  const { upload, uploading } = useImageUpload();
  const { spots, loading } = useSpots();

  const MAX_IMAGES = 4;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [identifying, setIdentifying] = useState(false);
  const [identifyError, setIdentifyError] = useState<string>("");
  const [identification, setIdentification] = useState<Identification | null>(null);
  const [coords, setCoords] = useState<LatLng | null>(null);
  const [locationLabel, setLocationLabel] = useState<string>("");
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string>("");
  const [vehicleSelectionValid, setVehicleSelectionValid] = useState(false);
  const identificationRef = useRef<Identification | null>(null);
  identificationRef.current = identification;

  useEffect(() => {
    return () => {
      imagePreviews.forEach((url) => URL.revokeObjectURL(url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const recentSpots = useMemo(() => {
    return [...spots].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }, [spots]);
  const identifyFromFile = async (file: File) => {
    setIdentifyError("");
    setIdentifying(true);
    try {
      const { base64, mimeType } = await fileToBase64(file);
      const token = user ? await user.getIdToken() : undefined;
      const res = await fetch("/api/identify-car", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ imageBase64: base64, mimeType }),
      });
      const data = (await res.json()) as { result?: Identification; error?: string };
      if (!res.ok || !data.result) {
        throw new Error(data.error || "Could not identify the car.");
      }
      // Identification is only a suggestion. Never replace a make/model/year,
      // color, or notes that the user entered while the request was pending.
      if (!hasManualIdentification(identificationRef.current)) {
        setVehicleSelectionValid(false);
        setIdentification(data.result);
      }
    } catch {
      // Identification is optional; keep the failure actionable without
      // exposing provider/configuration details in the composer.
      setIdentifyError("Photo identification is unavailable. Select the vehicle below.");
    } finally {
      setIdentifying(false);
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    if (selected.length === 0) return;
    if (fileInputRef.current) fileInputRef.current.value = "";

    const wasEmpty = imageFiles.length === 0;
    const merged = [...imageFiles, ...selected].slice(0, MAX_IMAGES);
    const added = merged.slice(imageFiles.length);

    setImageFiles(merged);
    setImagePreviews((prev) => [...prev, ...added.map((f) => URL.createObjectURL(f))]);

    // Run identification on the first photo of an empty composer.
    if (wasEmpty && merged.length > 0) {
      await identifyFromFile(merged[0]);
    }
  };

  const removeImage = (index: number) => {
    setImagePreviews((prev) => {
      const url = prev[index];
      if (url) URL.revokeObjectURL(url);
      return prev.filter((_, i) => i !== index);
    });
    setImageFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleResetImage = () => {
    imagePreviews.forEach((url) => URL.revokeObjectURL(url));
    setImageFiles([]);
    setImagePreviews([]);
    setIdentification(null);
    setVehicleSelectionValid(false);
    setIdentifyError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleUseMyLocation = () => {
    if (!user) {
      setLocationError("Sign in to use your location and post a spot.");
      return;
    }
    if (!("geolocation" in navigator)) {
      setLocationError("Geolocation is not supported by your browser.");
      return;
    }
    setLocating(true);
    setLocationError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      (err) => {
        setLocationError(err.message || "Could not get your location.");
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 }
    );
  };

  const updateField = <K extends keyof Identification>(key: K, value: Identification[K]) => {
    setIdentification((prev) => {
      const next = prev ? { ...prev } : { make: "", model: "" };
      next[key] = value;
      return next;
    });
  };

  const updateVehicleMake = useCallback((value: string) => {
    setVehicleSelectionValid(false);
    setIdentification((prev) => ({ ...(prev || { make: "", model: "" }), make: value }));
  }, []);

  const updateVehicleModel = useCallback((value: string) => {
    setVehicleSelectionValid(false);
    setIdentification((prev) => ({ ...(prev || { make: "", model: "" }), model: value }));
  }, []);

  const updateVehicleYear = useCallback((value: number | undefined) => {
    setVehicleSelectionValid(false);
    setIdentification((prev) => ({ ...(prev || { make: "", model: "" }), year: value }));
  }, []);

  const canSubmit =
    !!user &&
    imageFiles.length > 0 &&
    !!identification &&
    identification.make.trim() &&
    identification.model.trim() &&
    vehicleSelectionValid &&
    !!coords &&
    !submitting &&
    !uploading;

  const handleSubmit = async () => {
    if (!user || !canSubmit || !identification || !coords) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      const imageUrls: string[] = [];
      for (const file of imageFiles) {
        imageUrls.push(await upload(file, `spots/${user.uid}`));
      }
      await createSpot({
        spotterId: user.uid,
        spotterName: user.displayName || "User",
        spotterPhoto: user.photoURL || "",
        images: imageUrls,
        make: identification.make.trim(),
        model: identification.model.trim(),
        year: identification.year,
        color: identification.color?.trim() || undefined,
        notes: identification.notes?.trim() || undefined,
        confidence: identification.confidence,
        locationLabel: locationLabel.trim() || undefined,
        coordinates: coords,
      });
      handleResetImage();
      setLocationLabel("");
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not save spot.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!user && !isDemoMode) {
    return (
      <>
        <PageHeading title="Spotted" description="Cars worth a second look, caught out in the wild." />
        <DiscoveryPreview
          title="Sample sightings"
          description="Open the demo to explore the map and see more photos."
          fallbackImage="/redesign/spotted.webp"
          items={mockSpots.map((spot) => ({
            id: spot.id,
            title: `${spot.year} ${spot.make} ${spot.model}`,
            meta: spot.locationLabel,
            image: spot.images[0],
          }))}
        />
      </>
    );
  }

  return (
    <div>
      <PageHeading
        title="Spotted"
        description="Cars worth a second look, caught out in the wild."
        actions={!user && <Link href="/signin" className="action-primary px-4 text-sm">Sign in to post a spot</Link>}
      />

      {user && <div className="mb-6 rounded-xl border border-border bg-surface p-5">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-text-primary">
          <Sparkles className="size-4 text-primary" aria-hidden="true" />
          Spot a car
        </h2>

        <div className="grid md:grid-cols-2 gap-4">
          {/* Left: photo */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              onChange={handleFile}
              className="hidden"
            />
            {imagePreviews.length > 0 ? (
              <div>
                <div className="relative w-full aspect-[4/3] rounded-xl overflow-hidden bg-surface-hover">
                  <img
                    src={imagePreviews[0]}
                    alt="Spot preview"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={handleResetImage}
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  {identifying && (
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center text-white text-[13px] gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Identifying car…
                    </div>
                  )}
                </div>
                <div className="flex gap-2 mt-2 flex-wrap">
                  {imagePreviews.map((src, i) => (
                    <div key={src} className="relative group">
                      <img
                        src={src}
                        alt={`Photo ${i + 1}`}
                        className="w-14 h-14 rounded-lg object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => removeImage(i)}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-danger text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                  {imagePreviews.length < MAX_IMAGES && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      aria-label="Add another photo"
                      className="w-14 h-14 rounded-lg border-2 border-dashed border-border flex items-center justify-center text-text-muted hover:text-primary hover:border-primary transition-colors"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-text-muted mt-1">
                  {imagePreviews.length}/{MAX_IMAGES} photos
                </p>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={!user}
                className="w-full aspect-[4/3] rounded-xl border-2 border-dashed border-border flex flex-col items-center justify-center gap-2 text-text-muted hover:text-primary hover:border-primary transition-colors disabled:opacity-40"
              >
                <Camera className="w-7 h-7" />
                <span className="text-[13px] font-medium">Tap to add photos</span>
                <span className="text-[11px]">Choose up to {MAX_IMAGES} photos</span>
              </button>
            )}
            {identifyError && (
              <div className="mt-2 text-xs text-text-secondary">{identifyError}</div>
            )}
          </div>

          {/* Right: details */}
          <div className="space-y-3">
            <VehiclePicker
              make={identification?.make ?? ""}
              model={identification?.model ?? ""}
              year={identification?.year}
              onMakeChange={updateVehicleMake}
              onModelChange={updateVehicleModel}
              onYearChange={updateVehicleYear}
              onValidityChange={setVehicleSelectionValid}
            />

            <div>
              <label htmlFor="spotted-color" className="mb-1.5 block text-xs font-medium text-text-secondary">Color</label>
              <input
                id="spotted-color"
                type="text"
                value={identification?.color ?? ""}
                onChange={(e) => updateField("color", e.target.value)}
                maxLength={80}
                placeholder="e.g. Guards Red"
                className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-text-primary placeholder:text-text-muted"
              />
            </div>

            <div>
              <label htmlFor="spotted-notes" className="mb-1.5 block text-xs font-medium text-text-secondary">Notes</label>
              <textarea
                id="spotted-notes"
                rows={2}
                value={identification?.notes ?? ""}
                onChange={(e) => updateField("notes", e.target.value)}
                maxLength={1000}
                placeholder="Trim, mods, where you saw it..."
                className="w-full resize-y rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-text-primary placeholder:text-text-muted"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-text-muted mb-1">Location</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleUseMyLocation}
                  disabled={!user || locating}
                  className="flex items-center gap-1.5 px-3 py-2 bg-surface-hover rounded-lg text-[12px] font-medium text-text-primary hover:bg-surface-elevated transition-colors disabled:opacity-40"
                >
                  {locating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Crosshair className="w-3.5 h-3.5" />
                  )}
                  Use my location
                </button>
                {coords && (
                  <span className="text-[11px] text-text-muted">
                    {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
                  </span>
                )}
              </div>
              {locationError && (
                <div className="mt-1 text-[11px] text-danger">{locationError}</div>
              )}
              <input
                type="text"
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="Optional label (e.g. Whole Foods parking lot)"
                className="mt-2 w-full px-3 py-2 bg-surface-hover rounded-lg text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-text-muted">
                {identification?.confidence != null
                  ? `Confidence: ${Math.round(identification.confidence * 100)}%`
                  : ""}
              </span>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!canSubmit}
                className="action-primary px-4 text-sm disabled:cursor-not-allowed"
              >
                {submitting || uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                {submitting ? "Posting…" : uploading ? "Uploading…" : "Post spot"}
              </button>
            </div>
            {submitError && (
              <div className="text-[11px] text-danger">{submitError}</div>
            )}
          </div>
        </div>
      </div>}

      {/* Map */}
      <div className="mb-6">
        <h2 className="text-[15px] font-semibold text-text-primary mb-3 flex items-center gap-2">
          <MapPin className="w-4 h-4 text-primary" />
          Map of recent spots
          <span className="text-[11px] text-text-muted font-normal">(last 7 days)</span>
        </h2>
        <SpottedMap spots={recentSpots} />
      </div>

      {/* List */}
      <div>
        <h2 className="text-[15px] font-semibold text-text-primary mb-3 flex items-center gap-2">
          <Clock className="w-4 h-4 text-primary" />
          Latest spots
        </h2>

        {loading ? (
          <div className="flex items-center justify-center py-12 text-text-muted">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : recentSpots.length === 0 ? (
          <div className="bg-surface rounded-2xl p-8 text-center text-[13px] text-text-muted">
            No spots in the last 7 days. Be the first to add one!
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {recentSpots.map((spot) => (
              <SpotCard key={spot.id} spot={spot} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function SpotCard({ spot }: { spot: Spot }) {
  const title = [spot.year, spot.make, spot.model].filter(Boolean).join(" ");
  const cover = spot.images[0];
  return (
    <Link
      href={`/spotted/${spot.id}`}
      className="bg-surface rounded-2xl overflow-hidden shadow-subtle hover:shadow-elevated transition-shadow block"
    >
      {cover && (
        <div className="relative w-full aspect-[4/3] bg-surface-hover">
          <img src={cover} alt={title} className="w-full h-full object-cover" />
          {spot.images.length > 1 && (
            <span className="absolute top-2 right-2 px-1.5 py-0.5 bg-black/60 text-white text-[10px] font-medium rounded-full">
              {spot.images.length} photos
            </span>
          )}
        </div>
      )}
      <div className="p-4">
        <div className="font-semibold text-[14px] text-text-primary">{title || "Unknown vehicle"}</div>
        {spot.color && (
          <div className="text-[12px] text-text-muted mt-0.5">{spot.color}</div>
        )}
        {spot.locationLabel && (
          <div className="flex items-center gap-1 text-[11px] text-text-muted mt-1.5">
            <MapPin className="w-3 h-3" />
            {spot.locationLabel}
          </div>
        )}
        <div className="flex items-center justify-between mt-3 pt-3 border-t border-border">
          <div className="flex items-center gap-2 min-w-0">
            {spot.spotterPhoto ? (
              <img
                src={spot.spotterPhoto}
                alt={spot.spotterName}
                className="w-6 h-6 rounded-full object-cover"
              />
            ) : (
              <div className="w-6 h-6 rounded-full bg-gradient-to-br from-primary/80 to-accent/80" />
            )}
            <span className="text-[12px] text-text-secondary truncate">
              {spot.spotterName}
            </span>
          </div>
          <span className="text-[11px] text-text-muted whitespace-nowrap">
            {formatRelativeTime(spot.createdAt)}
          </span>
        </div>
      </div>
    </Link>
  );
}
