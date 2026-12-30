"use client";

import { useEffect, useRef } from "react";

/* ──────────────────────────────────────────────────────────────────────────
   SystemGraph: the hero's live "distributed system" background.

   A 2D canvas of my own systems: one request enters through the web app and
   gateway, then a router splits it into two of them (clinical alerts, the
   RAG assistant). Requests (red dots) travel out from the client; each one
   that arrives comes back as a response (hollow ring) the same way.
   Nodes drift a few px; on desktop the cursor bends nearby edges, lights the
   nearest node, and hovering a node shows a short card about it.

   Performance rules (PHASES.md §0):
   - drawn at devicePixelRatio (capped at 2)
   - rAF loop pauses when off-screen (IntersectionObserver) and when the tab
     is hidden; mobile is capped at 30 fps
   - prefers-reduced-motion → one static frame, no loop
   - colours come from the CSS theme tokens and update on theme change
   ────────────────────────────────────────────────────────────────────────── */

/**
 * `branch: "ai"` marks the RAG side of the fork. `note` is the hover card
 * (desktop); `caption` is a small lane title drawn under the node.
 */
type NodeDef = {
  id: string;
  x: number;
  y: number;
  label?: string;
  note?: string;
  branch?: "ai";
  fork?: boolean;
  caption?: string;
  /** A client: requests leave from here and their responses come back to it. */
  start?: boolean;
};
type RouteDef = { path: string[]; weight: number };
/** Small mono text on an edge (the fork's two branches, protocols). */
type EdgeLabel = { from: string; to: string; text: string; dx: number; dy: number; align: CanvasTextAlign; accent?: boolean };
type Layout = {
  nodes: NodeDef[];
  edges: [string, string][];
  routes: RouteDef[];
  dashed?: string[];
  labels?: EdgeLabel[];
  /** Optional curvature per edge ("a>b"); links are straight otherwise. */
  bends?: Record<string, number>;
};

/**
 * Desktop: a loose web of my own systems (scattered nodes, straight links,
 * ambient dots). A request comes in across the top (web app → gateway →
 * auth) and the router splits it: events go down the right edge through the
 * clinical-alert pipeline; questions go into the RAG assistant, which winds
 * back along the bottom. Every node and link sits above, right of, or below
 * the hero text, chips and buttons.
 */
