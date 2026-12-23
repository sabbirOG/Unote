import type { ReactNode } from "react";

/**
 * One centred panel, like the homepage hero, at the same size for every account page.
 * Fields use the paper colour, which turns near-white here so they stand out on the yellow.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="container-page pt-6">
      <div className="panel flex flex-col px-5 pt-12 [--color-paper:#fffdf8] lg:min-h-[50.5rem]">
        {children}
        <svg viewBox="0 0 1000 135" className="mx-auto mt-12 block w-[94%] max-w-5xl" aria-hidden="true">
          <text x="0" y="146" textLength="1000" lengthAdjust="spacingAndGlyphs" fontSize="180" fontWeight="800" letterSpacing="-6" fill="var(--color-honey)">
            Notes<tspan fill="#f59300">for</tspan>Notes
          </text>
        </svg>
      </div>
    </div>
  );
}
