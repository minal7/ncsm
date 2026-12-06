"use client";

import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";

type PreviewItem = {
  id: string;
  title: string;
  meta?: string;
  image?: string;
};

export function DiscoveryPreview({
  title,
  description,
  items,
  fallbackImage,
}: {
  title: string;
  description: string;
  items: PreviewItem[];
  fallbackImage: string;
}) {
  const { loading, setDemoMode } = useAuth();

  return (
    <section className="rounded-xl border border-border bg-surface p-4 md:p-6" aria-label={title}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="display-heading text-3xl sm:text-4xl">{title}</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-text-secondary">{description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={loading} onClick={() => setDemoMode(true)} className="action-primary px-4 text-sm">
            Explore the demo
          </button>
          <Link href="/signin" className="action-secondary px-4 text-sm">Join NCSM</Link>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {items.map(({ id, title: itemTitle, meta, image }) => (
          <article key={id} className="min-w-0 overflow-hidden rounded-lg border border-border bg-background">
            <img
              src={image || fallbackImage}
              alt=""
              loading="lazy"
              onError={(event) => {
                const img = event.currentTarget;
                if (img.getAttribute("src") !== fallbackImage) img.src = fallbackImage;
              }}
              className="aspect-[16/10] w-full bg-surface-hover object-cover"
            />
            <div className="p-3.5">
              <h3 className="text-sm leading-snug font-semibold text-text-primary">{itemTitle}</h3>
              {meta && <p className="mt-1 text-xs leading-snug text-text-secondary">{meta}</p>}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
