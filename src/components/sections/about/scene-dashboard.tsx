import type { CSSProperties, ReactNode } from "react";
import { Check } from "lucide-react";
import { sceneStory } from "@/content/about";

/** Heights (%) of the chart's bars, and widths (%) of the table rows. */
const BARS = [34, 52, 41, 66, 48, 74, 58, 38, 62] as const;
const ROWS = [92, 78, 86, 64, 80] as const;

/** Where a block starts across the card (0–1), so the skeleton's sweep lines up between blocks. */
const at = (x: number) => ({ "--x": x }) as CSSProperties;

/** The three dots and name every window opens with. */
const WindowName = () => (
  <>
    <span className="size-2 rounded-full bg-white/25" />
    <span className="size-2 rounded-full bg-white/25" />
    <span className="size-2 rounded-full bg-white/25" />
    <span className="ml-1.5">dashboard</span>
  </>
);
const WINDOW_BAR = "flex h-8 items-center gap-1.5 border-b border-white/10 px-3.5 font-mono text-[11px] text-white/60 short:h-7 sideways:h-7";

/**
 * The problem box of the scroll sequence: a small analytics dashboard caught
 * loading. A band of light keeps sweeping the skeleton tiles, chart and table
 * behind the query timer, and at 20 s it still does: the content never comes.
 *
 * about-scroll-section.tsx drives it through data attributes: `data-live` on
 * the group while it loads, `data-bar`, `data-status`, and at the shatter
 * `data-panel` parts fade while each `data-bit` flies off. All shapes are
 * placeholders: no real screen or figures are shown.
 */
export function StuckDashboard({ timer }: { timer: ReactNode }) {
  const bit = "skeleton rounded-[4px] bg-white/[0.16]";
  return (
    <div className="group/dash relative">
      <div data-panel aria-hidden className="absolute inset-0 rounded-2xl border border-white/15 bg-[#0b0a0d]/85" />

      <div aria-hidden className="relative">
        {/* window bar */}
        <div data-panel className={WINDOW_BAR}>
          <WindowName />
          <span className="ml-auto size-2.5 rounded-full border-[1.5px] border-white/20 border-t-brand group-data-[live]/dash:animate-spin" />
          <span data-status>loading</span>
        </div>
        {/* loading bar: races to 92%, then sits there */}
        <div data-panel className="h-0.5 bg-white/10">
          <span data-bar className="block h-full origin-left bg-brand" style={{ transform: "scaleX(0)" }} />
        </div>

        <div className="skeleton-card relative h-[8.5rem] p-3 short:h-[5.75rem] short:p-2 lg:h-[max(12vw,10rem)]">
          <div className="grid h-full grid-cols-[1fr_1fr_1fr_1.25fr] grid-rows-[auto_1fr] gap-1.5 lg:gap-2">
            {[0, 1, 2].map((i) => (
              <div key={i} data-bit style={at(0.03 + i * 0.22)} className="skeleton flex h-8 flex-col justify-center gap-1.5 rounded-md bg-white/[0.1] px-2 short:h-6 short:gap-1 lg:h-10">
                <span className="h-1 w-3/4 rounded-full bg-white/20" />
                <span className="h-1.5 w-2/5 rounded-full bg-white/30" />
              </div>
            ))}
            <div className="row-span-2 flex flex-col justify-between">
              {ROWS.map((w) => (
                <span key={w} data-bit className={`h-[13%] ${bit}`} style={{ width: `${w}%`, ...at(0.7) }} />
              ))}
            </div>
            <div className="col-span-3 flex items-end gap-1">
              {BARS.map((h, i) => (
                <span key={i} data-bit className={`flex-1 ${bit}`} style={{ height: `${h}%`, ...at(0.03 + i * 0.073) }} />
              ))}
            </div>
          </div>
          {/* dims the middle so the timer reads over the shapes */}
          <div data-panel className="absolute inset-0 bg-[radial-gradient(ellipse_34%_38%_at_50%_50%,rgb(11_10_13/0.9),rgb(11_10_13/0.68)_60%,transparent)]" />
          <div className="absolute inset-0 flex items-center justify-center">{timer}</div>
        </div>
      </div>

      <p data-panel className="relative border-t border-white/10 px-3.5 py-3 text-base font-medium leading-snug text-white short:py-2 short:text-sm lg:px-4 lg:text-lg">
        {sceneStory.problem.map((s) => (
          <span key={s} className="mr-[0.35em] inline-block">
            {s}
          </span>
        ))}
      </p>
    </div>
  );
}

/** How a record looks in the table: its number, and how wide its name is drawn (%). */
export const record = (n: number) => ({ id: `#${n.toLocaleString("en-US")}`, width: `${ROWS[n % ROWS.length]}%` });

/** Skeleton over a block that hasn't loaded yet. Its look is the finished state (gone); the scene fades it in and out. */
function Unloaded({ x }: { x: number }) {
  return (
    <span data-sk className="absolute inset-0" style={{ opacity: 0 }}>
      <span className="skeleton block h-full rounded-[4px] bg-white/[0.16]" style={at(x)} />
    </span>
  );
}

