/**
 * "Blast" the visible page away from a point, and bring it back.
 *
 * Used by the collab mark (components/common/collab-mark.tsx): when the
 * summoned Sharingan starts turning, a genjutsu ripple expands from it;
 * as the ripple reaches each piece on screen, the piece bends and springs
 * back, then is thrown outward, spinning and fading. `restore()` plays it
 * all backwards.
 *
 * How pieces are picked: walk the page roots and take the largest blocks
 * that still read as one "thing" (a link, a paragraph, an image, a card)
 * and are on screen. Headings split into words by <SplitText> fly word by
 * word. Nothing is cloned or re-parented: each piece gets a Web Animation
 * composited on top of its own transform (`composite: "add"`), so React,
 * motion and GSAP state underneath are untouched, and `cancel()` leaves the
 * page exactly as it was.
 */

/** Tags always taken whole. */
const LEAF = new Set(["IMG", "SVG", "CANVAS", "IFRAME", "PICTURE", "VIDEO", "BUTTON", "A", "INPUT", "TEXTAREA", "SELECT", "P", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "LABEL", "FIELDSET"]);
/** Cap, so a busy screen can't stall the main thread. Anything left over is covered by the stage backdrop. */
const MAX_PIECES = 140;

/** Page regions to blast (the nav, the page, the footer, the scrollbar). */
const ROOTS = "header, main, footer, .kunai-track";

type Piece = { el: HTMLElement | SVGElement; dist: number; dx: number; dy: number; w: number };

function hasOwnText(el: Element) {
  for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent!.trim()) return true;
  return false;
}

function collect(exclude: Element, ox: number, oy: number): Piece[] {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const screen = vw * vh;
  const out: Piece[] = [];

  const take = (el: HTMLElement | SVGElement, r: DOMRect) => {
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    out.push({ el, dist: Math.hypot(cx - ox, cy - oy), dx: cx - ox, dy: cy - oy, w: r.width });
  };

  const visit = (el: Element) => {
    if (out.length >= MAX_PIECES) return;
    if (exclude.contains(el)) return;
    const holdsExcluded = el.contains(exclude);
    const r = el.getBoundingClientRect();

    // display: contents and friends have no box: look inside
    if (r.width === 0 && r.height === 0) {
      for (const c of el.children) visit(c);
      return;
    }
    if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) return;

    if (!holdsExcluded && (el instanceof HTMLElement || el instanceof SVGElement)) {
      const tag = el.tagName.toUpperCase();
      const words = el.querySelector("[data-word]");
      const area = r.width * r.height;
      const cs = getComputedStyle(el);
      const clips = cs.overflow !== "visible" || cs.overflowX !== "visible";
      const whole =
        el.hasAttribute("data-word") ||
        (!words &&
          (LEAF.has(tag) ||
            el.children.length === 0 ||
            hasOwnText(el) ||
            area < screen * 0.035 ||
            // a clipped card (image frame etc.): keep it in one piece
            (clips && area < screen * 0.25)));
      if (whole) {
        if (cs.visibility !== "hidden" && cs.display !== "none") take(el, r);
        return;
      }
    }
    for (const c of el.children) visit(c);
  };

  const roots = [...document.querySelectorAll(ROOTS)];
  roots.filter((r) => !roots.some((o) => o !== r && o.contains(r))).forEach(visit);
  return out;
}

/** Let pieces fly past the boxes that would clip them (the footer is overflow-hidden). */
function unclip(pieces: Piece[]) {
  const touched = new Map<HTMLElement, string>();
  for (const { el } of pieces) {
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      if (touched.has(a)) continue;
      const cs = getComputedStyle(a);
      if (cs.overflow === "visible" && cs.overflowX === "visible" && cs.overflowY === "visible") continue;
      touched.set(a, a.style.overflow);
      a.style.overflow = "visible";
    }
  }
  // …but not past the screen: pieces thrown off the edge would widen the
  // page, and a phone then zooms out to fit it (the whole stage jumps, and
  // the relayout + resize handlers froze the main thread for ~0.6s)
  const root = document.documentElement;
  const body = document.body;
  const was = [root.style.overflowX, body.style.overflowX];
  root.style.overflowX = "clip";
  body.style.overflowX = "clip";
  return () => {
    touched.forEach((v, a) => (a.style.overflow = v));
    [root.style.overflowX, body.style.overflowX] = was;
  };
}

