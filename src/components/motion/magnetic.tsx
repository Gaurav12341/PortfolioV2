"use client";

import * as React from "react";
import { motion, useMotionValue, useSpring } from "motion/react";
import { useReducedMotionSafe } from "@/hooks/use-reduced-motion-safe";

type MagneticProps = {
  children: React.ReactNode;
  className?: string;
  /** Maximum pull in px. Keep it subtle. */
  strength?: number;
};

/**
 * Subtle pull toward the pointer while hovering. Critically damped spring, so
 * it settles without bouncing. Off on touch devices and under reduced motion.
 */
export function Magnetic({ children, className = "inline-block", strength = 6 }: MagneticProps) {
  const ref = React.useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionSafe();
  const [finePointer, setFinePointer] = React.useState(false);

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 260, damping: 32, mass: 0.6 });
  const sy = useSpring(y, { stiffness: 260, damping: 32, mass: 0.6 });

  React.useEffect(() => {
    setFinePointer(window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  }, []);

  const enabled = finePointer && !reduce;

  const reset = () => {
    x.set(0);
    y.set(0);
  };
  const clamp = (v: number) => Math.max(-strength, Math.min(strength, v));
  const onMove = (e: React.PointerEvent) => {
    // React bubbles events from portals (e.g. a modal a child opens) through
    // here too: only follow the pointer while it is really over this element
    if (!ref.current?.contains(e.target as Node)) return reset();
    const r = ref.current.getBoundingClientRect();
    x.set(clamp(((e.clientX - (r.left + r.width / 2)) / (r.width / 2)) * strength));
    y.set(clamp(((e.clientY - (r.top + r.height / 2)) / (r.height / 2)) * strength));
  };

  return (
    <motion.div
      ref={ref}
      className={className}
      style={enabled ? { x: sx, y: sy } : undefined}
      onPointerMove={enabled ? onMove : undefined}
      onPointerLeave={enabled ? reset : undefined}
    >
      {children}
    </motion.div>
  );
}
