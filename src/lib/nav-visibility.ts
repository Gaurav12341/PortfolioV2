/**
 * Lets a section hide the fixed navbar for a moment (the Naruto scroll
 * sequence clears the stage once the hand sign starts). `dissolve` breaks the
 * pill into particles, and on the way back gathers it from them; `slide` just
 * slides it up or down.
 */
export type NavHideMode = "dissolve" | "slide";
export type NavVisibilityDetail = { hidden: boolean; mode: NavHideMode };

const EVENT = "nav-visibility";

export function setNavHidden(hidden: boolean, mode: NavHideMode = "slide") {
  window.dispatchEvent(new CustomEvent<NavVisibilityDetail>(EVENT, { detail: { hidden, mode } }));
}

export function onNavVisibility(fn: (d: NavVisibilityDetail) => void) {
  const handler = (e: Event) => fn((e as CustomEvent<NavVisibilityDetail>).detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
