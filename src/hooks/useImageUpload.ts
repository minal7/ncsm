"use client";

import { useState, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured, uploadImage } from "@/lib/firebase";

const MAX_IMAGE_BYTES = Math.floor(1.5 * 1024 * 1024);
const MAX_DEMO_IMAGE_BYTES = 256 * 1024;
const MAX_INPUT_BYTES = 25 * 1024 * 1024;
const UPLOAD_PATH_RE = /^(avatars|banners|posts|cars|messages|spots)\/[A-Za-z0-9_-]{1,200}$/;
const ALLOWED_INPUT_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Unable to read image for compression."));
    };
    image.src = url;
  });
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Unable to read the selected photo."));
    };
    reader.onerror = () => reject(new Error("Unable to read the selected photo."));
    reader.readAsDataURL(file);
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Unable to encode compressed image."));
        return;
      }
      resolve(blob);
    }, type, quality);
  });
}

function withNewExtension(fileName: string, extension: string): string {
  const base = fileName.replace(/\.[^/.]+$/, "");
  return `${base}.${extension}`;
}

async function compressToTarget(file: File, maxBytes: number): Promise<File> {
  if (file.size <= maxBytes) return file;
  if (file.type === "image/svg+xml") {
    throw new Error("SVG image is too large. Please upload a smaller image.");
  }

  const image = await loadImage(file);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to initialize image compression.");

  const longestSide = Math.max(image.naturalWidth, image.naturalHeight);
  const baseScale = longestSide > 1920 ? 1920 / longestSide : 1;
  const scales = [baseScale, baseScale * 0.85, baseScale * 0.7, baseScale * 0.55, baseScale * 0.45];
  const qualities = [0.9, 0.82, 0.75, 0.68, 0.6, 0.52, 0.45];
  const outputType = "image/webp";

  let bestBlob: Blob | null = null;
  for (const scale of scales) {
    const safeScale = Math.max(0.2, Math.min(1, scale));
    canvas.width = Math.max(1, Math.floor(image.naturalWidth * safeScale));
    canvas.height = Math.max(1, Math.floor(image.naturalHeight * safeScale));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

    for (const quality of qualities) {
      const blob = await canvasToBlob(canvas, outputType, quality);
      if (!bestBlob || blob.size < bestBlob.size) {
        bestBlob = blob;
      }
      if (blob.size <= maxBytes) {
        return new File([blob], withNewExtension(file.name, "webp"), {
          type: outputType,
          lastModified: Date.now(),
        });
      }
    }
  }

  if (bestBlob && bestBlob.size <= maxBytes) {
    return new File([bestBlob], withNewExtension(file.name, "webp"), {
      type: outputType,
      lastModified: Date.now(),
    });
  }
  throw new Error("This photo is too large after compression. Please choose a smaller image.");
}

export function useImageUpload() {
  const { isDemoMode } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

  const upload = useCallback(
    async (file: File, path: string): Promise<string> => {
      if (!UPLOAD_PATH_RE.test(path)) {
        throw new Error("Upload path is invalid.");
      }
      if (!ALLOWED_INPUT_IMAGE_TYPES.has(file.type.toLowerCase())) {
        throw new Error("Only JPEG, PNG, WebP, or GIF uploads are supported.");
      }
      if (file.size > MAX_INPUT_BYTES) {
        throw new Error("Images must be 25MB or smaller before compression.");
      }
      setUploading(true);
      setProgress(0);
      try {
        const localOnly = isDemoMode || !isConfigured;
        const compressedFile = await compressToTarget(file, localOnly ? MAX_DEMO_IMAGE_BYTES : MAX_IMAGE_BYTES);
        if (localOnly) return await readDataUrl(compressedFile);
        const suffix = crypto.getRandomValues(new Uint32Array(2)).join("-");
        const safeName =
          compressedFile.name
            .replace(/[^a-zA-Z0-9._-]/g, "_")
            .replace(/_+/g, "_")
            .replace(/^\.+/, "")
            .slice(0, 120) || "image.webp";
        const fullPath = `${path}/${Date.now()}_${suffix}_${safeName}`;
        setProgress(50);
        const url = await uploadImage(compressedFile, fullPath);
        setProgress(100);
        return url;
      } finally {
        setUploading(false);
        setProgress(0);
      }
    },
    [isDemoMode]
  );

  const uploadMultiple = useCallback(
    async (files: File[], pathPrefix: string): Promise<string[]> => {
      setUploading(true);
      const urls: string[] = [];
      try {
        for (let i = 0; i < files.length; i++) {
          const url = await upload(files[i], pathPrefix);
          urls.push(url);
          setProgress(Math.round(((i + 1) / files.length) * 100));
        }
        return urls;
      } finally {
        setUploading(false);
        setProgress(0);
      }
    },
    [upload]
  );

  return { upload, uploadMultiple, uploading, progress };
}
