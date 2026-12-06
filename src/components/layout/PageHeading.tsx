import type { ReactNode } from "react";

export function PageHeading({
  title,
  description,
  actions,
  id,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  id?: string;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 sm:mb-7">
      <div className="min-w-0">
        <h1 id={id} className="text-[clamp(2.15rem,4.25vw,3.85rem)] leading-none font-black tracking-[-0.06em] text-text-primary">
          {title}
        </h1>
        {description && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-text-secondary sm:text-[1.05rem]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </header>
  );
}