/**
 * The fix: the same window at the end of the scene, and this time it loads.
 * The skeleton clears, the tiles count up, the chart grows and the records
 * keep streaming.
 *
 * The markup is the finished state, which is what reduced motion shows.
 * about-scroll-section.tsx plays the loading through data attributes. The only
 * figures are the ones the scene is about: 50,000 records, and 20 s to under
 * 3 s, which is at least 85% less waiting.
 */
export function FixedDashboard({ result }: { result: ReactNode }) {
  const tile = "relative flex h-10 flex-col justify-center gap-1 overflow-hidden rounded-md bg-white/[0.08] px-2 short:h-8 short:gap-0.5 sideways:h-8 sideways:gap-0.5 lg:h-[max(3.2vw,2.75rem)] lg:px-2.5";
  const value = "font-mono text-[13px] font-semibold leading-none text-white tabular-nums lg:text-[max(1vw,0.875rem)]";
  const label = "text-[10px] leading-none text-white/65 lg:text-[max(0.7vw,0.6875rem)]";
  return (
    <div aria-hidden className="group/dash relative overflow-hidden rounded-2xl border border-white/15 bg-[#0b0a0d]/90">
      <div className={WINDOW_BAR}>
        <WindowName />
        <span className="relative ml-auto size-3">
          <span data-spin className="absolute inset-0 rounded-full border-[1.5px] border-white/20 border-t-brand group-data-[live]/dash:animate-spin" style={{ opacity: 0 }} />
          <Check data-check className="absolute inset-0 size-3 text-white" strokeWidth={3} />
        </span>
        <span data-status>loaded</span>
      </div>
      <div className="h-0.5 bg-white/10">
        <span data-load className="block h-full origin-left bg-brand" style={{ opacity: 0 }} />
      </div>

      <div className="skeleton-card h-[9.5rem] p-3 short:h-[7rem] short:p-2 sideways:h-[7rem] sideways:p-2 lg:h-[max(13vw,11rem)]">
        <div className="grid h-full grid-cols-[1fr_1fr_1fr_1.4fr] grid-rows-[auto_minmax(0,1fr)] gap-1.5 lg:gap-2">
          <div className={tile}>
            <span data-in data-count={50000} className={value}>50,000</span>
            <span data-in className={label}>records</span>
            <Unloaded x={0.03} />
          </div>
          <div className={tile}>
            <span data-in className={value}>
              <span data-count={85}>85</span>%+
            </span>
            <span data-in className={label}>less wait</span>
            <Unloaded x={0.25} />
          </div>
          <div className={tile}>
            {/* load time, falling */}
            <svg viewBox="0 0 60 16" className="h-3.5 w-full overflow-visible lg:h-[max(1vw,0.875rem)]" fill="none">
              <path data-spark pathLength={1} strokeDasharray={1} d="M1 2 L12 3.5 L22 2.5 L33 9 L44 12.5 L58 13.5" className="stroke-brand" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
              <circle data-dot cx={58} cy={13.5} r={2.6} className="fill-white" />
            </svg>
            <span data-in className={label}>load time</span>
            <Unloaded x={0.47} />
          </div>

          <div className="relative row-span-2 overflow-hidden">
            {/* six rows in the space of five: the sixth slides up into view as the list moves */}
            <div data-records className="flex h-[120%] flex-col">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} data-row className="flex h-1/6 items-center gap-1.5 border-b border-white/[0.07]">
                  <span data-id className="w-9 shrink-0 font-mono text-[10px] leading-none text-white/65 tabular-nums lg:w-[max(3vw,2.5rem)] lg:text-[max(0.7vw,0.6875rem)]">
                    {record(n).id}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span data-name className="block h-1.5 rounded-full bg-white/40" style={{ width: record(n).width }} />
                  </span>
                  <span className="size-1.5 shrink-0 rounded-full bg-brand" />
                </div>
              ))}
            </div>
            <span className="absolute inset-0 flex flex-col justify-between">
              {ROWS.map((w) => (
                <span key={w} className="relative h-[13%]" style={{ width: `${w}%` }}>
                  <Unloaded x={0.68} />
                </span>
              ))}
            </span>
          </div>

          <div className="col-span-3 flex items-end gap-1">
            {BARS.map((h, i) => (
              <span key={i} className="relative h-full flex-1">
                <span data-up className={`absolute inset-x-0 bottom-0 origin-bottom rounded-[4px] ${i === BARS.length - 1 ? "bg-brand" : "bg-white/40"}`} style={{ height: `${h}%` }} />
                <span className="absolute inset-x-0 bottom-0" style={{ height: `${h}%` }}>
                  <Unloaded x={0.03 + i * 0.073} />
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="border-t border-white/10 px-3.5 py-3 short:py-2 sideways:py-2 lg:px-4">{result}</div>
    </div>
  );
}
