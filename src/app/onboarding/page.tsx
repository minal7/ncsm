"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { createOrUpdateUser, syncUserProfileReferences } from "@/lib/firestore";
import { useImageUpload } from "@/hooks/useImageUpload";
import { Car, Camera, MapPin, FileText, ArrowRight, Loader2, CheckCircle2 } from "lucide-react";

export default function OnboardingPage() {
  const { user, setIsNewUser, isDemoMode, refreshUserFromProfile } = useAuth();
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

  const googleName = (user?.displayName || "").trim();
  const emailHandle = (user?.email || "").split("@")[0]?.trim() || "";
  const suggestedNames = [googleName, emailHandle]
    .filter((value, index, list) => value && list.indexOf(value) === index);

  useEffect(() => {
    if (!user && !isDemoMode) {
      router.push("/signin");
    }
  }, [user, isDemoMode, router]);

  useEffect(() => {
    if (user?.displayName) setDisplayName(user.displayName);
    if (user?.photoURL) setAvatarPreview(user.photoURL);
  }, [user]);

  const handleAvatarSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (avatarPreview && avatarPreview.startsWith("blob:")) URL.revokeObjectURL(avatarPreview);
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleComplete = async () => {
    setSaving(true);
    try {
      let photoURL = user?.photoURL || "";
      if (avatarFile) {
        photoURL = await upload(avatarFile, `avatars/${user?.uid || "demo"}`);
      }

      if (user) {
        await createOrUpdateUser(user.uid, {
          displayName: displayName.trim() || "User",
          bio,
          location,
          photoURL,
        });
        await syncUserProfileReferences(user.uid, {
          displayName: displayName.trim() || "User",
          photoURL,
        });
        await refreshUserFromProfile({
          displayName: displayName.trim() || "User",
          photoURL,
        });
      }

      setIsNewUser(false);
      router.push("/");
    } catch (err) {
      console.error("Failed to save profile:", err);
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = () => {
    setIsNewUser(false);
    router.push("/");
  };

  return (
    <div className="min-h-[calc(100vh-200px)] flex items-center justify-center">
      <div className="w-full max-w-lg">
        <div className="bg-surface rounded-2xl shadow-subtle overflow-hidden animate-slide-up">
          {/* Progress */}
          <div className="flex gap-1 p-4 pb-0">
            {[1, 2, 3].map((s) => (
              <div key={s} className={`flex-1 h-1 rounded-full transition-colors ${s <= step ? "bg-primary" : "bg-border"}`} />
            ))}
          </div>

          <div className="p-6 sm:p-8">
            {step === 1 && (
              <div className="text-center animate-fade-in">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-primary to-secondary flex items-center justify-center mb-4">
                  <Car className="w-8 h-8 text-white" />
                </div>
                <h1 className="text-[28px] font-bold tracking-tight text-text-primary mb-2">Welcome to NCSM!</h1>
                <p className="text-[13px] text-text-muted mb-8">
                  Let&apos;s set up your profile so other car enthusiasts can find and connect with you.
                </p>

                <div className="flex flex-col items-center gap-4 mb-8">
                  <div className="relative">
                    <img
                      src={avatarPreview || "https://api.dicebear.com/9.x/avataaars/svg?seed=New"}
                      alt="Your avatar"
                      className="w-28 h-28 rounded-full object-cover border-4 border-border shadow-subtle"
                    />
                    <input ref={avatarInputRef} type="file" accept="image/*" onChange={handleAvatarSelect} className="hidden" />
                    <button onClick={() => avatarInputRef.current?.click()}
                      className="absolute bottom-1 right-1 p-2 bg-primary rounded-full text-white hover:bg-primary-hover transition-colors shadow-lg">
                      <Camera className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-[11px] text-text-muted">Tap the camera icon to change your photo</p>
                </div>

                <div className="text-left space-y-4">
                  <div>
                    <label className="text-[13px] font-medium text-text-primary mb-1.5 block">Display Name</label>
                    {suggestedNames.length > 0 && (
                      <div className="flex flex-wrap gap-2 mb-2">
                        {suggestedNames.map((name) => (
                          <button
                            key={name}
                            type="button"
                            onClick={() => setDisplayName(name)}
                            className={`px-3 py-1.5 rounded-full text-[11px] font-medium border transition-colors ${
                              displayName === name
                                ? "bg-primary text-white border-primary"
                                : "bg-surface-hover text-text-secondary border-border hover:bg-border"
                            }`}
                          >
                            Use {name}
                          </button>
                        ))}
                      </div>
                    )}
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="What should people call you?"
                      className="w-full bg-surface-hover border-none shadow-subtle rounded-xl px-4 py-3 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </div>
                </div>

                <div className="flex gap-3 mt-8">
                  <button onClick={handleSkip} className="flex-1 py-3 bg-surface-hover border-none shadow-subtle rounded-xl text-[13px] font-medium text-text-secondary hover:bg-border transition-colors">
                    Skip for now
                  </button>
                  <button onClick={() => setStep(2)} disabled={!displayName.trim()}
                    className="flex-1 flex items-center justify-center gap-2 py-3 bg-primary text-white rounded-xl text-[13px] font-semibold hover:bg-primary-hover disabled:opacity-40 transition-colors">
                    Next <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="animate-fade-in">
                <div className="flex items-center gap-3 mb-6">
                  <div className="p-2 bg-secondary/10 rounded-xl">
                    <FileText className="w-5 h-5 text-secondary" />
                  </div>
                  <div>
                    <h2 className="text-[17px] font-bold text-text-primary">Tell us about you</h2>
                    <p className="text-[11px] text-text-muted">Help others know what you&apos;re into</p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="text-[13px] font-medium text-text-primary mb-1.5 block">Bio</label>
                    <textarea
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="e.g. JDM enthusiast, weekend track warrior, Supra owner..."
                      rows={3}
                      className="w-full bg-surface-hover border-none shadow-subtle rounded-xl px-4 py-3 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
                    />
                  </div>

                  <div>
                    <label className="text-[13px] font-medium text-text-primary mb-1.5 block flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" /> Location
                    </label>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="e.g. Los Angeles, CA"
                      className="w-full bg-surface-hover border-none shadow-subtle rounded-xl px-4 py-3 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </div>
                </div>

                <div className="flex gap-3 mt-8">
                  <button onClick={() => setStep(1)} className="flex-1 py-3 bg-surface-hover border-none shadow-subtle rounded-xl text-[13px] font-medium text-text-secondary hover:bg-border transition-colors">
                    Back
                  </button>
                  <button onClick={() => setStep(3)}
                    className="flex-1 flex items-center justify-center gap-2 py-3 bg-primary text-white rounded-xl text-[13px] font-semibold hover:bg-primary-hover transition-colors">
                    Next <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="text-center animate-fade-in">
                <div className="w-16 h-16 mx-auto rounded-full bg-success/10 flex items-center justify-center mb-4">
                  <CheckCircle2 className="w-8 h-8 text-success" />
                </div>
                <h2 className="text-[17px] font-bold text-text-primary mb-2">You&apos;re all set!</h2>
                <p className="text-[13px] text-text-muted mb-6">Here&apos;s a preview of your profile</p>

                <div className="bg-surface-hover rounded-2xl shadow-subtle p-5 mb-6 text-left">
                  <div className="flex items-center gap-4">
                    <img
                      src={avatarPreview || "https://api.dicebear.com/9.x/avataaars/svg?seed=New"}
                      alt="Avatar"
                      className="w-16 h-16 rounded-full object-cover shadow-subtle"
                    />
                    <div>
                      <h3 className="font-bold text-text-primary">{displayName || "User"}</h3>
                      {bio && <p className="text-[11px] text-text-secondary mt-0.5 line-clamp-2">{bio}</p>}
                      {location && (
                        <p className="text-[11px] text-text-muted mt-1 flex items-center gap-1">
                          <MapPin className="w-3 h-3" />{location}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-text-muted mb-6">You can always edit your profile later from the Profile page.</p>

                <button onClick={handleComplete} disabled={saving || uploading}
                  className="w-full flex items-center justify-center gap-2 py-3 bg-primary text-white rounded-xl text-[13px] font-semibold hover:bg-primary-hover disabled:opacity-60 transition-colors">
                  {saving || uploading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {uploading ? "Uploading photo..." : "Saving..."}
                    </>
                  ) : (
                    <>
                      Start Exploring <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <button onClick={() => setStep(2)} className="w-full mt-2 py-2 text-[13px] text-text-muted hover:text-text-secondary transition-colors">
                  Go back and edit
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
