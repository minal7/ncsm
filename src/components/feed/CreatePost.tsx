"use client";

import { useState, useRef, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useImageUpload } from "@/hooks/useImageUpload";
import { Image as ImageIcon, Send, X, Loader2 } from "lucide-react";

interface CreatePostProps {
  onPost: (content: string, images: string[]) => Promise<void>;
}

export function CreatePost({ onPost }: CreatePostProps) {
  const { user } = useAuth();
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
    if (!content.trim() || isSubmitting) return;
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
      setContent("");
      setImageFiles([]);
      setImagePreviews([]);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to upload images right now.";
      setSubmitError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-surface rounded-2xl p-5 mb-6 shadow-subtle animate-fade-in">
      <div className="flex gap-3">
        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary/80 to-accent/80 flex items-center justify-center shrink-0 overflow-hidden">
          {user?.photoURL ? (
            <img src={user.photoURL} alt="You" className="w-10 h-10 rounded-full object-cover" />
          ) : (
            <span className="text-white text-[13px] font-semibold">U</span>
          )}
        </div>
        <div className="flex-1">
          <textarea value={content} onChange={(e) => setContent(e.target.value)}
            placeholder="Share what's happening in your garage..."
            className="w-full bg-transparent text-[14px] text-text-primary placeholder:text-text-muted resize-none focus:outline-none min-h-[60px]"
            rows={2} />

          {imagePreviews.length > 0 && (
            <div className="flex gap-2 mt-2 flex-wrap">
              {imagePreviews.map((src, i) => (
                <div key={i} className="relative group">
                  <img src={src} alt={`Upload ${i + 1}`} className="w-20 h-20 rounded-xl object-cover" />
                  <button onClick={() => removeImage(i)}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-danger text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between mt-3 pt-3 border-t border-border">
            <div className="flex items-center gap-1">
              <input ref={fileInputRef} type="file" accept="image/*" multiple onChange={handleImageSelect} className="hidden" />
              <button onClick={() => fileInputRef.current?.click()}
                className="p-2 rounded-full hover:bg-surface-hover text-text-muted hover:text-primary transition-colors">
                <ImageIcon className="w-4 h-4" />
              </button>
              {imagePreviews.length > 0 && (
                <span className="text-[10px] text-text-muted ml-1">{imagePreviews.length}/4 photos</span>
              )}
            </div>
            <button onClick={handleSubmit} disabled={!content.trim() || isSubmitting || uploading}
              className="flex items-center gap-1.5 px-4 py-1.5 bg-primary text-white text-[13px] font-medium rounded-full hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed transition-all hover:scale-[1.02] active:scale-[0.98]">
              {isSubmitting || uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              {isSubmitting ? "Posting..." : uploading ? "Uploading..." : "Post"}
            </button>
          </div>
          {submitError && (
            <div className="mt-2 text-[11px] text-danger">{submitError}</div>
          )}
        </div>
      </div>
    </div>
  );
}
