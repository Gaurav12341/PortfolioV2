/**
 * Navbar exits. `dissolveNav` wipes the pill away left → right while the
 * wiped edge sheds particles that drift up and to the right and fade, like
 * the nav turning to ash. Canvas 2D, ~250 particles, about two seconds;
 * the canvas is removed when the last particle dies.
 */

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const SWEEP_MS = 760;

type P = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  life: number;
  color: string;
  rot: number;
  vr: number;
  /** Radii (0–1) of an irregular 5–7 sided flake. */
  shape: number[];
};

const flake = () => Array.from({ length: 5 + ((Math.random() * 3) | 0) }, () => 0.55 + Math.random() * 0.45);

/** Strong ease-in-out (0.77, 0, 0.175, 1), approximated in closed form for the sweep. */
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function cancelNavMotion(nav: HTMLElement) {
  nav.getAnimations().forEach((a) => a.cancel());
  const stop = (nav as HTMLElement & { __dissolveStop?: () => void }).__dissolveStop;
  stop?.();
  nav.style.clipPath = "";
}

export function hideNavInstant(nav: HTMLElement) {
  nav.style.opacity = "0";
  nav.style.visibility = "hidden";
}

export function slideNavOut(nav: HTMLElement, reduce: boolean) {
  cancelNavMotion(nav);
  const anim = nav.animate(
    reduce
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [
          { opacity: 1, transform: "none" },
          { opacity: 0, transform: "translateY(calc(-100% - 24px))" },
        ],
    { duration: 250, easing: EASE_OUT },
  );
  anim.onfinish = () => hideNavInstant(nav);
}

export function showNav(nav: HTMLElement, reduce: boolean) {
  cancelNavMotion(nav);
  const wasHidden = nav.style.visibility === "hidden";
  nav.style.opacity = "";
  nav.style.visibility = "";
  if (!wasHidden) return;
  nav.animate(
    reduce
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [
          { opacity: 0, transform: "translateY(calc(-100% - 24px))" },
          { opacity: 1, transform: "none" },
        ],
    { duration: 280, easing: EASE_OUT },
  );
}

export function dissolveNav(nav: HTMLElement) {
  cancelNavMotion(nav);
  const rect = nav.getBoundingClientRect();
  if (rect.width === 0) return hideNavInstant(nav);

  const root = getComputedStyle(document.documentElement);
  const accent = root.getPropertyValue("--accent").trim() || "#ff3b5c";
  // dark ash: deep reds and charcoal, with the odd ember in the brand red
  const palette = ["#7f1d1d", "#991b1b", "#450a0a", "#450a0a", "#1c1917", "#292524", accent];

  const canvas = document.createElement("canvas");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = window.innerWidth;
  const ch = Math.ceil(rect.bottom + 120);
  canvas.width = Math.round(cw * dpr);
  canvas.height = Math.round(ch * dpr);
  Object.assign(canvas.style, {
    position: "fixed",
    left: "0",
    top: "0",
    width: `${cw}px`,
    height: `${ch}px`,
    pointerEvents: "none",
    zIndex: "49",
  });
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const r = rect.height / 2; // the pill's end radius
  const pad = 30; // keeps the shadow inside the clip until the wipe reaches it
  const parts: P[] = [];
  let edge = rect.left;
  let start = 0;
  let last = 0;
  let raf = 0;
  let swept = false;

  const insidePill = (x: number, y: number) => {
    const cy = rect.top + r;
    const cx = Math.min(Math.max(x, rect.left + r), rect.right - r);
    return Math.hypot(x - cx, y - cy) <= r;
  };

  const emit = (from: number, to: number) => {
    // ~1 particle per 34px² of pill swept
    const n = Math.round(((to - from) * rect.height) / 34);
    for (let i = 0; i < n; i++) {
      const x = from + Math.random() * (to - from);
      const y = rect.top + Math.random() * rect.height;
      if (!insidePill(x, y)) continue;
      parts.push({
        x,
        y,
        vx: 14 + Math.random() * 55,
        vy: -(10 + Math.random() * 45),
        size: 2 + Math.random() * 2.4,
        age: 0,
        life: 1.1 + Math.random() * 0.9,
        color: palette[(Math.random() * palette.length) | 0],
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 3,
        shape: flake(),
      });
    }
  };

  const stop = () => {
    cancelAnimationFrame(raf);
    canvas.remove();
    nav.style.clipPath = "";
    delete (nav as HTMLElement & { __dissolveStop?: () => void }).__dissolveStop;
  };
  (nav as HTMLElement & { __dissolveStop?: () => void }).__dissolveStop = stop;

  const frame = (now: number) => {
    if (!start) start = last = now;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (!swept) {
      const t = Math.min(1, (now - start) / SWEEP_MS);
      const next = rect.left + easeInOut(t) * rect.width;
      emit(edge, next);
      edge = next;
      const cut = edge - rect.left;
      nav.style.clipPath = `inset(-${pad}px -${pad}px -${pad}px ${t >= 1 ? rect.width + pad : cut}px)`;
      if (t >= 1) {
        swept = true;
        hideNavInstant(nav);
        nav.style.clipPath = "";
      }
    }

    ctx.clearRect(0, 0, cw, ch);
    for (const p of parts) {
      p.age += dt;
      // a little upward lift and sideways flutter, like ash in a draught
      p.vy -= 18 * dt;
      p.x += (p.vx + Math.sin((p.age + p.y) * 5) * 10) * dt;
      p.y += p.vy * dt;
      const k = p.age / p.life;
      if (k >= 1) continue;
      ctx.globalAlpha = 1 - k * k;
      ctx.fillStyle = p.color;
      p.rot += p.vr * dt;
      const s = p.size * (1 - k * 0.4) * 0.75;
      const n = p.shape.length;
      ctx.beginPath();
      for (let j = 0; j < n; j++) {
        const a = p.rot + (j / n) * Math.PI * 2;
        const rr = s * p.shape[j];
        if (j === 0) ctx.moveTo(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr);
        else ctx.lineTo(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
    }
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].age >= parts[i].life) parts.splice(i, 1);

    if (swept && parts.length === 0) {
      stop();
      return;
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}
