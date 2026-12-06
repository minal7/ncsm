"use client";

import { useState } from "react";

type AvatarProps = {
  src?: string | null;
  name: string;
  className: string;
};

export function Avatar({ src, name, className }: AvatarProps) {
  const [loaded, setLoaded] = useState<string>();
  const [failed, setFailed] = useState<string>();
  return (
    <span role="img" aria-label={name} className={`relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-surface-hover text-xs font-medium text-text-secondary ${className}`}>
      {name.trim().charAt(0).toUpperCase() || "?"}
      {src && src !== failed && (
        <img
          src={src}
          alt=""
          onLoad={() => setLoaded(src)}
          onError={() => setFailed(src)}
          className={`absolute inset-0 size-full object-cover ${loaded === src ? "" : "opacity-0"}`}
        />
      )}
    </span>
  );
}
