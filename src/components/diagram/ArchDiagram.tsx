"use client";

import * as React from "react";
import {
  Bot,
  Brain,
  Cpu,
  Database,
  FileText,
  Layers,
  Monitor,
  Network,
  Server,
  ShieldCheck,
  TriangleAlert,
  User,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";
import { useReducedMotionSafe } from "@/hooks/use-reduced-motion-safe";
import { ChartScroller, type ChartFocus } from "./chart-scroller";
import { edgeId, type DiagramEdge, type DiagramNode, type DiagramSpec, type NodeKind } from "./types";

/** Strong ease-out (animate skill). */
const EASE_OUT = [0.23, 1, 0.32, 1] as const;

const ICONS: Record<NodeKind, LucideIcon> = {
  service: Server,
  queue: Layers,
  db: Database,
  cache: Zap,
  client: Monitor,
  llm: Brain,
  gateway: Network,
  agent: Bot,
  human: User,
  source: FileText,
  guard: ShieldCheck,
  model: Cpu,
};

type Props = {
  spec: DiagramSpec;
  /** Index into spec.steps to highlight; null/undefined shows the whole system. */
  activeStep?: number | null;
  className?: string;
  /** Static thumbnail: no packets, no tooltips, no dash animation. */
  mini?: boolean;
  /** Breakable node to point at (pulsing ring + "break me" tag) until the visitor breaks something. */
  nudge?: string;
  /** Phones: the visitor swiped the chart sideways. */
  onSwipe?: () => void;
};

type Placed = DiagramNode & { cx: number; cy: number; w: number };

/**
 * Data-driven architecture diagram rendered as SVG.
 *
 * - Nodes: rounded cards with a lucide icon per kind and a mono label.
 * - Edges: smooth cubic paths; async edges are dashed with flowing dashes.
 * - Packets: accent dots travel along highlighted edges (SMIL animateMotion,
 *   which works in Chrome, Safari and Firefox). Paused off-screen and in
 *   hidden tabs; removed under reduced motion.
 * - activeStep highlights that step's nodes/edges and dims the rest to 25%.
 * - Hover/tap a node for its note.
 * - Phones scroll it sideways and follow the active step (chart-scroller.tsx).
 * - "Break it" (specs whose nodes carry `failure`): clicking a node cuts its
 *   power. It flickers, cracks, its two halves pull apart and it breathes a
 *   red glow; packets heading into it stall at its edge; the stages after it
 *   go dark one by one (red border, faded, faint slow packets), nearest first. A panel says what
 *   it does, what goes wrong and the fix. Click it again, press Esc or hit
 *   Repair: the lights come back on in the same order.
 * - a11y: role="img" ("group" when stages are buttons) + aria-label summary, plus a visually hidden ordered
 *   list of the steps and node notes. Breakable nodes are buttons.
 */
export function ArchDiagram({ spec, activeStep = null, className, mini = false, nudge, onSwipe }: Props) {
  const reduce = useReducedMotionSafe();
  const animated = !mini && !reduce;
  const breakable = !mini && spec.nodes.some((n) => n.failure);
  const [broken, setBroken] = React.useState<string | null>(null);
  // A broken diagram shows the whole system, so the failure's reach is visible.
  const step = activeStep != null && !broken ? spec.steps[activeStep] : null;
  const lit = React.useMemo(() => new Set(step?.highlight ?? []), [step]);

  // Picking a step repairs the diagram.
  React.useEffect(() => setBroken(null), [activeStep]);

  React.useEffect(() => {
    if (!broken) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setBroken(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [broken]);

  /** Nodes the failure reaches, with their distance from the broken one. */
  const hits = React.useMemo(() => downstream(spec, broken), [spec, broken]);
  const brokenNode = broken ? spec.nodes.find((n) => n.id === broken) ?? null : null;
  const toggle = React.useCallback((id: string) => setBroken((b) => (b === id ? null : id)), []);
  /** The nudge goes away for good once anything has been broken. */
  const [tried, setTried] = React.useState(false);
  React.useEffect(() => {
    if (broken) setTried(true);
  }, [broken]);
  const nudgeId = breakable && !tried && !step ? nudge ?? null : null;

  /** After a repair, the stages that were down power back on in order. */
  const [restoring, setRestoring] = React.useState<Map<string, number> | null>(null);
  const lastBreak = React.useRef<{ id: string; hits: Map<string, number> } | null>(null);
  React.useEffect(() => {
    const prev = lastBreak.current;
    lastBreak.current = broken && !brokenNode?.off ? { id: broken, hits } : null;
    if (broken || !prev) {
      setRestoring(null);
      return;
    }
    setRestoring(new Map([[prev.id, 0], ...prev.hits]));
    const t = window.setTimeout(() => setRestoring(null), 2000);
    return () => window.clearTimeout(t);
  }, [broken, hits, brokenNode]);

  /** Node whose note was opened with a tap. */
  const [tapped, setTapped] = React.useState<string | null>(null);
  React.useEffect(() => setTapped(null), [activeStep, spec]);

  /** What phones scroll to: a break and the stages it takes down, a tapped note, or the active step. */
  const focus = React.useMemo<ChartFocus | null>(() => {
    const spans = (ids: Iterable<string>, pad = 0) => {
      const set = new Set(ids);
      return spec.nodes
        .filter((n) => set.has(n.id))
        .map((n) => {
          const half = (n.w ?? spec.nodeW ?? 170) / 2 + pad;
          return { from: n.x - half, to: n.x + half };
        });
    };
    if (broken) return { spans: spans([broken, ...hits.keys()]), pin: spans([broken])[0] };
    if (tapped) return { spans: spans([tapped], 56) }; // room for its tooltip
    if (!step) return null;
    // a step lists its main stage first
    const main = step.highlight.find((id) => spec.nodes.some((n) => n.id === id));
    return main ? { spans: spans(lit), pin: spans([main])[0] } : null;
  }, [spec, broken, hits, tapped, step, lit]);

  /** Phones: once the break panel has opened, bring it up, but never push the broken stage under the navbar. */
  const panelRef = React.useRef<HTMLDivElement>(null);
  const showPanel = () => {
    const panel = panelRef.current;
    if (!panel || !broken || window.matchMedia("(min-width: 768px)").matches) return;
    const node = panel.closest("[data-arch]")?.querySelector('[role="button"][aria-pressed="true"]');
    const hidden = panel.getBoundingClientRect().bottom - (window.innerHeight - 84); // clear of the résumé bar
    const room = (node?.getBoundingClientRect().top ?? 0) - 92;
    const by = Math.min(hidden, room);
    if (by > 8) window.scrollBy({ top: by, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <div className={cn("relative", className)} data-arch>
      <ChartScroller spec={spec} focus={focus} lit={lit} broken={broken} hits={hits} reduce={reduce} onSwipe={onSwipe}>
        <DiagramSvg
          spec={spec}
          lit={lit}
          step={step}
          animated={animated}
          mini={mini}
          broken={broken}
          hits={hits}
          restoring={restoring}
          onBreak={breakable ? toggle : undefined}
          onTap={setTapped}
          nudgeId={nudgeId}
        />
      </ChartScroller>

      {/* Break panel under the diagram */}
      {breakable && (
        <div ref={panelRef} aria-live="polite">
          <AnimatePresence initial={false}>
            {brokenNode && (
              <motion.div
                key="break-panel"
                className="overflow-hidden"
                initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
                animate={reduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
                exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
                transition={{ duration: 0.3, ease: EASE_OUT }}
                onAnimationComplete={showPanel}
              >
                <BreakPanel node={brokenNode} reach={hits.size} onRepair={() => setBroken(null)} reduce={reduce} className="mt-5" />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {!mini && (
        <div className="sr-only">
          <ol>
            {spec.steps.map((s) => (
              <li key={s.title}>
                {s.title}: {s.body}
              </li>
            ))}
          </ol>
          <ul>
            {spec.nodes
              .filter((n) => n.note)
              .map((n) => (
                <li key={n.id}>
                  {n.label}
                  {n.sub ? ` (${n.sub})` : ""}: {n.note}
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function DiagramSvg({
  spec,
  lit,
  step,
  animated,
  mini,
  broken,
  hits,
  restoring,
  onBreak,
  onTap,
  nudgeId = null,
}: {
  spec: DiagramSpec;
  lit: Set<string>;
  step: DiagramSpec["steps"][number] | null;
  animated: boolean;
  mini: boolean;
  broken: string | null;
  hits: Map<string, number>;
  restoring: Map<string, number> | null;
  onBreak?: (id: string) => void;
  /** A node's note was opened (or closed: null) with a tap. */
  onTap: (id: string | null) => void;
  nudgeId?: string | null;
}) {
  const svgRef = React.useRef<SVGSVGElement>(null);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const [hover, setHover] = React.useState<string | null>(null);
  const [paused, setPaused] = React.useState(false);
  const uid = React.useId().replace(/:/g, "");

  const [, , vbW, vbH] = spec.viewBox.split(/\s+/).map(Number);
  const nodeW = spec.nodeW ?? 170;
  const nodeH = spec.nodeH ?? 56;

  const placed = React.useMemo(() => {
    const map = new Map<string, Placed>();
    for (const n of spec.nodes) map.set(n.id, { ...n, cx: n.x, cy: n.y, w: n.w ?? nodeW });
    return map;
  }, [spec, nodeW]);

  // Pause SMIL + CSS animation off-screen and in hidden tabs.
  React.useEffect(() => {
    if (!animated) return;
    const svg = svgRef.current;
    const wrap = wrapRef.current;
    if (!svg || !wrap) return;
    let inView = false;
    const sync = () => {
      const run = inView && !document.hidden;
      setPaused(!run);
      try {
        if (run) svg.unpauseAnimations();
        else svg.pauseAnimations();
      } catch {
        /* SVG not rendered (inside a display:none parent) */
      }
    };
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      sync();
    });
    io.observe(wrap);
    document.addEventListener("visibilitychange", sync);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [animated]);

  const isLit = (id: string) => !step || lit.has(id);
  const { lanes, rails, edges } = spec;

  // Edges that carry packets: the highlighted ones, or every non-dashed edge in overview.
  const packetEdges = edges.filter(
    (e) => !e.muted && (step ? lit.has(edgeId(e)) : e.style !== "dashed"),
  );

  /** An edge leaving the broken node or a node it reached is dead: dotted, faint slow packets. */
  const brokenIsOff = !!broken && !!placed.get(broken)?.off;
  const faulty = (e: DiagramEdge) => !!broken && !brokenIsOff && !e.muted && (e.from === broken || hits.has(e.from));
  /** Packets heading into the broken node stall and fade at its edge. */
  const stalls = (e: DiagramEdge) => !!broken && !brokenIsOff && !e.muted && e.to === broken;

  const hovered = hover && hover !== broken ? placed.get(hover) : null;

  return (
    <div ref={wrapRef} className="relative" data-paused={paused || undefined}>
      <svg
        ref={svgRef}
        viewBox={spec.viewBox}
        role={onBreak ? "group" : "img"}
        aria-label={spec.summary}
        className="block h-auto w-full overflow-visible [&[data-paused]_*]:[animation-play-state:paused]"
        data-paused={paused || undefined}
      >
        <defs>
          <marker
            id={`arrow-${uid}`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
          </marker>
        </defs>

        {/* Lanes (swimlanes / integration bus) */}
        {lanes && (
          <g>
            {lanes.map((ln) => {
              const on = isLit(`lane:${ln.id}`) || [...placed.values()].some((n) => lit.has(n.id) && n.cy > ln.y && n.cy < ln.y + ln.h);
              const bus = ln.tone === "bus";
              return (
                <g key={ln.id} className="transition-opacity duration-500" style={{ opacity: !step || on ? 1 : 0.45 }}>
                  <rect
                    x={2}
                    y={ln.y}
                    width={vbW - 4}
                    height={ln.h}
                    rx={16}
                    className={cn(bus ? "fill-brand/[0.06] stroke-brand/30" : "fill-foreground/[0.025] stroke-line")}
                    strokeDasharray={bus ? "4 4" : undefined}
                  />
                  <text x={16} y={ln.y + 19} className={cn("font-mono", bus ? "fill-accent-text" : "fill-muted-foreground")} fontSize={10.5} fontWeight={600} letterSpacing={0.6}>
                    {ln.label.toUpperCase()}
                    {ln.sub && (
                      <tspan className="fill-muted-foreground" fontWeight={400} letterSpacing={0}>
                        {"  ·  "}
                        {ln.sub}
                      </tspan>
                    )}
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* Uplink rails (bus → lanes) */}
        {rails && (
          <g className="transition-opacity duration-500" style={{ opacity: !step || lit.has("rails") ? 1 : 0.25 }}>
            {rails.xs.map((x, i) => (
              <g key={x}>
                <path
                  id={`rail-${uid}-${i}`}
                  d={`M ${x} ${rails.from} L ${x} ${rails.to}`}
                  className="stroke-brand/35"
                  strokeWidth={1}
                  strokeDasharray="2 5"
                />
                {animated && (
                  <circle r={2.5} className="fill-brand">
                    <animateMotion dur="2.6s" begin={`-${(i * 0.65).toFixed(2)}s`} repeatCount="indefinite">
                      <mpath href={`#rail-${uid}-${i}`} />
                    </animateMotion>
                  </circle>
                )}
              </g>
            ))}
          </g>
        )}

        {/* Edges */}
        <g>
          {edges.map((e) => {
            const a = placed.get(e.from);
            const b = placed.get(e.to);
            if (!a || !b) return null;
            const id = edgeId(e);
            const d = edgePath(a, b, nodeH);
            const on = isLit(id);
            const bad = faulty(e);
            const dashed = e.style === "async" || e.style === "dashed" || e.muted || bad;
            const mid = edgeMid(a, b, nodeH);
            const vert = anchors(a, b, nodeH).vertical;
            return (
              <g
                key={id}
                className="transition-opacity duration-500"
                style={{ opacity: e.muted ? 0.3 : on ? 1 : 0.25 }}
              >
                <path
                  id={`p-${uid}-${id}`}
                  d={d}
                  fill="none"
                  className={cn(
                    bad ? "text-fault" : step && on ? "text-accent-text" : "text-foreground/30",
                    "transition-colors duration-500",
                  )}
                  stroke="currentColor"
                  strokeWidth={bad || (step && on) ? 1.5 : 1.2}
                  strokeDasharray={dashed ? (bad ? "2 5" : "5 5") : undefined}
                  strokeOpacity={bad ? 0.45 : undefined}
                  markerEnd={`url(#arrow-${uid})`}
                  style={
                    dashed && animated && e.style === "async"
                      ? { animation: "dash-flow 1s linear infinite" }
                      : undefined
                  }
                />
                {e.gate && (
                  <g aria-hidden>
                    <circle cx={mid.x} cy={mid.y} r={8.5} className={cn("fill-background stroke-brand")} strokeWidth={1.2} />
                    <User x={mid.x - 5} y={mid.y - 5} width={10} height={10} className="text-accent-text" strokeWidth={2.4} />
                  </g>
                )}
                {e.label && !mini && (
                  <text
                    x={vert ? mid.x + 10 : mid.x}
                    y={vert ? mid.y + 4 : mid.y - 7}
                    textAnchor={vert ? "start" : "middle"}
                    className="fill-muted-foreground font-mono"
                    fontSize={11}
                  >
                    {e.label}
                  </text>
                )}
              </g>
            );
          })}
        </g>

        {/* Packets */}
        {animated && (
          <g key={`${step?.title ?? "all"}:${broken ?? ""}`} className="text-brand">
            {packetEdges.map((e, i) => {
              const dead = faulty(e);
              const stall = stalls(e);
              const dur = stall ? "2.2s" : dead ? "2.6s" : "1.6s";
              const begin = `-${(i * 0.32).toFixed(2)}s`;
              return (
                <circle key={edgeId(e)} r={dead ? 3 : 3.5} fill="currentColor" opacity={dead ? 0.4 : undefined}>
                  <animateMotion
                    dur={dur}
                    begin={begin}
                    repeatCount="indefinite"
                    keyPoints={stall ? "0;0.88" : "0;1"}
                    keyTimes="0;1"
                    calcMode="spline"
                    keySplines={stall ? "0.1 0.75 0.25 1" : "0.4 0 0.2 1"}
                  >
                    <mpath href={`#p-${uid}-${edgeId(e)}`} />
                  </animateMotion>
                  {stall && (
                    <animate attributeName="opacity" values="1;1;0.4" keyTimes="0;0.55;1" dur={dur} begin={begin} repeatCount="indefinite" />
                  )}
                </circle>
              );
            })}
          </g>
        )}

        {/* Nodes */}
        <g>
          {[...placed.values()].map((n) => (
            <NodeCard
              key={n.id}
              n={n}
              h={nodeH}
              on={isLit(n.id)}
              emphasised={!!step && lit.has(n.id)}
              mini={mini}
              state={
                broken === n.id
                  ? n.off
                    ? "inspect"
                    : "broken"
                  : !brokenIsOff && hits.has(n.id)
                    ? "hit"
                    : restoring?.has(n.id)
                      ? "restore"
                      : "ok"
              }
              hitDelay={0.3 + (hits.get(n.id) ?? 0) * 0.12}
              restoreDelay={0.35 + (restoring?.get(n.id) ?? 0) * 0.1}
              healing={restoring?.get(n.id) === 0}
              animated={animated}
              onEnter={() => setHover(n.id)}
              onLeave={() => setHover((h) => (h === n.id ? null : h))}
              onTap={() => {
                if (onBreak) {
                  setHover(null);
                  onBreak(n.id);
                } else {
                  const next = hover === n.id ? null : n.id;
                  setHover(next);
                  onTap(next);
                }
              }}
              breakable={!!onBreak && !!n.failure}
            />
          ))}
        </g>

        {/* "Break me" nudge: a pulsing ring and tag on one stage, until the first break */}
        {nudgeId &&
          (() => {
            const n = placed.get(nudgeId);
            if (!n) return null;
            const x = n.cx - n.w / 2;
            const y = n.cy - nodeH / 2;
            return (
              <g aria-hidden pointerEvents="none">
                <rect
                  x={x - 5}
                  y={y - 5}
                  width={n.w + 10}
                  height={nodeH + 10}
                  rx={16}
                  fill="none"
                  className="stroke-brand"
                  strokeWidth={1.5}
                  style={
                    animated
                      ? { transformBox: "fill-box", transformOrigin: "center", animation: "diagram-nudge 2s cubic-bezier(0.22,1,0.36,1) infinite" }
                      : { opacity: 0.7 }
                  }
                />
                <g style={animated ? { animation: "diagram-nudge-tag 2s ease-in-out infinite" } : undefined}>
                  <rect x={x + 10} y={y - 10} width={78} height={20} rx={10} className="fill-brand" />
                  <text x={x + 49} y={y + 4} textAnchor="middle" className="fill-brand-fg font-mono" fontSize={10} fontWeight={700} letterSpacing={0.8}>
                    BREAK ME
                  </text>
                </g>
              </g>
            );
          })()}
      </svg>

      {/* Tooltip */}
      {!mini && hovered?.note && (
        <div
          role="tooltip"
          className={cn(
            "pointer-events-none absolute z-10 w-60 -translate-x-1/2 rounded-lg border border-line bg-surface-solid px-3 py-2 text-xs leading-relaxed text-foreground shadow-xl top-[var(--tip-top)]",
            // the phone scroller clips what hangs below the chart, so low stages open upwards there
            hovered.cy / vbH > 0.55 && "max-md:top-auto max-md:bottom-[var(--tip-bottom)]",
          )}
          style={
            {
              // half the tooltip's width from either edge at most, so it's never clipped
              left: `clamp(7.5rem, ${(hovered.cx / vbW) * 100}%, calc(100% - 7.5rem))`,
              "--tip-top": `${((hovered.cy + nodeH / 2 + 8) / vbH) * 100}%`,
              "--tip-bottom": `${((vbH - hovered.cy + nodeH / 2 + 8) / vbH) * 100}%`,
            } as React.CSSProperties
          }
        >
          <span className="mb-0.5 block font-mono text-[10px] uppercase tracking-wider text-accent-text">
            {hovered.label}
          </span>
          {hovered.note}
          {hovered.failure && (
            <span className="mt-1 block font-mono text-[10px] text-muted-foreground">
              {hovered.off ? "Click to see why it's off" : "Click to break it"}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/* ── break it ─────────────────────────────────────────────────────────── */

/** Breadth-first over live edges (not `soft` ones): every node downstream of `from`, with its distance. */
function downstream(spec: DiagramSpec, from: string | null) {
  const out = new Map<string, number>();
  if (!from || spec.nodes.find((n) => n.id === from)?.off) return out;
  const queue: [string, number][] = [[from, 0]];
  while (queue.length) {
    const [id, d] = queue.shift()!;
    for (const e of spec.edges) {
      if (e.from !== id || e.muted || e.soft || e.to === from || out.has(e.to)) continue;
      out.set(e.to, d + 1);
      queue.push([e.to, d + 1]);
    }
  }
  return out;
}

const STATUS = {
  built: { label: "Built in", className: "border-emerald-600/50 text-emerald-700 dark:border-emerald-400/50 dark:text-emerald-400" },
  practice: { label: "Best practice", className: "border-line-strong text-muted-foreground" },
  off: { label: "Tried · off", className: "border-line-strong text-muted-foreground" },
} as const;

function BreakPanel({
  node,
  reach,
  onRepair,
  reduce,
  className,
}: {
  node: DiagramNode;
  reach: number;
  onRepair: () => void;
  reduce: boolean;
  className?: string;
}) {
  const f = node.failure;
  if (!f) return null;
  const off = f.status === "off";
  const cols = [
    { title: "What it does", body: <p>{node.note}</p> },
    {
      title: off ? "What happened" : "If it breaks",
      body: (
        <>
          <p>{f.breaks}</p>
          {f.sample && (
            <p className="mt-2 rounded-lg border border-fault/30 bg-background/70 px-2.5 py-1.5 font-mono text-[11px] text-fault">
              {f.sample}
            </p>
          )}
        </>
      ),
    },
    {
      title: off ? "Decision" : "Fix",
      badge: STATUS[f.status],
      body: <p>{f.fix}</p>,
    },
  ];

  return (
    <div
      className={cn(
        "rounded-2xl border p-4 shadow-xl backdrop-blur-md md:p-5",
        off ? "border-line-strong bg-surface-solid/95" : "border-fault/35 bg-surface-solid/95",
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg", off ? "bg-muted text-muted-foreground" : "bg-fault/15 text-fault")}>
          <TriangleAlert className="size-4" aria-hidden />
        </span>
        <p className="min-w-0 flex-1 font-mono text-[11px] uppercase tracking-[0.18em]">
          <span className={off ? "text-muted-foreground" : "text-fault"}>{off ? "Switched off" : "Broken"}</span>
          <span className="text-foreground"> · {node.label}</span>
          {!off && reach > 0 && (
            <span className="block text-[10px] normal-case tracking-normal text-muted-foreground sm:ml-2 sm:inline">
              takes down {reach} stage{reach === 1 ? "" : "s"} after it
            </span>
          )}
          {!off && reach === 0 && f.spread && (
            <span className="block text-[10px] normal-case tracking-normal text-muted-foreground sm:ml-2 sm:inline">{f.spread}</span>
          )}
        </p>
        <button
          type="button"
          onClick={onRepair}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line-strong px-3 text-xs max-md:h-11 max-md:px-4 font-medium text-foreground transition-colors hover:bg-muted"
        >
          <Wrench className="size-3.5" aria-hidden />
          {off ? "Close" : "Repair"}
        </button>
      </div>

      <motion.div
        key={node.id}
        className="mt-3 grid gap-3 text-sm leading-relaxed text-muted-foreground md:mt-4 md:grid-cols-3 md:gap-5"
        initial={reduce ? false : { opacity: 0, transform: "translateY(6px)" }}
        animate={{ opacity: 1, transform: "translateY(0px)" }}
        transition={{ duration: 0.25, ease: EASE_OUT }}
      >
        {cols.map((c) => (
          <div key={c.title}>
            <p className="mb-1 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-foreground">
              {c.title}
              {c.badge && (
                <span className={cn("rounded-full border px-2 py-px text-[9px] tracking-[0.12em]", c.badge.className)}>
                  {c.badge.label}
                </span>
              )}
            </p>
            <div className="max-md:text-[13px]">{c.body}</div>
          </div>
        ))}
      </motion.div>
    </div>
  );
}

function NodeCard({
  n,
  h,
  on,
  emphasised,
  mini,
  state,
  hitDelay,
  restoreDelay,
  healing,
  animated,
  breakable,
  onEnter,
  onLeave,
  onTap,
}: {
  n: Placed;
  h: number;
  on: boolean;
  emphasised: boolean;
  mini: boolean;
  /**
   * broken: clicked; hit: downstream of the break; inspect: a switched-off
   * node opened; restore: powering back on after a repair.
   */
  state: "ok" | "broken" | "hit" | "inspect" | "restore";
  hitDelay: number;
  restoreDelay: number;
  /** Just repaired: the cracked halves slide back together. */
  healing: boolean;
  animated: boolean;
  breakable: boolean;
  onEnter: () => void;
  onLeave: () => void;
  onTap: () => void;
}) {
  const broken = state === "broken";
  const hit = state === "hit";
  const Icon = broken ? TriangleAlert : ICONS[n.kind];
  const x = n.cx - n.w / 2;
  const y = n.cy - h / 2;
  const faded = n.muted || n.off;
  const dashedBorder = n.kind === "human" || faded;
  const cid = React.useId().replace(/:/g, "");
  // After a repair the halves rejoin, then the whole card takes over again.
  const [joined, setJoined] = React.useState(false);
  React.useEffect(() => {
    if (broken) setJoined(false);
  }, [broken]);
  const split = broken || (healing && animated && !joined);
  const crack = React.useMemo(() => crackPaths(x, y, n.w, h), [x, y, n.w, h]);
  const opacity = state === "inspect" ? 0.95 : hit ? 0.5 : faded ? (n.off ? 0.45 : 0.35) : on ? 1 : 0.25;
  const anim = !animated
    ? undefined
    : hit // lights go out down the line, nearest first
      ? `diagram-lights-out 0.6s ${hitDelay}s steps(1, end) both`
      : state === "restore"
        ? `diagram-power-on 0.5s ${restoreDelay}s steps(1, end) both`
        : undefined;

  /** The card itself (drawn twice, as two halves, when it cracks). */
  const body = (
    <>
      <rect
        x={x}
        y={y}
        width={n.w}
        height={h}
        rx={12}
        className={cn(
          "transition-colors duration-500",
          broken ? "fill-surface-solid stroke-fault" : hit ? "fill-surface-solid stroke-fault/70" : "fill-surface-solid",
          !broken && !hit && (emphasised ? "stroke-brand" : state === "inspect" ? "stroke-foreground/50" : "stroke-line-strong"),
        )}
        strokeWidth={broken || emphasised ? 1.5 : 1}
        strokeDasharray={dashedBorder ? "4 4" : undefined}
      />
      {/* Icon tile */}
      <rect
        x={x + 10}
        y={n.cy - 14}
        width={28}
        height={28}
        rx={7}
        className={cn(broken ? "fill-fault/20" : emphasised ? "fill-brand/15" : "fill-muted", "transition-colors duration-500")}
      />
      <Icon
        x={x + 17}
        y={n.cy - 7}
        width={14}
        height={14}
        className={broken ? "text-fault" : emphasised ? "text-accent-text" : "text-muted-foreground"}
        strokeWidth={2}
        aria-hidden
      />
      <text
        x={x + 48}
        y={n.sub ? n.cy - 4 : n.cy + 4}
        className="fill-foreground font-mono"
        fontSize={12.5}
        fontWeight={600}
      >
        {n.label}
      </text>
      {n.sub && (
        <text x={x + 48} y={n.cy + 13} className="fill-muted-foreground font-mono" fontSize={10.5}>
          {n.sub}
        </text>
      )}
      {/* OFF tag on stages that were tried and switched off */}
      {n.off && (
        <g aria-hidden>
          <rect x={x + n.w - 38} y={y - 8} width={30} height={16} rx={5} className="fill-background stroke-line-strong" strokeWidth={1} />
          <text x={x + n.w - 23} y={y + 3.5} textAnchor="middle" className="fill-muted-foreground font-mono" fontSize={9} fontWeight={600} letterSpacing={0.8}>
            OFF
          </text>
        </g>
      )}
    </>
  );

  return (
    <g
      className={cn("transition-opacity duration-500", !mini && (n.note || breakable) && "cursor-pointer", breakable && "group/node outline-none")}
      style={{
        opacity,
        animation: anim,
      }}
      onPointerEnter={(e) => e.pointerType === "mouse" && onEnter()}
      onPointerLeave={(e) => e.pointerType === "mouse" && onLeave()}
      onClick={onTap}
      data-cursor="hover"
      {...(breakable
        ? {
            role: "button",
            tabIndex: 0,
            "aria-pressed": broken || state === "inspect",
            "aria-label": n.off ? `${n.label}: switched off. Show why` : broken ? `Repair ${n.label}` : `Break ${n.label}`,
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onTap();
              }
            },
          }
        : {})}
    >
      {/* Keyboard focus ring (CSS outlines don't paint reliably on SVG groups) */}
      {breakable && (
        <rect
          aria-hidden
          x={x - 5}
          y={y - 5}
          width={n.w + 10}
          height={h + 10}
          rx={16}
          fill="none"
          strokeWidth={2.5}
          className="stroke-foreground opacity-0 group-focus-visible/node:opacity-100"
        />
      )}
      {/* Power cut: two flickers, replayed each time it breaks */}
      <g key={broken ? "broken" : "ok"} style={broken && animated ? { animation: "diagram-powercut 0.4s steps(1, end)" } : undefined}>
      {/* Red breathing glow: one blurred outline. A small SVG blur on one card is cheap; the iOS stalls came from big full-section CSS blurs */}
      {split && (
        <g
          aria-hidden
          style={
            !animated
              ? { opacity: 0.6 }
              : broken
                ? { animation: "diagram-breathe 2.4s ease-in-out 0.4s infinite both" }
                : { animation: "diagram-fade-out 0.35s ease-out forwards" }
          }
        >
          <defs>
            <filter id={`${cid}-glow`} filterUnits="userSpaceOnUse" x={x - 40} y={y - 40} width={n.w + 80} height={h + 80}>
              <feGaussianBlur stdDeviation={4.5} />
            </filter>
          </defs>
          <rect
            x={x - 2}
            y={y - 2}
            width={n.w + 4}
            height={h + 4}
            rx={14}
            fill="none"
            className="stroke-fault"
            strokeWidth={5}
            strokeOpacity={0.75}
            filter={`url(#${cid}-glow)`}
          />
        </g>
      )}
      {split ? (
        <>
          {/* Cracked: the card is drawn twice, clipped either side of the crack, and the halves pull apart */}
          <defs>
            <clipPath id={`${cid}-l`}>
              <path d={crack.left} />
            </clipPath>
            <clipPath id={`${cid}-r`}>
              <path d={crack.right} />
            </clipPath>
          </defs>
          {(["left", "right"] as const).map((side) => (
            <g
              key={side}
              style={
                !animated
                  ? { transform: `translateX(${side === "left" ? -6 : 6}px)` }
                  : broken
                    ? { animation: `diagram-part-${side} 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) 0.5s both` }
                    : { animation: `diagram-join-${side} 0.4s cubic-bezier(0.23, 1, 0.32, 1) both` }
              }
              onAnimationEnd={(e) => {
                if (!broken && side === "left" && e.target === e.currentTarget) setJoined(true);
              }}
            >
              <g clipPath={`url(#${cid}-${side === "left" ? "l" : "r"})`}>
                {body}
                {/* red seam on each broken edge, shown once the halves part */}
                <path
                  d={crack.line}
                  fill="none"
                  className="stroke-fault"
                  strokeWidth={2.4}
                  strokeLinejoin="round"
                  style={
                    !animated
                      ? undefined
                      : broken
                        ? { animation: "diagram-fade-in 0.15s 0.5s both" }
                        : { animation: "diagram-fade-out 0.3s ease-out forwards" }
                  }
                />
              </g>
            </g>
          ))}
          {/* the crack runs across the card first */}
          {animated && broken && (
            <path
              aria-hidden
              d={crack.line}
              fill="none"
              className="stroke-fault"
              strokeWidth={1.6}
              strokeLinejoin="round"
              pathLength={1}
              strokeDasharray={1}
              style={{ animation: "diagram-crack 0.28s 0.2s ease-out both, diagram-fade-out 0.1s 0.55s forwards" }}
            />
          )}
        </>
      ) : (
        body
      )}
      </g>
    </g>
  );
}

/* ── geometry ─────────────────────────────────────────────────────────── */

/** A jagged crack down a card, plus clip regions for the halves either side of it. */
function crackPaths(x: number, y: number, w: number, h: number) {
  const pts = [
    [0.62, 0],
    [0.55, 0.32],
    [0.68, 0.5],
    [0.58, 0.74],
    [0.64, 1],
  ].map(([fx, fy]) => [x + w * fx, y + h * fy] as const);
  const zig = pts.map(([px, py]) => `L ${px} ${py}`).join(" ");
  const [top] = pts;
  const bottom = pts[pts.length - 1];
  const pad = 30;
  const side = (edge: number) =>
    `M ${edge} ${y - pad} L ${top[0]} ${y - pad} ${zig} L ${bottom[0]} ${y + h + pad} L ${edge} ${y + h + pad} Z`;
  return {
    line: `M ${top[0]} ${top[1]} ${zig.slice(zig.indexOf("L", 1))}`,
    left: side(x - pad),
    right: side(x + w + pad),
  };
}

function anchors(a: Placed, b: Placed, h: number) {
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const vertical = Math.abs(dy) > Math.abs(dx) * 0.6;
  if (vertical) {
    const s = Math.sign(dy) || 1;
    return {
      vertical,
      x1: a.cx,
      y1: a.cy + (s * h) / 2,
      x2: b.cx,
      y2: b.cy - (s * h) / 2 - s * 2,
    };
  }
  const s = Math.sign(dx) || 1;
  return {
    vertical,
    x1: a.cx + (s * a.w) / 2,
    y1: a.cy,
    x2: b.cx - (s * b.w) / 2 - s * 2,
    y2: b.cy,
  };
}

function edgePath(a: Placed, b: Placed, h: number) {
  const { vertical, x1, y1, x2, y2 } = anchors(a, b, h);
  if (vertical) {
    const my = (y1 + y2) / 2;
    return `M ${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`;
  }
  const mx = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
}

function edgeMid(a: Placed, b: Placed, h: number) {
  const { x1, y1, x2, y2 } = anchors(a, b, h);
  return { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
}

export type { DiagramSpec, DiagramEdge };
