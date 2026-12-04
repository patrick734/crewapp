import { SITE } from "@/config/site";

/**
 * The Calls mark: three rising bars with an arrow on the tallest (teal), crossing a dashed strike line (pink). Drawn on a
 * 64 grid.
 */
export const BARS = "M8 42h10v14H8zM24 32h10v24H24zM40 16h10v40H40zM45 4l9 11H36z";
export const STRIKE = "M4 25h8v4H4zM16 25h8v4h-8zM28 25h8v4h-8zM54 25h6v4h-6z";

export function LogoMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" style={glow ? { filter: "drop-shadow(0 0 10px rgba(45,212,191,0.45))" } : undefined}>
      <path d={BARS} fill="#2DD4BF" />
      <path d={STRIKE} fill="#F472B6" />
    </svg>
  );
}

/** The brand name as a logo, in teal. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-semibold tracking-tight text-gold ${className}`}>{SITE.brand.name}</span>;
}
