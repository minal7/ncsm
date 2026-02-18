"use client";

import { useState, useCallback } from "react";
import { uploadImage } from "@/lib/firebase";
import { isConfigured } from "@/lib/firebase";

export function useImageUpload() {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

  const upload = useCallback(
    async (file: File, path: string): Promise<string> => {
      if (!file.type.startsWith("image/")) {
        throw new Error("Only image uploads are supported.");
      }
      if (file.size > 10 * 1024 * 1024) {
        throw new Error("Images must be 10MB or smaller.");
      }
      if (!isConfigured) {
        return URL.createObjectURL(file);
      }
      setUploading(true);
      setProgress(0);
      try {
        const timestamp = Date.now();
        const safeName = file.name.replace(/[^a-zA-Z0-9.]/g, "_");
        const fullPath = `${path}/${timestamp}_${safeName}`;
        setProgress(50);
        const url = await uploadImage(file, fullPath);
        setProgress(100);
        return url;
      } finally {
        setUploading(false);
        setProgress(0);
      }
    },
    []
  );

  const uploadMultiple = useCallback(
    async (files: File[], pathPrefix: string): Promise<string[]> => {
      setUploading(true);
      const urls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const url = await upload(files[i], pathPrefix);
        urls.push(url);
        setProgress(Math.round(((i + 1) / files.length) * 100));
      }
      setUploading(false);
      return urls;
    },
    [upload]
  );

  return { upload, uploadMultiple, uploading, progress };
}
