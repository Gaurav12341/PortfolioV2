/**
 * Navbar exits and returns.
 *
 * `dissolveNav` wipes the pill away left → right while the wiped edge sheds
 * particles that drift up and fade, like the nav turning to ash.
 * `assembleNav` is that played backwards: particles gather out of the air,
 * land on the pill, and the nav fills in right → left behind them.
 *
 * Canvas 2D, ~250 particles; the canvas is removed when the last one dies.
 * Both start from wherever the wipe currently is, so changing scroll direction
 * halfway never makes the nav jump.
 */

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const SWEEP_MS = 760;
/** Assemble: the particles get a head start (s), then the nav fills in behind them (ms). */
const GATHER_S = 0.55;
const FILL_MS = 640;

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

type NavEl = HTMLElement & {
  __dissolveStop?: () => void;
  /** Share of the pill that is wiped away, from the left: 0 whole, 1 gone. */
  __gone?: number;
};

const flake = () => Array.from({ length: 5 + ((Math.random() * 3) | 0) }, () => 0.55 + Math.random() * 0.45);

/** Strong ease-in-out (0.77, 0, 0.175, 1), approximated in closed form for the sweep. */
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function cancelNavMotion(nav: NavEl) {
  nav.getAnimations().forEach((a) => a.cancel());
  nav.__dissolveStop?.();
  nav.style.clipPath = "";
}

export function hideNavInstant(nav: NavEl) {
  nav.style.opacity = "0";
  nav.style.visibility = "hidden";
  nav.__gone = 1;
}

function unhide(nav: NavEl) {
  nav.style.opacity = "";
  nav.style.visibility = "";
  nav.__gone = 0;
}

