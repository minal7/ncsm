import Link from "next/link";
import { CarFront } from "lucide-react";

export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <Link href="/" aria-label="NCSM home" className={`inline-flex shrink-0 items-center gap-3 text-inherit ${className}`}>
      <CarFront aria-hidden="true" className="size-7 sm:size-8" strokeWidth={1.9} />
      <span aria-hidden="true" className="hidden h-5 w-px bg-current opacity-30 sm:block" />
      <span className="text-[1.4rem] leading-none font-black tracking-[-0.065em] sm:text-[1.8rem]">NCSM</span>
    </Link>
  );
}
