"use client";

import { useState, useRef, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useImageUpload } from "@/hooks/useImageUpload";
import { Avatar } from "@/components/layout/Avatar";
import { Image as ImageIcon, X, Loader2 } from "lucide-react";

interface CreatePostProps {
  onPost: (content: string, images: string[]) => Promise<void>;
}

export function CreatePost({ onPost }: CreatePostProps) {
  const { user, isDemoMode } = useAuth();
  const canPost = Boolean(user || isDemoMode);
  const { upload, uploading } = useImageUpload();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [content, setContent] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState("");

  // Revoke all object URLs on unmount to prevent memory leaks
  const imagePreviewsRef = useRef(imagePreviews);
  imagePreviewsRef.current = imagePreviews;
  useEffect(() => {
    return () => {
      imagePreviewsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;
    const newFiles = [...imageFiles, ...files].slice(0, 4);
    // Revoke old object URLs before creating new ones
    imagePreviews.forEach((url) => URL.revokeObjectURL(url));
    setImageFiles(newFiles);
    setImagePreviews(newFiles.map((f) => URL.createObjectURL(f)));
  };

  const removeImage = (index: number) => {
    URL.revokeObjectURL(imagePreviews[index]);
    setImageFiles((prev) => prev.filter((_, i) => i !== index));
    setImagePreviews((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async () => {
    if (!canPost || !content.trim() || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError("");
    try {
      let imageUrls: string[] = [];
      if (imageFiles.length > 0) {
        imageUrls = await Promise.all(
          imageFiles.map((f) => upload(f, `posts/${user?.uid || "anon"}`))
        );
      }
      await onPost(content.trim(), imageUrls);
      imagePreviews.forEach((url) => URL.revokeObjectURL(url));
      setContent("");
      setImageFiles([]);
      setImagePreviews([]);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to publish your post. Please try again.";
      setSubmitError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(event) => { event.preventDefault(); void handleSubmit(); }}
      aria-label="Create a post"
      className="mb-4 rounded-xl border border-border bg-surface p-3.5 sm:p-4"
    >
      <div className="flex gap-2.5 sm:gap-3.5">
        <Avatar src={user?.photoURL} name={user?.displayName || "You"} className="size-8 sm:size-10" />
        <div className="min-w-0 flex-1">
          <textarea value={content} onChange={(e) => setContent(e.target.value)} readOnly={!canPost || isSubmitting}
            aria-label="Post content"
            placeholder={canPost ? "Share what's happening in your garage..." : "Sign in or enter Demo mode to post..."}
            className="min-h-12 max-h-48 w-full resize-none rounded-lg border border-border bg-surface-hover px-3 py-2.5 text-sm text-text-primary placeholder:text-text-muted [field-sizing:content]"
            rows={1} />

          {imagePreviews.length > 0 && (
            <div className="flex gap-2 mt-2 flex-wrap">
              {imagePreviews.map((src, i) => (
                <div key={i} className="relative group">
                  <img src={src} alt={`Upload ${i + 1}`} className="w-20 h-20 rounded-xl object-cover" />
                  <button type="button" onClick={() => removeImage(i)} disabled={isSubmitting}
                    aria-label={`Remove photo ${i + 1}`}
                    className="absolute top-1 right-1 grid size-7 place-items-center rounded-full bg-background text-text-primary hover:bg-surface-hover">
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={handleImageSelect} className="hidden" />
              <button type="button" onClick={() => fileInputRef.current?.click()} disabled={!canPost || isSubmitting || imageFiles.length >= 4}
                aria-label="Add photos" title="Add photos"
                className="grid size-10 place-items-center rounded-md border border-border text-text-secondary hover:bg-surface-hover disabled:opacity-50">
                <ImageIcon className="size-5" aria-hidden="true" />
              </button>
              {imagePreviews.length > 0 && (
                <span className="text-[10px] text-text-muted ml-1">{imagePreviews.length}/4 photos</span>
              )}
            </div>
            <button type="submit" disabled={!canPost || !content.trim() || isSubmitting || uploading}
              className="action-primary px-5 text-sm">
              {(isSubmitting || uploading) && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
              {isSubmitting ? "Posting..." : uploading ? "Uploading..." : "Post"}
            </button>
          </div>
          {submitError && (
            <p role="alert" className="mt-2 text-xs text-danger">{submitError}</p>
          )}
        </div>
      </div>
    </form>
  );
}
