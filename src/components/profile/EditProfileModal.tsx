"use client";

import { useState, useRef, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useImageUpload } from "@/hooks/useImageUpload";
import { createOrUpdateUser, syncUserProfileReferences } from "@/lib/firestore";
import { writeDemoProfile } from "@/lib/demo-state";
import { X, Camera, Loader2 } from "lucide-react";

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentData: {
    displayName: string;
    bio: string;
    location: string;
    photoURL: string;
    bannerURL: string;
  };
  onSave: (data: { displayName: string; bio: string; location: string; photoURL: string; bannerURL: string }) => void;
}

export function EditProfileModal({ isOpen, onClose, currentData, onSave }: EditProfileModalProps) {
  const { user, isDemoMode, refreshUserFromProfile } = useAuth();
  const { upload, uploading } = useImageUpload();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const [formData, setFormData] = useState(currentData);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    setFormData(currentData);
    setAvatarFile(null);
    setAvatarPreview(null);
    setBannerFile(null);
    setBannerPreview(null);
  }, [currentData, isOpen]);

  if (!isOpen) return null;

  const handleAvatarSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleBannerSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (bannerPreview) URL.revokeObjectURL(bannerPreview);
    setBannerFile(file);
    setBannerPreview(URL.createObjectURL(file));
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError("");
    try {
      let photoURL = formData.photoURL;
      let bannerURL = formData.bannerURL;
      if (avatarFile) {
        photoURL = await upload(avatarFile, `avatars/${user?.uid || "demo"}`);
      }
      if (bannerFile) {
        bannerURL = await upload(bannerFile, `banners/${user?.uid || "demo"}`);
      }
      const updatedData = { ...formData, photoURL, bannerURL };
      if (user) {
        await createOrUpdateUser(user.uid, {
          displayName: updatedData.displayName,
          bio: updatedData.bio,
          location: updatedData.location,
          photoURL,
          bannerURL,
        });
        await syncUserProfileReferences(user.uid, {
          displayName: updatedData.displayName,
          photoURL,
        });
        await refreshUserFromProfile({
          displayName: updatedData.displayName,
          photoURL,
        });
      } else if (isDemoMode) {
        writeDemoProfile(updatedData);
      } else {
        throw new Error("Sign in or enter Demo mode to edit your profile.");
      }
      onSave(updatedData);
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to update profile.";
      setSaveError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-surface shadow-float rounded-2xl w-full max-w-md animate-slide-up" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-[17px] font-bold text-text-primary">Edit Profile</h2>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-surface-hover transition-colors">
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="relative rounded-xl overflow-hidden">
            <img
              src={bannerPreview || formData.bannerURL || "https://images.unsplash.com/photo-1449824913935-59a10b8d2000?w=1200&q=80"}
              alt="Profile banner"
              className="w-full h-28 object-cover"
            />
            <input
              ref={bannerInputRef}
              type="file"
              accept="image/*"
              onChange={handleBannerSelect}
              className="hidden"
            />
            <button
              onClick={() => bannerInputRef.current?.click()}
              className="absolute bottom-2 right-2 px-2.5 py-1 bg-black/40 text-white rounded-full text-[11px] font-medium hover:bg-black/60 transition-colors"
            >
              Change Banner
            </button>
          </div>
          <div className="flex justify-center">
            <div className="relative">
              <img
                src={avatarPreview || formData.photoURL || "https://api.dicebear.com/9.x/avataaars/svg?seed=User"}
                alt="Avatar"
                className="w-24 h-24 rounded-full object-cover border-4 border-surface"
              />
              <input ref={avatarInputRef} type="file" accept="image/*" onChange={handleAvatarSelect} className="hidden" />
              <button onClick={() => avatarInputRef.current?.click()}
                className="absolute bottom-0 right-0 p-1.5 bg-primary rounded-full text-white hover:bg-primary-hover transition-colors">
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div>
            <label className="text-[11px] text-text-muted mb-1 block">Display Name</label>
            <input type="text" value={formData.displayName} onChange={(e) => setFormData({ ...formData, displayName: e.target.value })}
              className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>

          <div>
            <label className="text-[11px] text-text-muted mb-1 block">Bio</label>
            <textarea value={formData.bio} onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
              placeholder="Tell people about yourself..." rows={3}
              className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none" />
          </div>

          <div>
            <label className="text-[11px] text-text-muted mb-1 block">Location</label>
            <input type="text" value={formData.location} onChange={(e) => setFormData({ ...formData, location: e.target.value })}
              placeholder="e.g. Los Angeles, CA"
              className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
        </div>

        <div className="p-5 border-t border-border flex gap-2">
          <button onClick={onClose} className="flex-1 py-2.5 bg-surface-hover border-none rounded-full text-[13px] font-medium text-text-secondary hover:bg-border transition-colors">Cancel</button>
          <button onClick={handleSave} disabled={saving || uploading || !formData.displayName.trim()}
            className="flex-1 py-2.5 bg-primary text-white rounded-full text-[13px] font-semibold hover:bg-primary-hover disabled:opacity-40 transition-colors flex items-center justify-center gap-2">
            {(saving || uploading) && <Loader2 className="w-4 h-4 animate-spin" />}
            {uploading ? "Uploading..." : saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
        {saveError && <div className="px-5 pb-4 text-[11px] text-danger">{saveError}</div>}
      </div>
    </div>
  );
}
