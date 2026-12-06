import Image from "next/image";
import Link from "next/link";
import { discoveryLinks } from "@/lib/discovery-links";
import { DiscoveryTile } from "./DiscoveryTile";

export function WelcomeLanding({ onExplore, loading }: { onExplore: () => void; loading: boolean }) {
  return (
    <>
      <section className="relative isolate overflow-hidden" aria-labelledby="welcome-title">
        <div className="relative aspect-[1.8] md:absolute md:inset-y-0 md:right-0 md:-z-10 md:aspect-auto md:w-[77%] md:[mask-image:linear-gradient(to_right,transparent,black_36%)]">
          <Image
            src="/redesign/roadside.webp"
            alt=""
            fill
            preload
            sizes="(max-width: 767px) 100vw, 77vw"
            className="object-cover object-[62%_57%]"
          />
        </div>
        <div className="public-frame relative flex min-h-0 items-center pt-4 pb-7 md:min-h-[clamp(26rem,29.5vw,31rem)] md:py-9">
          <div className="md:pl-4">
            <h1 id="welcome-title" className="display-heading text-[clamp(3rem,10.4vw,4.4rem)] md:text-[clamp(4.4rem,7.15vw,7.25rem)]">
              <span className="block">Good roads.</span>
              <span className="block">Better company.</span>
            </h1>
            <p className="mt-3 max-w-[34rem] text-[1.02rem] leading-snug text-text-secondary md:mt-5 md:text-[clamp(1.13rem,1.65vw,1.55rem)]">
              Share your build, find local meets, and get to know the people behind the cars.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2.5 md:mt-7 md:gap-4">
              <Link href="/signin" className="action-primary px-4 py-2.5 text-sm sm:px-6 md:px-9 md:py-3.5 md:text-xl">
                Join NCSM
              </Link>
              <button type="button" disabled={loading} onClick={onExplore} className="action-secondary px-4 py-2.5 text-sm sm:px-6 md:px-7 md:py-3.5 md:text-xl">
                Explore the demo
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="public-frame pt-4 pb-7 md:pt-5 md:pb-8" aria-labelledby="discover-title">
        <h2 id="discover-title" className="display-heading mb-4 text-4xl md:mb-5 md:text-5xl lg:text-[3.65rem]">Find your people</h2>
        <div className="grid gap-3 sm:gap-4 md:grid-cols-3">
          {discoveryLinks.map((link) => <DiscoveryTile key={link.href} {...link} />)}
        </div>
      </section>
    </>
  );
}
