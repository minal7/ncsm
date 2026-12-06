import Link from "next/link";
import { ArrowRight } from "lucide-react";
import Image from "next/image";

type DiscoveryTileProps = {
  href: string;
  title: string;
  description: string;
  image: string;
};

export function DiscoveryTile({ href, title, description, image }: DiscoveryTileProps) {
  return (
    <Link href={href} className="group block overflow-hidden rounded-lg border border-border bg-surface transition-colors hover:border-[var(--text-muted)]">
      <div className="relative aspect-[2.02] overflow-hidden">
        <Image
          src={image}
          alt=""
          fill
          sizes="(max-width: 767px) 92vw, 31vw"
          className="object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.025]"
        />
      </div>
      <div className="grid grid-cols-[1fr_auto] items-start gap-x-3 px-4 pt-3 pb-3.5 sm:px-5">
        <h3 className="text-lg leading-tight font-semibold tracking-tight sm:text-[1.65rem]">{title}</h3>
        <ArrowRight className="mt-0.5 size-5 transition-colors group-hover:text-[var(--engage-accent)] sm:size-6" aria-hidden="true" />
        <p className="col-span-2 text-sm leading-snug text-text-secondary sm:text-base">{description}</p>
      </div>
    </Link>
  );
}
