"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { createOrUpdateUser, syncUserProfileReferences } from "@/lib/firestore";
import { useImageUpload } from "@/hooks/useImageUpload";
import { Camera, MapPin, ArrowRight, ArrowLeft, Loader2, CheckCircle2 } from "lucide-react";
import { AccountPanel } from "@/components/layout/AccountPanel";
import { Avatar } from "@/components/layout/Avatar";

export default function OnboardingPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/signin");
  }, [loading, user, router]);

  if (loading) {
    return <p role="status" className="min-h-[calc(100dvh-56px)] bg-background px-6 py-16 text-sm text-text-secondary">Loading your profile…</p>;
  }
  if (!user) return null;
  return <OnboardingForm key={user.uid} />;
}

function OnboardingForm() {
  const { user, setIsNewUser, refreshUserFromProfile } = useAuth();
  const router = useRouter();
  const { upload, uploading } = useImageUpload();
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState(1);
  const [displayName, setDisplayName] = useState(user?.displayName || "");
  const [bio, setBio] = useState("");
  const [location, setLocation] = useState("");
  const [avatarPreview, setAvatarPreview] = useState<string | null>(user?.photoURL || null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const googleName = (user?.displayName || "").trim();
  const emailHandle = (user?.email || "").split("@")[0]?.trim() || "";
  const suggestedNames = [googleName, emailHandle]
    .filter((value, index, list) => value && list.indexOf(value) === index);

  useEffect(() => {
    if (!avatarPreview?.startsWith("blob:")) return;
    return () => URL.revokeObjectURL(avatarPreview);
  }, [avatarPreview]);

  const handleAvatarSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setSaveError(null);
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleComplete = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      let photoURL = user?.photoURL || "";
      if (avatarFile) photoURL = await upload(avatarFile, `avatars/${user?.uid || "demo"}`);

      if (user) {
        const profile = {
          displayName: displayName.trim() || "User",
          bio,
          location,
          photoURL,
        };
        await createOrUpdateUser(user.uid, profile);
        void syncUserProfileReferences(user.uid, {
          displayName: profile.displayName,
          photoURL,
        }).catch(() => {});
        await refreshUserFromProfile({ displayName: profile.displayName, photoURL }).catch(() => {});
      }

      setIsNewUser(false);
      router.push("/");
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save your profile. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = () => {
    setIsNewUser(false);
    router.push("/");
  };

  return (
    <AccountPanel>
      <div className="mb-8 flex items-center justify-between gap-4">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-text-secondary">Build your profile</p>
        <span className="text-xs font-medium text-text-muted">Step {step} of 3</span>
      </div>
      <div className="mb-8 flex gap-1.5" role="progressbar" aria-label="Profile setup progress" aria-valuemin={1} aria-valuemax={3} aria-valuenow={step}>
        {[1, 2, 3].map((item) => (
          <span key={item} className={`h-1 flex-1 rounded-full ${item <= step ? "bg-primary" : "bg-surface-hover"}`} />
        ))}
      </div>

      {step === 1 && (
        <div className="animate-fade-in">
          <h1 className="display-heading text-[clamp(3.3rem,6vw,5.8rem)] font-black text-text-primary">Make it yours.</h1>
          <p className="mt-3 max-w-md text-base leading-snug sm:mt-5 text-text-secondary">Give your crew a name and a face to remember.</p>

          <div className="mt-8 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <div className="relative shrink-0">
              <Avatar src={avatarPreview} name={displayName || "Your profile preview"} className="size-20 border border-border text-2xl" />
              <input ref={avatarInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={handleAvatarSelect} className="sr-only" />
              <button type="button" onClick={() => avatarInputRef.current?.click()} aria-label="Choose a profile photo" className="absolute -bottom-1 -right-1 rounded-full bg-primary p-2 text-white shadow-lg transition hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                <Camera className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-text-secondary">A photo helps people recognize you at meets.</p>
          </div>

          <div className="mt-8">
            <label htmlFor="display-name" className="mb-2 block text-sm font-medium text-text-secondary">Display name</label>
            {suggestedNames.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-2">
                {suggestedNames.map((name) => (
                  <button key={name} type="button" onClick={() => setDisplayName(name)} className={`rounded-full border px-3 py-1.5 text-xs transition ${displayName === name ? "border-primary bg-primary/15 text-white" : "border-border text-text-secondary hover:border-white/35 hover:text-white"}`}>
                    Use {name}
                  </button>
                ))}
              </div>
            )}
            <input id="display-name" type="text" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="What should people call you?" autoComplete="name" aria-required="true" className="w-full rounded-xl border border-border bg-surface px-4 py-3.5 text-sm text-white placeholder:text-text-muted outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30" />
          </div>

          <div className="mt-8 flex gap-3">
            <button type="button" onClick={handleSkip} className="action-secondary flex-1 px-4 py-3.5 text-sm">Skip for now</button>
            <button type="button" onClick={() => setStep(2)} disabled={!displayName.trim()} className="action-primary flex-1 gap-2 px-4 py-3.5 text-sm disabled:cursor-not-allowed disabled:opacity-40">Next <ArrowRight className="h-4 w-4" /></button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="animate-fade-in">
          <h1 className="display-heading text-[clamp(3.1rem,6vw,5.3rem)] font-black text-text-primary">What&apos;s your scene?</h1>
          <p className="mt-3 max-w-md text-base leading-snug sm:mt-5 text-text-secondary">Tell the community what keeps you turning wrenches.</p>
          <div className="mt-8 space-y-5">
            <div>
              <label htmlFor="bio" className="mb-2 block text-sm font-medium text-text-secondary">Bio <span className="font-normal text-text-muted">(optional)</span></label>
              <textarea id="bio" value={bio} onChange={(event) => setBio(event.target.value)} placeholder="JDM enthusiast, weekend track warrior, Supra owner…" rows={3} className="w-full resize-none rounded-xl border border-border bg-surface px-4 py-3.5 text-sm text-white placeholder:text-text-muted outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30" />
            </div>
            <div>
              <label htmlFor="location" className="mb-2 flex items-center gap-1.5 text-sm font-medium text-text-secondary"><MapPin className="h-4 w-4 text-text-secondary" /> Location <span className="font-normal text-text-muted">(optional)</span></label>
              <input id="location" type="text" value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Los Angeles, CA" autoComplete="address-level2" className="w-full rounded-xl border border-border bg-surface px-4 py-3.5 text-sm text-white placeholder:text-text-muted outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30" />
            </div>
          </div>
          <div className="mt-8 flex gap-3"><button type="button" onClick={() => setStep(1)} className="action-secondary flex-1 gap-2 px-4 py-3.5 text-sm"><ArrowLeft className="h-4 w-4" /> Back</button><button type="button" onClick={() => setStep(3)} className="action-primary flex-1 gap-2 px-4 py-3.5 text-sm">Next <ArrowRight className="h-4 w-4" /></button></div>
        </div>
      )}

      {step === 3 && (
        <div className="animate-fade-in">
          <CheckCircle2 className="h-12 w-12 text-primary" />
          <h1 className="display-heading mt-5 text-[clamp(3.1rem,6vw,5.3rem)] font-black text-text-primary">Ready to roll.</h1>
          <p className="mt-3 max-w-md text-base leading-snug sm:mt-5 text-text-secondary">Your profile is ready. You can edit the details any time from your Profile page.</p>
          <div className="mt-8 rounded-2xl border border-border bg-surface p-5"><div className="flex items-center gap-4"><Avatar src={avatarPreview} name={displayName || "Profile preview"} className="size-16 text-xl" /><div><h2 className="font-bold text-white">{displayName || "User"}</h2>{bio && <p className="mt-1 line-clamp-2 text-xs text-text-secondary">{bio}</p>}{location && <p className="mt-1 flex items-center gap-1 text-xs text-text-muted"><MapPin className="h-3 w-3" />{location}</p>}</div></div></div>
          {saveError && <p role="alert" aria-live="assertive" className="mt-5 rounded-xl border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">{saveError}</p>}
          <button type="button" onClick={handleComplete} disabled={saving || uploading} aria-busy={saving || uploading} className="action-primary mt-8 min-h-14 w-full gap-2 px-4 py-3.5 text-sm disabled:cursor-not-allowed disabled:opacity-60">{saving || uploading ? <><Loader2 className="h-4 w-4 animate-spin" />{uploading ? "Uploading photo…" : "Saving profile…"}</> : <>Start exploring <ArrowRight className="h-4 w-4" /></>}</button>
          <button type="button" onClick={() => setStep(2)} disabled={saving || uploading} className="mt-3 inline-flex w-full items-center justify-center gap-2 py-2 text-sm text-text-secondary transition hover:text-white disabled:cursor-not-allowed disabled:opacity-50"><ArrowLeft className="h-4 w-4" /> Go back and edit</button>
        </div>
      )}
    </AccountPanel>
  );
}
