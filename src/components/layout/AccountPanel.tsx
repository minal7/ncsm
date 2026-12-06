import Image from "next/image";
import type { ReactNode } from "react";

export function AccountPanel({ children }: { children: ReactNode }) {
  return (
    <div className="public-frame flex min-h-[calc(100dvh-4rem)] items-start py-6 md:items-center md:py-12">
      <div className="mx-auto grid w-full max-w-[86rem] overflow-hidden rounded-xl border border-border bg-background md:min-h-[clamp(32rem,42vw,41rem)] md:grid-cols-[52%_48%]">
        <div className="relative aspect-[2.15] overflow-hidden border-b border-border md:aspect-auto md:border-r md:border-b-0">
          <Image
            src="/redesign/roadside.webp"
            alt=""
            fill
            preload
            sizes="(max-width: 767px) 96vw, 49vw"
            className="object-cover object-[72%_56%]"
          />
        </div>
        <section className="flex flex-col justify-center px-5 py-7 sm:px-10 sm:py-11 xl:px-16">
          <div className="max-w-xl">{children}</div>
        </section>
      </div>
    </div>
  );
}
