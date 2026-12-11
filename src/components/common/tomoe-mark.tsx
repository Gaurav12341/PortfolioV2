import { cn } from "@/lib/utils";

/**
 * A tiny three-tomoe Sharingan used as a status mark (in place of the usual
 * pulsing green "online" dot), echoing the collab eye in the footer. Turns
 * slowly; still under reduced motion. Sized by the parent's font size (1em)
 * unless a size class is given. Pure SVG + CSS: no JS, no blur.
 */
export function TomoeMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={cn("size-[1em] shrink-0", className)}>
      {/* iris */}
      <circle cx="12" cy="12" r="11" className="fill-brand" />
      <circle cx="12" cy="12" r="11" fill="none" stroke="rgb(0 0 0 / 0.55)" strokeWidth="1.2" />
      {/* the ring the tomoe sit on */}
      <circle cx="12" cy="12" r="6.4" fill="none" stroke="rgb(0 0 0 / 0.35)" strokeWidth="0.7" />
      <g className="origin-center motion-safe:animate-[spin_6s_linear_infinite]" style={{ transformBox: "view-box" }}>
        {[0, 120, 240].map((a) => (
          <g key={a} transform={`rotate(${a} 12 12)`} fill="#120a0c">
            {/* head + a tapering tail trailing back along the ring (it turns clockwise) */}
            <circle cx="12" cy="5.6" r="2.1" />
            <path d="M12 3.5Q7.7 3.6 6.6 7.9Q8.3 5.9 10.4 7Z" />
          </g>
        ))}
      </g>
      {/* pupil */}
      <circle cx="12" cy="12" r="2.4" fill="#120a0c" />
    </svg>
  );
}