export function slideNavOut(nav: NavEl, reduce: boolean) {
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

export function showNav(nav: NavEl, reduce: boolean) {
  cancelNavMotion(nav);
  const wasHidden = nav.style.visibility === "hidden";
  unhide(nav);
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

/** Canvas over the nav plus the shared bits both directions need. Null when the nav isn't laid out. */
function openStage(nav: NavEl) {
  const rect = nav.getBoundingClientRect();
  if (rect.width === 0) return null;

  const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#ff3b5c";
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

  return {
    rect,
    canvas,
    clear: () => ctx.clearRect(0, 0, cw, ch),
    color: () => palette[(Math.random() * palette.length) | 0],
    /** Random points on the pill between two x positions, ~1 per 34px². */
    pointsBetween(from: number, to: number) {
      const out: { x: number; y: number }[] = [];
      const n = Math.round(((to - from) * rect.height) / 34);
      for (let i = 0; i < n; i++) {
        const x = from + Math.random() * (to - from);
        const y = rect.top + Math.random() * rect.height;
        const cx = Math.min(Math.max(x, rect.left + r), rect.right - r);
        if (Math.hypot(x - cx, y - (rect.top + r)) <= r) out.push({ x, y });
      }
      return out;
    },
    /** Hide everything left of `gone` (0–1 of the width). */
    wipe(gone: number) {
      nav.__gone = gone;
      const left = gone <= 0 ? -pad : gone >= 1 ? rect.width + pad : gone * rect.width;
      nav.style.clipPath = `inset(-${pad}px -${pad}px -${pad}px ${left}px)`;
    },
    drawFlake(x: number, y: number, s: number, rot: number, shape: number[], color: string, alpha: number) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      const n = shape.length;
      ctx.beginPath();
      for (let j = 0; j < n; j++) {
        const a = rot + (j / n) * Math.PI * 2;
        const rr = s * shape[j];
        if (j === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
    },
  };
}

/** Runs `frame(elapsed s, dt s)` until it returns true, then cleans up. Cancelling keeps the wipe where it was. */
function run(nav: NavEl, canvas: HTMLCanvasElement, frame: (t: number, dt: number) => boolean) {
  let raf = 0;
  let start = 0;
  let last = 0;
  const stop = () => {
    cancelAnimationFrame(raf);
    canvas.remove();
    nav.style.clipPath = "";
    delete nav.__dissolveStop;
  };
  nav.__dissolveStop = stop;
  const loop = (now: number) => {
    if (!start) start = last = now;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (frame((now - start) / 1000, dt)) stop();
    else raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}

export function dissolveNav(nav: NavEl) {
  const from = nav.__gone ?? 0;
  cancelNavMotion(nav);
  if (from >= 1) return hideNavInstant(nav);
  const s = openStage(nav);
  if (!s) return hideNavInstant(nav);
  const { rect } = s;
  s.wipe(from);

  const parts: P[] = [];
  const sweepS = (SWEEP_MS / 1000) * Math.max(0.35, 1 - from);
  let edge = from;
  let swept = false;

  run(nav, s.canvas, (t, dt) => {
    if (!swept) {
      const k = Math.min(1, t / sweepS);
      const next = from + (1 - from) * easeInOut(k);
      for (const { x, y } of s.pointsBetween(rect.left + edge * rect.width, rect.left + next * rect.width)) {
        parts.push({
          x,
          y,
          vx: 14 + Math.random() * 55,
          vy: -(10 + Math.random() * 45),
          size: 2 + Math.random() * 2.4,
          age: 0,
          life: 1.1 + Math.random() * 0.9,
          color: s.color(),
          rot: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 3,
          shape: flake(),
        });
      }
      edge = next;
      s.wipe(edge);
      if (k >= 1) {
        swept = true;
        hideNavInstant(nav);
        nav.style.clipPath = "";
      }
    }

    s.clear();
    for (const p of parts) {
      p.age += dt;
      // a little upward lift and sideways flutter, like ash in a draught
      p.vy -= 18 * dt;
      p.x += (p.vx + Math.sin((p.age + p.y) * 5) * 10) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      const k = p.age / p.life;
      if (k < 1) s.drawFlake(p.x, p.y, p.size * (1 - k * 0.4) * 0.75, p.rot, p.shape, p.color, 1 - k * k);
    }
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].age >= parts[i].life) parts.splice(i, 1);
    return swept && parts.length === 0;
  });
}

export function assembleNav(nav: NavEl) {
  const from = nav.__gone ?? 0;
  cancelNavMotion(nav);
  unhide(nav);
  if (from <= 0) return;
  const s = openStage(nav);
  if (!s) return;
  const { rect } = s;
  s.wipe(from);

  /* Every particle knows its spot on the pill and when the fill reaches it, so
     it lands exactly as that bit of the nav appears. */
  const fillS = (FILL_MS / 1000) * Math.max(0.35, from);
  const goneAt = (t: number) => from * (1 - easeInOut(Math.min(1, Math.max(0, (t - GATHER_S) / fillS))));
  type In = { tx: number; ty: number; dx: number; dy: number; lands: number; life: number; size: number; color: string; rot: number; vr: number; shape: number[] };
  const parts: In[] = [];
  const STEPS = 48;
  for (let i = 0; i < STEPS; i++) {
    const t0 = GATHER_S + (i / STEPS) * fillS;
    const t1 = GATHER_S + ((i + 1) / STEPS) * fillS;
    for (const { x, y } of s.pointsBetween(rect.left + goneAt(t1) * rect.width, rect.left + goneAt(t0) * rect.width)) {
      parts.push({
        tx: x,
        ty: y,
        // out of a loose cloud, up and to the right: where the ash drifted off to
        dx: 20 + Math.random() * 110,
        dy: -60 + Math.random() * 150,
        lands: t0,
        life: Math.min(t0, 0.5 + Math.random() * 0.45),
        size: 2 + Math.random() * 2.4,
        color: s.color(),
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 6,
        shape: flake(),
      });
    }
  }

  const endS = GATHER_S + fillS;
  run(nav, s.canvas, (t) => {
    s.wipe(goneAt(t));
    s.clear();
    for (const p of parts) {
      const left = (p.lands - t) / p.life; // 1 → 0 over the flight
      if (left >= 1 || left < -0.12) continue;
      const u = Math.pow(Math.max(0, left), 1.7); // fast at first, settling into place
      s.drawFlake(
        p.tx + p.dx * u + Math.sin((t + p.ty) * 5) * 8 * u,
        p.ty + p.dy * u,
        p.size * (0.45 + 0.35 * (1 - u)),
        p.rot + p.vr * u,
        p.shape,
        p.color,
        Math.min(1, (1 - left) * 2.2) * (left < 0 ? 1 + left / 0.12 : 1),
      );
    }
    return t >= endS + 0.12;
  });
}
