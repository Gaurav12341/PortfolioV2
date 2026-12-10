import type Lenis from "lenis";

/**
 * Module-level handle on the Lenis instance so nav links, back-to-top, etc.
 * can scroll smoothly without sitting inside the Lenis React context.
 * Null when Lenis is disabled (reduced motion).
 */
let lenis: Lenis | null = null;

export function setLenis(instance: Lenis | null) {
  lenis = instance;
}

export function getLenis() {
  return lenis;
}

/**
 * Scroll offset for section links. 0: each section lands flush with the top
 * edge (they carry their own top padding, so the floating nav covers none of
 * their content). A non-zero offset left a strip of the previous section showing.
 */
export const NAV_OFFSET = 0;

export function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function scrollToTarget(target: string | number) {
  if (typeof window === "undefined") return;
  const behavior: ScrollBehavior = prefersReducedMotion() ? "auto" : "smooth";

  markProgrammaticScroll();
  if (target === 0 || target === "#top") {
    if (lenis) lenis.scrollTo(0);
    else window.scrollTo({ top: 0, behavior });
    return;
  }

  const el =
    typeof target === "string" ? document.querySelector<HTMLElement>(target) : null;
  if (!el) return;

  if (lenis) {
    lenis.scrollTo(el, { offset: -NAV_OFFSET, onComplete: () => markProgrammaticScroll(0) });
  } else {
    const top = el.getBoundingClientRect().top + window.scrollY - NAV_OFFSET;
    window.scrollTo({ top, behavior });
  }
}

/* ── Scroll gate ─────────────────────────────────────────────────────────
 * Lets a pinned section hold the visitor at its end until its content has
 * fully played, so a fast flick can't skip it. Only user input is held:
 * nav links and the kunai scrollbar scroll straight through.
 */
export type ScrollGate = {
  /** Scroll position the visitor can't pass (from above) while closed. */
  end: () => number;
  /** True while the section still has content left to play. */
  closed: () => boolean;
};

let gate: ScrollGate | null = null;
let programmaticUntil = 0;

export function setScrollGate(g: ScrollGate | null) {
  gate = g;
}

/** Mark a scroll as ours (nav link, scrollbar), so the gate lets it through. */
export function markProgrammaticScroll(ms = 2500) {
  programmaticUntil = performance.now() + ms;
}

function isProgrammatic() {
  return performance.now() < programmaticUntil;
}

/**
 * Where the gate holds, given where the scroll is now (or is heading, with
 * Lenis): null when it's open, when the scroll is ours, or when the visitor
 * is already below it (e.g. came back up from further down the page).
 */
export function scrollGateAt(from: number): number | null {
  if (!gate || isProgrammatic() || !gate.closed()) return null;
  const end = gate.end();
  return from <= end + 1 ? end : null;
}

/**
 * Lenis `virtualScroll` filter: swallows wheel/touch input that would carry
 * the scroll past a closed gate, gliding to the gate instead.
 */
export function gateVirtualScroll({ deltaY, event }: { deltaY: number; event: WheelEvent | TouchEvent }) {
  if (deltaY <= 0 || !lenis) return true;
  const at = scrollGateAt(lenis.targetScroll);
  if (at === null || lenis.targetScroll + deltaY <= at) return true;
  if (event.cancelable) event.preventDefault();
  if (lenis.targetScroll < at - 0.5) lenis.scrollTo(at);
  return false;
}
