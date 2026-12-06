import Link from "next/link";
import { discoveryLinks } from "@/lib/discovery-links";
import { BrandMark } from "./BrandMark";

export function PublicHeader({ accountPage = false, pathname }: { accountPage?: boolean; pathname: string }) {
  return (
    <header className="public-chrome border-b border-border">
      <div className="public-frame grid min-h-16 grid-cols-[1fr_auto] items-center gap-x-4 md:grid-cols-[1fr_auto_1fr]">
        <BrandMark />
        {!accountPage && (
          <nav aria-label="Discover NCSM" className="order-last col-span-2 -mx-4 flex min-h-10 items-center justify-center gap-7 border-t border-border text-sm font-medium sm:-mx-6 md:order-none md:col-span-1 md:mx-0 md:border-t-0 md:gap-9 md:text-base">
            {discoveryLinks.map(({ href, title }) => {
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={active ? "text-[var(--engage-accent)]" : "text-text-secondary transition-colors hover:text-text-primary"}
                >
                  {title}
                </Link>
              );
            })}
          </nav>
        )}
        <div className="flex min-h-14 items-center justify-end gap-3 text-sm font-semibold sm:gap-5 md:col-start-3 md:min-h-0">
          {accountPage ? (
            <Link className="action-primary px-3.5 py-2.5" href="/events">Explore events</Link>
          ) : (
            <>
              <Link className="whitespace-nowrap text-text-secondary hover:text-text-primary" href="/signin">Log in</Link>
              <Link className="action-primary whitespace-nowrap px-3.5 py-2.5 sm:px-5" href="/signin">Join NCSM</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
