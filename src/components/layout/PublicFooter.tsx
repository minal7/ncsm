import Link from "next/link";
import { BrandMark } from "./BrandMark";

export function PublicFooter() {
  return (
    <footer className="public-frame">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-t border-border py-5">
        <BrandMark className="[&>span:last-child]:text-[1.3rem] [&>svg]:size-6" />
        <nav aria-label="About NCSM" className="flex gap-5 text-sm text-text-secondary sm:gap-8">
          <Link href="/about" className="hover:text-text-primary">About</Link>
          <Link href="/terms" className="hover:text-text-primary">Terms</Link>
          <Link href="/privacy" className="hover:text-text-primary">Privacy</Link>
        </nav>
      </div>
    </footer>
  );
}
