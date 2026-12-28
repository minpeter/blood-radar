import type { ReactNode } from "react";

interface MastheadProps {
  title: string;
  /** Short statement of what the page is; reads as the first line of the intro. */
  lead: string;
  children: ReactNode;
  meta?: ReactNode;
}

/** Shared page opening: title on the ledger column, intro on the plate column. */
export function Masthead({ title, lead, children, meta }: MastheadProps) {
  return (
    <div className="axis items-start gap-y-5 pt-10 pb-9 sm:pt-16 sm:pb-12">
      <h1 className="blood-display page-title -ml-[0.05em] text-ink">
        {title}
      </h1>
      <div className="max-w-[30rem] text-[15px] leading-[1.5] text-pretty text-ink-2 lg:pt-1">
        <p className="font-medium text-balance text-ink">{lead}</p>
        <p>{children}</p>
        {meta && <p className="mt-2 text-[13px] text-ink-3 tabular-nums">{meta}</p>}
      </div>
    </div>
  );
}