const DESKTOP: Layout = {
  nodes: [
    // the request
    { id: "web", x: 0.3, y: 0.08, label: "client · react", start: true, note: "React / Redux / TypeScript web app. Every request starts here, and every response comes back here." },
    { id: "gw", x: 0.47, y: 0.15, label: "api-gateway · .net 8", note: "One of the 4 services I own. Routes every request." },
    { id: "redis", x: 0.56, y: 0.03, label: "redis cache", note: "Caching behind .NET REST and GraphQL: a 50K-record dashboard went from 20s to under 3s." },
    { id: "auth", x: 0.66, y: 0.17, label: "auth · keycloak sso", note: "Keycloak SSO, rebuilt as an automated .NET workflow. Shipped with zero known release defects." },
    { id: "prom", x: 0.79, y: 0.05, label: "prometheus", note: "Brought 5+ microservices under Prometheus monitoring, and handled their incidents." },
    { id: "router", x: 0.88, y: 0.2, label: "router", fork: true, note: "Where this map splits into two of my systems: events go to clinical alerts, questions go to the RAG assistant." },
    // clinical alerts
    { id: "kafka", x: 0.965, y: 0.31, label: "kafka", note: "The platform's 15+ services talk over Kafka topics." },
    { id: "rules", x: 0.925, y: 0.42, label: "rules-engine", note: "Decides what alert each event means. I work on it alongside the services I own." },
    { id: "notifier", x: 0.965, y: 0.53, label: "notifier", note: "Clinical Notifications, one of the 4 services I own. Retries and queue diagnostics: ~40% fewer failed or stuck deliveries." },
    { id: "signalr", x: 0.925, y: 0.64, label: "signalr", note: "Real-time push to connected clients, within 3 seconds worst case." },
    { id: "alert", x: 0.945, y: 0.76, label: "alert · web + mobile", caption: "clinical alerts", note: "Lands on web and mobile. Zero-downtime updates keep it live during releases." },
    // RAG assistant
    { id: "rag", x: 0.8, y: 0.48, label: "rag-api · fastapi", branch: "ai", note: "Production RAG used by 150+ field engineers, under 5 s end to end." },
    { id: "search", x: 0.67, y: 0.6, label: "hybrid search", branch: "ai", note: "Vector + keyword search, merged. In SupportRAG: Qdrant + BM25 with an access filter, ~79 ms." },
    { id: "writer", x: 0.77, y: 0.72, label: "writer · llm", branch: "ai", note: "The LLM drafts the answer with a citation for every point." },
    { id: "ollama", x: 0.85, y: 0.89, label: "ollama · on-prem", branch: "ai", note: "The air-gapped variant: local 7B–32B models on hospital hardware, no internet needed." },
    { id: "claim", x: 0.71, y: 0.9, label: "claim-check", branch: "ai", note: "Every claim is checked against its source passage before it's shown." },
    { id: "guard", x: 0.55, y: 0.87, label: "guardrails", branch: "ai", note: "Secrets masked and destructive commands flagged before anything reaches the user." },
    { id: "answer", x: 0.37, y: 0.94, label: "cited answer", branch: "ai", caption: "rag assistant", note: "An answer with its sources, or “No documented fix found.”" },
    // ambient (sits behind the text, mostly masked)
    { id: "a2", x: 0.14, y: 0.05 },
    { id: "a4", x: 0.2, y: 0.97 },
    { id: "a5", x: 1, y: 0.71 },
  ],
  edges: [
    ["web", "gw"],
    ["gw", "redis"],
    ["prom", "auth"],
    ["prom", "router"],
    ["gw", "auth"],
    ["auth", "router"],
    ["router", "kafka"],
    ["kafka", "rules"],
    ["rules", "notifier"],
    ["notifier", "signalr"],
    ["signalr", "alert"],
    ["router", "rag"],
    ["rag", "search"],
    ["rag", "writer"],
    ["search", "writer"],
    ["writer", "ollama"],
    ["writer", "claim"],
    ["claim", "guard"],
    ["guard", "answer"],
    // ambient
    ["a2", "web"],
    ["answer", "a4"],
    ["alert", "a5"],
  ],
  dashed: ["writer>ollama"],
  labels: [
    { from: "router", to: "kafka", text: "events", dx: 10, dy: -8, align: "left", accent: true },
    { from: "router", to: "rag", text: "questions", dx: 10, dy: 0, align: "left", accent: true },
    { from: "rules", to: "notifier", text: "grpc", dx: 10, dy: 6, align: "left" },
    { from: "writer", to: "ollama", text: "air-gapped", dx: 10, dy: -8, align: "left" },
  ],
  routes: [
    { path: ["web", "gw", "auth", "router", "kafka", "rules", "notifier", "signalr", "alert"], weight: 4 },
    { path: ["web", "gw", "auth", "router", "rag", "search", "writer", "claim", "guard", "answer"], weight: 4 },
    { path: ["web", "gw", "redis"], weight: 2 },
    { path: ["web", "gw", "auth", "router", "rag", "writer", "ollama"], weight: 1 },
  ],
};

/**
 * Mobile: the two systems as two straight rows, so the text column in the
 * middle stays clear. Top band (under the nav): clinical alerts. Bottom band
 * (under the proof chips): the RAG assistant. y is relative to the padded
 * box (see build()).
 */
const MOBILE: Layout = {
  nodes: [
    { id: "gw", x: 0.08, y: 0, label: "api-gw", start: true },
    { id: "kafka", x: 0.35, y: 0, label: "kafka" },
    { id: "rules", x: 0.64, y: 0, label: "rules" },
    { id: "alert", x: 0.92, y: 0, label: "alert", caption: "clinical alerts" },
    { id: "q", x: 0.08, y: 1, label: "question", branch: "ai", start: true },
    { id: "search", x: 0.37, y: 1, label: "search", branch: "ai" },
    { id: "writer", x: 0.65, y: 1, label: "llm", branch: "ai" },
    { id: "answer", x: 0.92, y: 1, label: "answer", branch: "ai", caption: "rag assistant" },
  ],
  edges: [
    ["gw", "kafka"],
    ["kafka", "rules"],
    ["rules", "alert"],
    ["q", "search"],
    ["search", "writer"],
    ["writer", "answer"],
  ],
  routes: [
    { path: ["gw", "kafka", "rules", "alert"], weight: 3 },
    { path: ["q", "search", "writer", "answer"], weight: 3 },
  ],
};

