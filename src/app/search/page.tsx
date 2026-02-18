"use client";

import { Suspense } from "react";
import { SearchContent } from "./SearchContent";
import { Search } from "lucide-react";

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-4xl mx-auto text-center py-16">
          <Search className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30 animate-pulse" />
          <p className="text-text-muted text-sm">Loading search...</p>
        </div>
      }
    >
      <SearchContent />
    </Suspense>
  );
}
