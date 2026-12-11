/**
 * The four-point star used as a separator. Drawn as SVG instead of the ✦
 * character, because the fonts load only their latin subset and ✦ then falls
 * back to whatever symbol font the system has (a box on some machines).
 * Sized in em and filled with currentColor, so it sits in text like a glyph.
 */
export function Sparkle({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className={`inline-block size-[0.85em] shrink-0 align-[-0.08em] ${className}`}
      fill="currentColor"
    >
      <path d="M8 0c.6 4.3 3.7 7.4 8 8-4.3.6-7.4 3.7-8 8-.6-4.3-3.7-7.4-8-8 4.3-.6 7.4-3.7 8-8Z" />
    </svg>
  );
}