/**
 * Below this the two-row layout is used: between phone and laptop widths the
 * full map has no room beside the name, and its nodes landed on each other.
 */
const MOBILE_BREAKPOINT = 1200;
const MAX_PACKETS = 14;

type RNode = NodeDef & {
  bx: number; // base position (px)
  by: number;
  x0: number; // current position (px)
  y0: number;
  phase: number;
  amp: number;
  freq: number;
  hover: number; // 0..1
  pulse: number; // 0..1, flashes when a packet arrives
  w: number; // pill width (labelled nodes)
};
type REdge = { a: RNode; b: RNode; cx: number; cy: number; heat: number; bend: number };

/** `res`: a response, travelling the request's route backwards to the client. */
type Packet = { route: RNode[]; seg: number; t: number; speed: number; delay: number; res?: boolean };

export default function SystemGraph({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    let w = 0;
    let h = 0;
    let mobile = false;
    let layout: Layout = DESKTOP;
    let nodes: RNode[] = [];
    let byId = new Map<string, RNode>();
    let edges: REdge[] = [];
    let edgeByKey = new Map<string, REdge>();
    let packets: Packet[] = [];
    let routeBag: RNode[][] = [];

    const colors = { text: "#141216", accent: "#e11d48", bg: "#f3e9e6" };
    let mono = "ui-monospace, monospace";
    let sans = "system-ui, sans-serif";
    const readTheme = () => {
      const cs = getComputedStyle(document.documentElement);
      colors.text = cs.getPropertyValue("--text").trim() || colors.text;
      colors.accent = cs.getPropertyValue("--accent").trim() || colors.accent;
      colors.bg = cs.getPropertyValue("--bg").trim() || colors.bg;
      mono = cs.getPropertyValue("--font-brand-mono").trim() || mono;
      sans = getComputedStyle(document.body).fontFamily || sans;
    };

    const pointer = { x: 0, y: 0, active: false };

    /* ── build / resize ───────────────────────────────────────────────── */
    const labelFont = () => `500 ${mobile ? 10 : 10.5}px ${mono}`;

    const build = () => {
      const rect = canvas.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const nextMobile = w < MOBILE_BREAKPOINT;
      const layoutChanged = nextMobile !== mobile || nodes.length === 0;
      mobile = nextMobile;
      layout = mobile ? MOBILE : DESKTOP;

      const padX = mobile ? 20 : 56;
      const padTop = mobile ? 94 : 96; // clear the nav
      const padBottom = mobile ? 28 : 56;
      ctx.font = labelFont();

      const prev = byId;
      nodes = layout.nodes.map((n, i) => {
        const old = prev.get(n.id);
        const bx = padX + n.x * (w - padX * 2);
        const by = padTop + n.y * (h - padTop - padBottom);
        return {
          ...n,
          bx,
          by,
          x0: bx,
          y0: by,
          phase: old?.phase ?? i * 1.7,
          amp: old?.amp ?? 2.5 + ((i * 37) % 30) / 10, // 2.5 – 5.5 px
          freq: old?.freq ?? 0.25 + ((i * 13) % 10) / 40,
          hover: 0,
          pulse: 0,
          w: n.label ? ctx.measureText(n.label).width + 16 : 0,
        };
      });
      if (!mobile) keepOffText(rect);
      byId = new Map(nodes.map((n) => [n.id, n]));
      edges = layout.edges.filter(([a, b]) => byId.has(a) && byId.has(b)).map(([a, b]) => ({
        a: byId.get(a)!,
        b: byId.get(b)!,
        cx: 0,
        cy: 0,
        heat: 0,
        bend: layout.bends?.[`${a}>${b}`] ?? 0,
      }));
      edgeByKey = new Map(edges.map((e) => [`${e.a.id}>${e.b.id}`, e]));

      // Weighted bag of routes to sample from.
      routeBag = [];
      layout.routes.forEach((r) => {
        const path = visiblePrefix(r.path);
        if (path.length < 2) return;
        for (let i = 0; i < r.weight; i++) routeBag.push(path);
      });

      if (layoutChanged) packets = [];
      else
        packets = packets
          .map((p) => ({ ...p, route: visiblePrefix(p.route.map((n) => n.id)) }))
          .filter((p) => p.seg < p.route.length - 1);
    };

    /** A route up to its first node that keepOffText() dropped. */
    const visiblePrefix = (ids: string[]) => {
      const out: RNode[] = [];
      for (const id of ids) {
        const n = byId.get(id);
        if (!n) break;
        out.push(n);
      }
      return out;
    };

    /**
     * The fractions above suit a typical laptop, but the hero text sits
     * differently on short or very wide screens. Measure the real text,
     * buttons and chips, and move any pill that would land on them just
     * below (or above) them; if there's no room, leave that node out.
     */
    const keepOffText = (canvasRect: DOMRect) => {
      const content = canvas.parentElement?.querySelector(".container-page");
      if (!content) return;
      const boxes: { l: number; t: number; r: number; b: number }[] = [];
      content.querySelectorAll("*").forEach((el) => {
        if (el.children.length > 0 && el.tagName !== "A" && el.tagName !== "BUTTON" && el.tagName !== "LI") return;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return;
        const m = 14; // chip / button padding + drift
        boxes.push({ l: r.left - canvasRect.left - m, t: r.top - canvasRect.top - m, r: r.right - canvasRect.left + m, b: r.bottom - canvasRect.top + m });
      });
      const hits = (n: RNode, y: number) =>
        boxes.find((b) => n.bx + n.w / 2 > b.l && n.bx - n.w / 2 < b.r && y + 10 > b.t && y - 10 < b.b);
      nodes = nodes.filter((n) => {
        if (!n.label) return true; // ambient dots may sit behind the text (it's masked there)
        let hit = hits(n, n.by);
        if (!hit) return true;
        // try just below, then just above, whatever it hit
        for (const y of [hit.b + 12, hit.t - 12]) {
          if (y < 70 || y > h - 14) continue;
          hit = hits(n, y);
          if (!hit) {
            n.by = n.y0 = y;
            return true;
          }
        }
        return false;
      });
    };

    const edgeFor = (a: RNode, b: RNode): { e: REdge; reversed: boolean } | null => {
      const fwd = edgeByKey.get(`${a.id}>${b.id}`);
      if (fwd) return { e: fwd, reversed: false };
      const rev = edgeByKey.get(`${b.id}>${a.id}`);
      return rev ? { e: rev, reversed: true } : null;
    };

    /* ── simulation ───────────────────────────────────────────────────── */
    const spawn = (route?: RNode[], delay = 0) => {
      if (packets.length >= MAX_PACKETS || routeBag.length === 0) return;
      const r = route ?? routeBag[Math.floor(Math.random() * routeBag.length)];
      packets.push({
        route: r,
        seg: 0,
        t: 0,
        speed: (mobile ? 90 : 130) * (0.85 + Math.random() * 0.3),
        delay,
      });
    };

    let tip: RNode | null = null;
    /** Last hovered node, kept while the card fades out. */
    let tipNode: RNode | null = null;
    let tipAlpha = 0;

    let spawnTimer = 0;
    let burstTimer = 3;

    const update = (time: number, dt: number) => {
      // Node drift + hover
      let nearest: RNode | null = null;
      let nearestD = mobile ? 0 : 110;
      for (const n of nodes) {
        const amp = mobile ? n.amp * 0.4 : n.amp; // phones: keep the rows straight
        n.x0 = n.bx + Math.sin(time * n.freq + n.phase) * amp;
        n.y0 = n.by + Math.cos(time * n.freq * 0.8 + n.phase) * amp;
        if (pointer.active) {
          const d = Math.hypot(pointer.x - n.x0, pointer.y - n.y0);
          if (d < nearestD) {
            nearestD = d;
            nearest = n;
          }
        }
      }
      // Hover card: the pill under the pointer (a little forgiving)
      tip = null;
      if (pointer.active && !mobile) {
        for (const n of nodes) {
          if (n.note && Math.abs(pointer.x - n.x0) <= n.w / 2 + 8 && Math.abs(pointer.y - n.y0) <= 18) tip = n;
        }
      }
      if (tip) tipNode = tip;
      tipAlpha += ((tip ? 1 : 0) - tipAlpha) * Math.min(1, dt * 12);
      for (const n of nodes) {
        const target = n === nearest ? 1 : 0;
        n.hover += (target - n.hover) * Math.min(1, dt * 10);
        n.pulse = Math.max(0, n.pulse - dt * 1.6);
      }

      // Edge control points: bend gently toward a nearby cursor
      const R = 170;
      for (const e of edges) {
        // control point: the midpoint pushed sideways by the edge's bend
        const mx = (e.a.x0 + e.b.x0) / 2 - (e.b.y0 - e.a.y0) * e.bend;
        const my = (e.a.y0 + e.b.y0) / 2 + (e.b.x0 - e.a.x0) * e.bend;
        e.cx = mx;
        e.cy = my;
        if (pointer.active) {
          const dx = pointer.x - mx;
          const dy = pointer.y - my;
          const d = Math.hypot(dx, dy);
          if (d < R) {
            const k = (1 - d / R) ** 2 * 0.35;
            e.cx += dx * k;
            e.cy += dy * k;
          }
        }
        e.heat = Math.max(0, e.heat - dt * 1.2);
      }

      // Packets
      for (const p of packets) {
        if (p.delay > 0) {
          p.delay -= dt;
          continue;
        }
        const a = p.route[p.seg];
        const b = p.route[p.seg + 1];
        const len = Math.max(20, Math.hypot(b.x0 - a.x0, b.y0 - a.y0));
        p.t += (p.speed * dt) / len;
        const link = edgeFor(a, b);
        if (link) link.e.heat = Math.min(1, link.e.heat + dt * 3);
        if (p.t >= 1) {
          b.pulse = 1;
          p.seg += 1;
          p.t = 0;
        }
      }
      const done = packets.filter((p) => p.seg >= p.route.length - 1);
      packets = packets.filter((p) => p.seg < p.route.length - 1);
      for (const p of done) {
        if (p.res || !p.route[0].start) continue;
        packets.push({ route: [...p.route].reverse(), seg: 0, t: 0, speed: p.speed * 1.1, delay: 0.25, res: true });
      }

      // Spawning: steady trickle + occasional bursts
      spawnTimer -= dt;
      burstTimer -= dt;
      const target = mobile ? 6 : 10;
      if (spawnTimer <= 0 && packets.length < target) {
        spawn();
        spawnTimer = 0.35 + Math.random() * 0.45;
      }
      if (burstTimer <= 0) {
        const r = routeBag[Math.floor(Math.random() * routeBag.length)];
        spawn(r, 0);
        spawn(r, 0.14);
        spawn(r, 0.28);
        burstTimer = 4 + Math.random() * 3;
      }
    };

    /* ── drawing ──────────────────────────────────────────────────────── */
    const quad = (e: REdge, t: number, reversed: boolean) => {
      const tt = reversed ? 1 - t : t;
      const u = 1 - tt;
      return {
        x: u * u * e.a.x0 + 2 * u * tt * e.cx + tt * tt * e.b.x0,
        y: u * u * e.a.y0 + 2 * u * tt * e.cy + tt * tt * e.b.y0,
      };
    };

    const roundRect = (x: number, y: number, rw: number, rh: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + rw, y, x + rw, y + rh, r);
      ctx.arcTo(x + rw, y + rh, x, y + rh, r);
      ctx.arcTo(x, y + rh, x, y, r);
      ctx.arcTo(x, y, x + rw, y, r);
      ctx.closePath();
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1;

      // Edges
      ctx.strokeStyle = colors.text;
      const dashed = new Set(layout.dashed ?? []);
      for (const e of edges) {
        ctx.globalAlpha = 0.18 + e.heat * 0.09;
        ctx.setLineDash(dashed.has(`${e.a.id}>${e.b.id}`) ? [4, 5] : []);
        ctx.beginPath();
        ctx.moveTo(e.a.x0, e.a.y0);
        ctx.quadraticCurveTo(e.cx, e.cy, e.b.x0, e.b.y0);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Edge labels: the fork's two branches and a couple of protocols
      ctx.font = `500 9.5px ${mono}`;
      ctx.textBaseline = "middle";
      for (const l of layout.labels ?? []) {
        const e = edgeByKey.get(`${l.from}>${l.to}`);
        if (!e) continue;
        const { x, y } = quad(e, 0.5, false);
        ctx.textAlign = l.align;
        ctx.fillStyle = l.accent ? colors.accent : colors.text;
        ctx.globalAlpha = l.accent ? 0.85 : 0.45;
        ctx.fillText(l.text, x + l.dx, y + l.dy);
      }

      // Packets (under the nodes so they slide in/out of them)
      for (const p of packets) {
        if (p.delay > 0) continue;
        const link = edgeFor(p.route[p.seg], p.route[p.seg + 1]);
        if (!link) continue;
        const { x, y } = quad(link.e, p.t, link.reversed);
        drawPacket(x, y, !!p.res);
      }

      // Nodes
      ctx.font = labelFont();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const n of nodes) {
        const glow = Math.max(n.hover, n.pulse * 0.8);
        if (n.label) {
          const nh = 20;
          const x = n.x0 - n.w / 2;
          const y = n.y0 - nh / 2;
          roundRect(x, y, n.w, nh, 6);
          ctx.globalAlpha = 0.92;
          ctx.fillStyle = colors.bg;
          ctx.fill();
          // the router (dashed) and the client (solid) carry a red outline
          const marked = n.fork || n.start;
          ctx.globalAlpha = marked ? 0.75 + glow * 0.25 : 0.3 + glow * 0.5;
          ctx.strokeStyle = glow > 0.05 || marked ? colors.accent : colors.text;
          if (n.fork) ctx.setLineDash([3, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 0.56 + n.hover * 0.4;
          ctx.fillStyle = colors.text;
          ctx.fillText(n.label, n.x0, n.y0 + 0.5);
        } else {
          ctx.globalAlpha = 0.36 + glow * 0.5;
          ctx.fillStyle = glow > 0.05 ? colors.accent : colors.text;
          ctx.beginPath();
          ctx.arc(n.x0, n.y0, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Lane captions under the last node of each system
      ctx.font = `600 9px ${mono}`;
      ctx.fillStyle = colors.accent;
      ctx.globalAlpha = 0.9;
      if ("letterSpacing" in ctx) ctx.letterSpacing = "1.5px";
      for (const n of nodes) {
        if (!n.caption) continue;
        const text = n.caption.toUpperCase();
        const tw = ctx.measureText(text).width;
        // keep it on the canvas: right-align at the screen edge, above a bottom row
        const right = n.x0 + tw / 2 > w - 6;
        ctx.textAlign = right ? "right" : "center";
        ctx.fillText(text, right ? Math.min(n.x0 + n.w / 2, w - 6) : n.x0, n.y0 > h - 60 ? n.y0 - 20 : n.y0 + 22);
      }
      ctx.textAlign = "center";
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";

      if (!mobile) drawLegend();
      if (tipNode && tipAlpha > 0.02) drawTip(tipNode, tipAlpha);
      ctx.globalAlpha = 1;
    };

    /** Request: a filled red dot. Response: a hollow ring in the text colour. */
    const drawPacket = (x: number, y: number, res: boolean) => {
      const c = res ? colors.text : colors.accent;
      ctx.fillStyle = c;
      ctx.strokeStyle = c;
      ctx.globalAlpha = res ? 0.08 : 0.16;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      if (res) {
        ctx.lineWidth = 1.4;
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1;
      } else {
        ctx.arc(x, y, 2.25, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    /** Key, top right: what the two packet kinds mean. */
    const drawLegend = () => {
      const y = 104;
      let x = w - 56;
      ctx.font = `500 9.5px ${mono}`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "right";
      for (const [text, res] of [["response", true], ["request", false]] as const) {
        ctx.fillStyle = colors.text;
        ctx.globalAlpha = 0.5;
        ctx.fillText(text, x, y);
        x -= ctx.measureText(text).width + 10;
        drawPacket(x, y, res);
        x -= 22;
      }
      ctx.textAlign = "center";
    };

    /** Hover card: label + one short line from the real work, below the pill (above near the bottom). */
    const drawTip = (n: RNode, alpha: number) => {
      const pad = 10;
      const maxText = 230;
      ctx.font = `400 12px ${sans}`;
      const words = (n.note ?? "").split(" ");
      const lines: string[] = [];
      let line = "";
      for (const word of words) {
        const next = line ? `${line} ${word}` : word;
        if (ctx.measureText(next).width > maxText && line) {
          lines.push(line);
          line = word;
        } else line = next;
      }
      if (line) lines.push(line);
      const bodyW = Math.max(...lines.map((l) => ctx.measureText(l).width));
      ctx.font = `600 10px ${mono}`;
      const titleW = ctx.measureText(n.label ?? "").width;
      const bw = Math.max(bodyW, titleW) + pad * 2;
      const bh = pad * 2 + 14 + lines.length * 16;
      let by = n.y0 + 18;
      if (by + bh > h - 6) by = n.y0 - 18 - bh;
      const bx = Math.min(Math.max(6, n.x0 - bw / 2), w - bw - 6);
      const rise = (1 - alpha) * 4;

      roundRect(bx, by + rise, bw, bh, 10);
      ctx.globalAlpha = 0.96 * alpha;
      ctx.fillStyle = colors.bg;
      ctx.fill();
      ctx.globalAlpha = 0.45 * alpha;
      ctx.strokeStyle = colors.accent;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.globalAlpha = alpha;
      ctx.fillStyle = colors.accent;
      ctx.font = `600 10px ${mono}`;
      ctx.fillText(n.label ?? "", bx + pad, by + rise + pad + 9);
      ctx.fillStyle = colors.text;
      ctx.globalAlpha = 0.85 * alpha;
      ctx.font = `400 12px ${sans}`;
      lines.forEach((l, i) => ctx.fillText(l, bx + pad, by + rise + pad + 28 + i * 16));
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
    };

    /** Reduced motion: one representative frame with a few packets in flight. */
    const drawStatic = () => {
      update(0, 0);
      packets = [];
      const picks = layout.routes.slice(0, mobile ? 2 : 4);
      picks.forEach((r, i) => {
        const route = visiblePrefix(r.path);
        if (route.length < 2) return;
        packets.push({ route, seg: Math.min(i, route.length - 2), t: 0.45, speed: 0, delay: 0 });
        if (i < 2) packets.push({ route: [...route].reverse(), seg: Math.min(i + 2, route.length - 2), t: 0.6, speed: 0, delay: 0, res: true });
      });
      draw();
    };

    /* ── loop + lifecycle ─────────────────────────────────────────────── */
    let raf = 0;
    let running = false;
    let last = 0;
    let lastDrawn = 0;
    let inView = true;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const minGap = mobile ? 1000 / 30 : 0;
      if (now - lastDrawn < minGap - 1) return;
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      lastDrawn = now;
      update(now / 1000, dt);
      draw();
    };

    const start = () => {
      if (running || reduce) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    const sync = () => (inView && !document.hidden ? start() : stop());

    readTheme();
    build();
    if (reduce) drawStatic();
    else sync();

    const ro = new ResizeObserver(() => {
      build();
      if (reduce) drawStatic();
    });
    ro.observe(canvas);

    const io = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting;
        sync();
      },
      { threshold: 0 },
    );
    io.observe(canvas);

    const onVisibility = () => sync();
    document.addEventListener("visibilitychange", onVisibility);

    // Theme switch → re-read colours (and redraw if static)
    const mo = new MutationObserver(() => {
      readTheme();
      if (reduce) drawStatic();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    // Labels were measured before Geist Mono may have loaded
    document.fonts?.ready.then(() => {
      readTheme();
      build();
      if (reduce) drawStatic();
    });

    // The hero text rises in on load; measure it again once it has settled.
    const settle = [1800, 4500].map((ms) =>
      window.setTimeout(() => {
        build();
        if (reduce) drawStatic();
      }, ms),
    );

    const onPointer = (e: PointerEvent) => {
      if (!finePointer || mobile || reduce) return;
      const r = canvas.getBoundingClientRect();
      pointer.x = e.clientX - r.left;
      pointer.y = e.clientY - r.top;
      pointer.active = pointer.y >= 0 && pointer.y <= r.height;
    };
    const onLeave = () => (pointer.active = false);
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);

    return () => {
      stop();
      settle.forEach(clearTimeout);
      ro.disconnect();
      io.disconnect();
      mo.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden className={className} />;
}
