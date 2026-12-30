/**
 * Where the demo video sits in the page, seen from the projected view: the
 * opening the picture comes out of and goes back into. Used before the WebGL
 * scene is up (DemoVideo) and by the scene itself (hologram.tsx).
 */

export type Opening = {
  /** From the picture's resting centre, in the room's own pixels. */
  x: number;
  y: number;
  /** Size relative to the picture. */
  s: number;
  /** True when it matches the video's real place in the page, so the picture can leave it seamlessly. */
  flush: boolean;
};

export type Box = { x: number; y: number; w: number; h: number };

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** On an upright phone the whole room is turned 90° (globals.css). */
export const isTurned = (float: HTMLElement) => !!float.parentElement && getComputedStyle(float.parentElement).rotate === "90deg";

export function openingFor(float: HTMLElement, picture: HTMLElement, home: Box | null): Opening {
  const pw = picture.offsetWidth;
  const ph = picture.offsetHeight;
  if (!home?.w || !pw || isTurned(float)) return { x: 0, y: 0, s: 0.58, flush: false };
  const s = home.w / pw;
  const x = home.x + home.w / 2 - (float.offsetLeft + pw / 2);
  const y = home.y + home.h / 2 - (float.offsetTop + ph / 2);
  // a video as big as the projection, or mostly off screen, can't be the opening as it is
  const o = { x: clamp(x, -pw * 0.3, pw * 0.3), y: clamp(y, -ph * 0.3, ph * 0.3), s: clamp(s, 0.4, 0.72) };
  return { ...o, flush: o.x === x && o.y === y && o.s === s };
}

/** Moves the floating box so its picture is centred at x, y with size s, turned by rx, ry degrees. */
export function place(float: HTMLElement, picture: HTMLElement, x: number, y: number, s: number, rx = 0, ry = 0) {
  float.style.transformOrigin = `${picture.offsetWidth / 2}px ${picture.offsetHeight / 2}px`;
  float.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg) scale(${s.toFixed(4)})`;
}