/**
 * Speed of the genjutsu ripple (px per ms). The stage's ripple ring
 * (summon-stage.tsx) expands at this speed, and each piece starts bending
 * when the ring reaches it, so the two stay in sync.
 */
export const RIPPLE_PX_PER_MS = 1.6;

/** How long a piece bends and springs back as the ripple passes (ms), before it's thrown. */
const BEND_MS = 260;

export type Scatter = {
  /** Play the blast backwards; resolves when every piece is home. */
  restore: () => Promise<void>;
  /** Drop all animations at once (pieces snap home). */
  cancel: () => void;
};

/** Throw everything on screen away from (ox, oy). */
export function scatterPage(exclude: Element, ox: number, oy: number): Scatter {
  const pieces = collect(exclude, ox, oy);
  const reclip = unclip(pieces);
  const reach = Math.max(window.innerWidth, window.innerHeight);

  const anims = pieces.map(({ el, dist, dx, dy, w }, i) => {
    // direction away from the eye (random for anything sitting right on it)
    let ux = dx / (dist || 1);
    let uy = dy / (dist || 1);
    if (dist < 8) {
      const a = Math.random() * Math.PI * 2;
      ux = Math.cos(a);
      uy = Math.sin(a);
    }
    // seeded-ish jitter so neighbours don't fly in lockstep
    const j = (n: number) => (Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1;
    // the ripple pushes straight out from the eye; keep that before the throw angle is varied
    const wx = ux;
    const wy = uy;
    // scatter: bend each piece's path up to ~±40° off the straight line out
    {
      const turn = j(5) * 0.7;
      const c = Math.cos(turn);
      const s = Math.sin(turn);
      [ux, uy] = [ux * c - uy * s, ux * s + uy * c];
    }
    const throwPx = reach * (0.7 + Math.abs(j(1)) * 0.5);
    const side = j(2) * 0.35; // a little sideways drift
    const tx = (ux - uy * side) * throwPx;
    const ty = (uy + ux * side) * throwPx;
    // measured in collect(): reading it here, after the previous piece's
    // animation started, forced a style recalc per piece
    const small = w < 160;
    const rot = j(3) * (small ? 220 : 70);
    // starts when the ripple ring reaches it
    const delay = dist / RIPPLE_PX_PER_MS;
    const throwMs = 640 + Math.abs(j(4)) * 240;
    const duration = BEND_MS + throwMs;
    const at = (ms: number) => ms / duration;
    // bend: pushed out by the passing wave, warped (skew + stretch along the
    // wave), then it springs back past rest toward the eye…
    const push = 9 + Math.abs(j(6)) * 6;
    const skew = j(7) * 7;

    const keyframes: Keyframe[] = [
      { transform: "translate(0px, 0px) rotate(0deg) skew(0deg, 0deg) scale(1)", opacity: 1, easing: "cubic-bezier(0.3, 0.7, 0.4, 1)" },
      {
        transform: `translate(${wx * push}px, ${wy * push}px) rotate(0deg) skew(${skew}deg, ${-skew * 0.4}deg) scale(1.04)`,
        opacity: 1,
        offset: at(BEND_MS * 0.4),
        easing: "cubic-bezier(0.45, 0, 0.55, 1)",
      },
      {
        transform: `translate(${-wx * push * 0.5}px, ${-wy * push * 0.5}px) rotate(0deg) skew(${-skew * 0.5}deg, ${skew * 0.2}deg) scale(0.97)`,
        opacity: 1,
        offset: at(BEND_MS),
        // …and then it's thrown: fast off the mark, still accelerating as it leaves
        easing: "cubic-bezier(0.35, 0, 0.75, 0.35)",
      },
      { transform: `translate(${tx}px, ${ty}px) rotate(${rot}deg) skew(0deg, 0deg) scale(0.75)`, opacity: 0 },
    ];
    const timing: KeyframeAnimationOptions = { duration, delay, easing: "linear", fill: "both" };
    try {
      return el.animate(keyframes, { ...timing, composite: "add" });
    } catch {
      return el.animate(keyframes, timing);
    }
  });

  let done = false;
  const cancel = () => {
    if (done) return;
    done = true;
    anims.forEach((a) => a.cancel());
    reclip();
  };

  return {
    cancel,
    restore: async () => {
      anims.forEach((a) => {
        // come home a bit quicker and with a soft landing
        a.updatePlaybackRate(1.25);
        a.reverse();
      });
      await Promise.all(anims.map((a) => a.finished.catch(() => undefined)));
      cancel();
    },
  };
}
