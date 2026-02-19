"use client";

import { useState, useRef, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useImageUpload } from "@/hooks/useImageUpload";
import { createOrUpdateUser, syncUserProfileReferences } from "@/lib/firestore";
import { X, Camera, Loader2 } from "lucide-react";

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentData: {
    displayName: string;
    bio: string;
    location: string;
    photoURL: string;
  };
  onSave: (data: { displayName: string; bio: string; location: string; photoURL: string }) => void;
}

export function EditProfileModal({ isOpen, onClose, currentData, onSave }: EditProfileModalProps) {
  const { user, refreshUserFromProfile } = useAuth();
  const { upload, uploading } = useImageUpload();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [formData, setFormData] = useState(currentData);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    setFormData(currentData);
    setAvatarFile(null);
    setAvatarPreview(null);
  }, [currentData, isOpen]);

  if (!isOpen) return null;

  const handleAvatarSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError("");
    try {
      let photoURL = formData.photoURL;
      if (avatarFile) {
        photoURL = await upload(avatarFile, `avatars/${user?.uid || "demo"}`);
      }
      const updatedData = { ...formData, photoURL };
      if (user) {
        await createOrUpdateUser(user.uid, {
          displayName: updatedData.displayName,
          bio: updatedData.bio,
          location: updatedData.location,
          photoURL,
        });
        await syncUserProfileReferences(user.uid, {
          displayName: updatedData.displayName,
          photoURL,
        });
        await refreshUserFromProfile({
          displayName: updatedData.displayName,
          photoURL,
        });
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
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-surface border border-border rounded-2xl w-full max-w-md animate-slide-up" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-lg font-bold text-text-primary">Edit Profile</h2>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-surface-hover transition-colors">
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex justify-center">
            <div className="relative">
              <img
                src={avatarPreview || formData.photoURL || "https://api.dicebear.com/9.x/avataaars/svg?seed=User"}
                alt="Avatar"
                className="w-24 h-24 rounded-full object-cover border-4 border-border"
              />
              <input ref={avatarInputRef} type="file" accept="image/*" onChange={handleAvatarSelect} className="hidden" />
              <button onClick={() => avatarInputRef.current?.click()}
                className="absolute bottom-0 right-0 p-1.5 bg-primary rounded-full text-white hover:bg-primary-hover transition-colors">
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div>
            <label className="text-xs text-text-muted mb-1 block">Display Name</label>
            <input type="text" value={formData.displayName} onChange={(e) => setFormData({ ...formData, displayName: e.target.value })}
              className="w-full bg-surface-hover border border-border rounded-xl px-3 py-2.5 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50" />
          </div>

          <div>
            <label className="text-xs text-text-muted mb-1 block">Bio</label>
            <textarea value={formData.bio} onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
              placeholder="Tell people about yourself..." rows={3}
              className="w-full bg-surface-hover border border-border rounded-xl px-3 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/50 resize-none" />
          </div>

          <div>
            <label className="text-xs text-text-muted mb-1 block">Location</label>
            <input type="text" value={formData.location} onChange={(e) => setFormData({ ...formData, location: e.target.value })}
              placeholder="e.g. Los Angeles, CA"
              className="w-full bg-surface-hover border border-border rounded-xl px-3 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/50" />
          </div>
        </div>

        <div className="p-5 border-t border-border flex gap-2">
          <button onClick={onClose} className="flex-1 py-2.5 bg-surface-hover border border-border rounded-xl text-sm font-medium text-text-secondary hover:bg-border transition-colors">Cancel</button>
          <button onClick={handleSave} disabled={saving || uploading || !formData.displayName.trim()}
            className="flex-1 py-2.5 bg-primary text-white rounded-xl text-sm font-semibold hover:bg-primary-hover disabled:opacity-40 transition-colors flex items-center justify-center gap-2">
            {(saving || uploading) && <Loader2 className="w-4 h-4 animate-spin" />}
            {uploading ? "Uploading..." : saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
        {saveError && <div className="px-5 pb-4 text-xs text-danger">{saveError}</div>}
      </div>
    </div>
  );
}
