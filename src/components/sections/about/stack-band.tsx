"use client";

import * as React from "react";
import { useInView } from "motion/react";
import { Reveal, RevealItem } from "@/components/motion";
import { useReducedMotionSafe } from "@/hooks/use-reduced-motion-safe";
import { cn } from "@/lib/utils";
import { VscAzure } from "react-icons/vsc";
import { Boxes, FileSearch, FlaskConical, Layers } from "lucide-react";
import {
  siApachekafka,
  siClaude,
  siDocker,
  siDotnet,
  siFastapi,
  siGoogle,
  siGooglecloud,
  siGithubactions,
  siGraphql,
  siKubernetes,
  siModelcontextprotocol,
  siMongodb,
  siNextdotjs,
  siNodedotjs,
  siOpenapiinitiative,
  siPostgresql,
  siPython,
  siQdrant,
  siReact,
  siRedis,
  siTailwindcss,
  siTypescript,
  type SimpleIcon,
} from "simple-icons";

/** Named imports keep the rest of simple-icons out of the build. */
const icons: Record<string, SimpleIcon> = {
  siApachekafka,
  siClaude,
  siDocker,
  siDotnet,
  siFastapi,
  siGoogle,
  siGooglecloud,
  siGithubactions,
  siGraphql,
  siKubernetes,
  siModelcontextprotocol,
  siMongodb,
  siNextdotjs,
  siNodedotjs,
  siOpenapiinitiative,
  siPostgresql,
  siPython,
  siQdrant,
  siReact,
  siRedis,
  siTailwindcss,
  siTypescript,
};

type Group = {
  readonly group: string;
  readonly items: readonly { readonly name: string; readonly icon?: string }[];
};

/**
 * Icons simple-icons doesn't carry: Azure (removed there at Microsoft's
 * request; this is the official mark from react-icons/vsc) and line icons
 * for skills that aren't brands.
 */
const extra: Record<string, React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>> = {
  azure: VscAzure,
  cluster: Boxes,
  rag: FileSearch,
  evals: FlaskConical,
  lora: Layers,
};

function Logo({ name }: { name?: string }) {
  const Extra = name ? extra[name] : undefined;
  if (Extra) return <Extra aria-hidden className="size-4 shrink-0" />;
  const icon = name ? icons[name] : undefined;
  if (!icon) return null;
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4 shrink-0 fill-current">
      <path d={icon.path} />
    </svg>
  );
}

/** How long each group holds the spotlight. */
const SPOTLIGHT_MS = 2600;

/**
 * Grouped stack as a spec sheet: one column per group, everything on screen
 * at once (no marquee, Ctrl+F friendly). Columns rise in one after another;
 * then a spotlight walks the groups: the lit group's rule fills, its chips
 * pick up the accent and their logos colour in. Hovering or focusing a group
 * holds the spotlight on it. Runs only on screen; static under reduced motion.
 */
export function StackBand({ groups }: { groups: readonly Group[] }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.3 });
  const reduce = useReducedMotionSafe();
  const [active, setActive] = React.useState<number | null>(null);
  const [held, setHeld] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (reduce || !inView || held !== null) return;
    const id = window.setInterval(() => setActive((a) => ((a ?? -1) + 1) % groups.length), SPOTLIGHT_MS);
    return () => window.clearInterval(id);
  }, [reduce, inView, held, groups.length]);

  const lit = held ?? active;

  return (
    <section aria-labelledby="stack-title" className="mt-12 md:mt-28">
      <div ref={ref} className="container-page">
        <h3 id="stack-title" className="text-h3 font-semibold">
          Stack
        </h3>

        <Reveal stagger={0.08} className="mt-8 grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2 md:gap-y-8 md:grid-cols-3 lg:grid-cols-5">
          {groups.map((g, gi) => {
            const on = lit === gi;
            return (
              <RevealItem key={g.group}>
                <div
                  onPointerEnter={() => setHeld(gi)}
                  onPointerLeave={() => setHeld(null)}
                  onFocus={() => setHeld(gi)}
                  onBlur={() => setHeld(null)}
                >
                  <p className="flex items-baseline gap-2 font-mono text-xs">
                    <span className={cn("tabular-nums transition-colors duration-500", on ? "text-accent-text" : "text-muted-foreground/70")}>
                      {String(gi + 1).padStart(2, "0")}
                    </span>
                    <span className={cn("uppercase tracking-[0.16em] transition-colors duration-500", on ? "text-foreground" : "text-accent-text")}>
                      {g.group}
                    </span>
                  </p>
                  {/* rule: fills with the accent while the group is lit */}
                  <span aria-hidden className="relative mt-3 block h-px w-full overflow-hidden bg-line-strong">
                    <span
                      className={cn(
                        "absolute inset-0 origin-left bg-brand transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]",
                        on ? "scale-x-100" : "scale-x-0",
                      )}
                    />
                  </span>
                  <ul aria-label={g.group} className="mt-4 flex flex-wrap gap-2 lg:flex-col lg:items-start">
                    {g.items.map((it, ii) => (
                      <li
                        key={it.name}
                        className={cn(
                          "inline-flex h-8 items-center gap-2 whitespace-nowrap rounded-full border bg-surface-solid/70 px-3 font-mono text-xs text-foreground transition-[border-color,color,transform] duration-500",
                          on ? "border-brand/60 lg:translate-x-1" : "border-line",
                        )}
                        // the spotlight runs down the column, chip by chip
                        style={{ transitionDelay: on ? `${ii * 60}ms` : "0ms" }}
                      >
                        <span className={cn("transition-colors duration-500", on ? "text-accent-text" : "text-muted-foreground")}>
                          <Logo name={it.icon} />
                        </span>
                        {it.name}
                      </li>
                    ))}
                  </ul>
                </div>
              </RevealItem>
            );
          })}
        </Reveal>
      </div>
    </section>
  );
}
