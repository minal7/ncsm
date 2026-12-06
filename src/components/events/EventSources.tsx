import { ExternalLink } from "lucide-react";
import type { EventSourceLink } from "@/lib/event-directory";

export function EventSources({ sources }: { sources?: EventSourceLink[] }) {
  if (!sources?.length) return null;
  return <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-text-secondary">
    {sources.map(source => <span key={source.name + source.url} className="inline-flex flex-wrap items-center gap-1">
      {source.creditUrl && <><a href={source.creditUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">Events from {source.name}</a> · </>}
      {source.url ? <a href={source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
        {source.creditUrl ? "Original listing" : source.name} <ExternalLink size={12} />
      </a> : source.name}
    </span>)}
  </div>;
}
