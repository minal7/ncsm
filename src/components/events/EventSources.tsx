import { ExternalLink } from "lucide-react";
import type { EventSourceLink } from "@/lib/event-directory";

const linkClass = "underline decoration-text-muted/50 underline-offset-2 hover:text-primary";

export function EventSources({ sources }: { sources?: EventSourceLink[] }) {
  if (!sources?.length) return null;
  return (
    <ul aria-label="Event sources" className="flex flex-wrap gap-x-4 gap-y-1 text-xs leading-5 text-text-muted">
      {sources.map((source) => (
        <li key={source.name + source.url} className="min-w-0 wrap-anywhere">
          {source.creditUrl && (
            <a href={source.creditUrl} target="_blank" rel="noreferrer" className={linkClass}>
              Events from {source.name}
            </a>
          )}
          {source.creditUrl && source.url && <span aria-hidden="true"> · </span>}
          {source.url ? (
            <a href={source.url} target="_blank" rel="noreferrer" className={linkClass}>
              {source.creditUrl ? "Original listing" : source.name}
              {"\u00a0"}<ExternalLink aria-hidden="true" className="inline-block size-3 align-[-1px]" />
            </a>
          ) : !source.creditUrl && source.name}
        </li>
      ))}
    </ul>
  );
}
