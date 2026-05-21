"use client";

import { useEffect, useRef, useState } from "react";
import type { Spot } from "@/types";

type LeafletMarker = {
  remove: () => void;
};

type LeafletMap = {
  remove: () => void;
  setView: (latlng: [number, number], zoom: number) => LeafletMap;
  fitBounds: (bounds: Array<[number, number]>, options?: { padding?: [number, number]; maxZoom?: number }) => LeafletMap;
};

type LeafletNamespace = {
  map: (el: HTMLElement, options?: Record<string, unknown>) => LeafletMap;
  tileLayer: (url: string, options?: Record<string, unknown>) => { addTo: (m: LeafletMap) => unknown };
  marker: (latlng: [number, number]) => {
    addTo: (m: LeafletMap) => LeafletMarker & {
      bindPopup: (html: string) => LeafletMarker;
    };
  };
};

declare global {
  interface Window {
    L?: LeafletNamespace;
    __leafletLoading?: Promise<void>;
  }
}

const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";

function loadLeaflet(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("SSR"));
  if (window.L) return Promise.resolve();
  if (window.__leafletLoading) return window.__leafletLoading;

  window.__leafletLoading = new Promise<void>((resolve, reject) => {
    // CSS
    if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = LEAFLET_CSS;
      document.head.appendChild(link);
    }
    // JS
    if (document.querySelector(`script[src="${LEAFLET_JS}"]`)) {
      const check = () => (window.L ? resolve() : setTimeout(check, 50));
      check();
      return;
    }
    const script = document.createElement("script");
    script.src = LEAFLET_JS;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Leaflet"));
    document.head.appendChild(script);
  });

  return window.__leafletLoading;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function popupHtml(spot: Spot): string {
  const title = escapeHtml(
    [spot.year, spot.make, spot.model].filter(Boolean).join(" ")
  );
  const spotter = escapeHtml(spot.spotterName);
  const when = spot.createdAt.toLocaleString();
  const href = escapeHtml(`/spotted/${spot.id}`);
  const cover = spot.images[0] || "";
  const img = cover
    ? `<img src="${escapeHtml(cover)}" alt="${title}" style="width:160px;height:100px;object-fit:cover;border-radius:8px;margin-bottom:6px;display:block;" />`
    : "";
  const loc = spot.locationLabel
    ? `<div style="font-size:11px;color:#666;">${escapeHtml(spot.locationLabel)}</div>`
    : "";
  return `<a href="${href}" style="text-decoration:none;color:inherit;font-family:system-ui,sans-serif;display:block;min-width:180px;">${img}<div style="font-weight:600;font-size:13px;">${title || "Unknown vehicle"}</div>${loc}<div style="font-size:11px;color:#888;margin-top:4px;">Spotted by ${spotter}</div><div style="font-size:11px;color:#888;">${escapeHtml(when)}</div><div style="font-size:11px;color:#0a84ff;margin-top:6px;">View details →</div></a>`;
}

export function SpottedMap({ spots }: { spots: Spot[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markersRef = useRef<LeafletMarker[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadLeaflet()
      .then(() => {
        if (cancelled) return;
        setReady(true);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!containerRef.current) return;
    if (typeof window === "undefined" || !window.L) return;
    const L = window.L;

    let map = mapRef.current;
    if (!map) {
      map = L.map(containerRef.current, {
        zoomControl: true,
        scrollWheelZoom: false,
      }).setView([20, 0], 2);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }).addTo(map);
      mapRef.current = map;
    }

    for (const marker of markersRef.current) {
      marker.remove();
    }
    markersRef.current = [];

    const valid = spots.filter(
      (s) =>
        s.coordinates &&
        Number.isFinite(s.coordinates.lat) &&
        Number.isFinite(s.coordinates.lng)
    );

    for (const spot of valid) {
      const marker = L.marker([spot.coordinates.lat, spot.coordinates.lng])
        .addTo(map)
        .bindPopup(popupHtml(spot));
      markersRef.current.push(marker);
    }

    if (valid.length === 1) {
      map.setView(
        [valid[0].coordinates.lat, valid[0].coordinates.lng],
        12
      );
    } else if (valid.length > 1) {
      const bounds = valid.map(
        (s) => [s.coordinates.lat, s.coordinates.lng] as [number, number]
      );
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
    }
  }, [ready, spots]);

  useEffect(() => {
    return () => {
      for (const marker of markersRef.current) {
        marker.remove();
      }
      markersRef.current = [];
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  return (
    <div className="relative w-full h-[420px] rounded-2xl overflow-hidden border border-border bg-surface">
      <div ref={containerRef} className="w-full h-full" />
      {!ready && !error && (
        <div className="absolute inset-0 flex items-center justify-center text-[13px] text-text-muted">
          Loading map…
        </div>
      )}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center text-[13px] text-danger px-4 text-center">
          {error}
        </div>
      )}
    </div>
  );
}
