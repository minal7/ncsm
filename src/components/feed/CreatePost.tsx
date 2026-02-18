"use client";

import { useState, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useImageUpload } from "@/hooks/useImageUpload";
import { Image, Tag, Send, X, Loader2 } from "lucide-react";

interface CreatePostProps {
  onPost: (content: string, images: string[], carTag?: { make: string; model: string; year: number }) => Promise<void>;
}

export function CreatePost({ onPost }: CreatePostProps) {
  const { user } = useAuth();
  const { upload, uploading } = useImageUpload();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [content, setContent] = useState("");
  const [showCarTag, setShowCarTag] = useState(false);
  const [carTag, setCarTag] = useState({ make: "", model: "", year: "" });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const newFiles = [...imageFiles, ...files].slice(0, 4);
    setImageFiles(newFiles);
    setImagePreviews(newFiles.map((f) => URL.createObjectURL(f)));
  };

  const removeImage = (index: number) => {
    setImageFiles((prev) => prev.filter((_, i) => i !== index));
    setImagePreviews((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async () => {
    if (!content.trim() || isSubmitting) return;
    setIsSubmitting(true);
    try {
      let imageUrls: string[] = [];
      if (imageFiles.length > 0) {
        imageUrls = await Promise.all(
          imageFiles.map((f) => upload(f, "posts"))
        );
      }
      const tag = carTag.make && carTag.model && carTag.year
        ? { make: carTag.make, model: carTag.model, year: parseInt(carTag.year) }
        : undefined;
      await onPost(content.trim(), imageUrls, tag);
      setContent("");
      setCarTag({ make: "", model: "", year: "" });
      setShowCarTag(false);
      setImageFiles([]);
      setImagePreviews([]);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-surface border border-border rounded-2xl p-4 mb-6 animate-fade-in">
      <div className="flex gap-3">
        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center shrink-0 overflow-hidden">
          {user?.photoURL ? (
            <img src={user.photoURL} alt="You" className="w-10 h-10 rounded-full object-cover" />
          ) : (
            <span className="text-white text-sm font-bold">U</span>
          )}
        </div>
        <div className="flex-1">
          <textarea value={content} onChange={(e) => setContent(e.target.value)}
            placeholder="Share what's happening in your garage..."
            className="w-full bg-transparent text-sm text-text-primary placeholder:text-text-muted resize-none focus:outline-none min-h-[60px]"
            rows={2} />

          {imagePreviews.length > 0 && (
            <div className="flex gap-2 mt-2 flex-wrap">
              {imagePreviews.map((src, i) => (
                <div key={i} className="relative group">
                  <img src={src} alt={`Upload ${i + 1}`} className="w-20 h-20 rounded-xl object-cover border border-border" />
                  <button onClick={() => removeImage(i)}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-danger text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {showCarTag && (
            <div className="flex items-center gap-2 mt-2 p-2 bg-surface-hover rounded-xl animate-fade-in">
              <Tag className="w-4 h-4 text-primary shrink-0" />
              <input type="number" placeholder="Year" value={carTag.year} onChange={(e) => setCarTag({ ...carTag, year: e.target.value })}
                className="w-16 bg-transparent text-xs text-text-primary placeholder:text-text-muted focus:outline-none border-b border-border focus:border-primary" />
              <input type="text" placeholder="Make" value={carTag.make} onChange={(e) => setCarTag({ ...carTag, make: e.target.value })}
                className="flex-1 bg-transparent text-xs text-text-primary placeholder:text-text-muted focus:outline-none border-b border-border focus:border-primary" />
              <input type="text" placeholder="Model" value={carTag.model} onChange={(e) => setCarTag({ ...carTag, model: e.target.value })}
                className="flex-1 bg-transparent text-xs text-text-primary placeholder:text-text-muted focus:outline-none border-b border-border focus:border-primary" />
              <button onClick={() => setShowCarTag(false)} className="p-1 rounded hover:bg-surface transition-colors">
                <X className="w-3 h-3 text-text-muted" />
              </button>
            </div>
          )}

          <div className="flex items-center justify-between mt-3 pt-3 border-t border-border-light">
            <div className="flex items-center gap-1">
              <input ref={fileInputRef} type="file" accept="image/*" multiple onChange={handleImageSelect} className="hidden" />
              <button onClick={() => fileInputRef.current?.click()}
                className="p-2 rounded-lg hover:bg-surface-hover text-text-muted hover:text-primary transition-colors">
                <Image className="w-4 h-4" />
              </button>
              <button onClick={() => setShowCarTag(!showCarTag)}
                className={`p-2 rounded-lg transition-colors ${showCarTag ? "bg-primary/10 text-primary" : "hover:bg-surface-hover text-text-muted hover:text-primary"}`}>
                <Tag className="w-4 h-4" />
              </button>
              {imagePreviews.length > 0 && (
                <span className="text-[10px] text-text-muted ml-1">{imagePreviews.length}/4 photos</span>
              )}
            </div>
            <button onClick={handleSubmit} disabled={!content.trim() || isSubmitting || uploading}
              className="flex items-center gap-1.5 px-4 py-1.5 bg-primary text-white text-sm font-medium rounded-xl hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed transition-all">
              {isSubmitting || uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              {isSubmitting ? "Posting..." : uploading ? "Uploading..." : "Post"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
