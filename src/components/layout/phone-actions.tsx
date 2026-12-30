"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Download } from "lucide-react";
import { RESUME_PATH } from "@/lib/constants";
import { trackResumeDownload } from "@/lib/analytics";
import { scrollToTarget } from "@/lib/scroll";
import { cn } from "@/lib/utils";

/**
 * Phones: a small floating "Résumé / Book a call" bar, because the résumé is
 * otherwise inside the menu once the hero has scrolled away. On the home page
 * it shows from Work to the end of Experience (never over the hero, the scroll
 * sequence, the full-height portrait or Contact); on case studies, after the
 * first screen.
 */
export function PhoneActions() {
  const pathname = usePathname();
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const phone = window.matchMedia("(max-width: 767px)");
    let raf = 0;
    const measure = () => {
      raf = 0;
      if (!phone.matches) return setShown(false);
      const vh = window.innerHeight;
      const from = document.getElementById("work");
      const to = document.getElementById("contact") ?? document.querySelector("footer");
      const started = from ? from.getBoundingClientRect().top < vh * 0.5 : window.scrollY > vh * 0.8;
      const ended = !!to && to.getBoundingClientRect().top < vh * 0.9;
      const stage = document.querySelector("[data-full-stage]")?.getBoundingClientRect();
      const covers = !!stage && stage.top < vh * 0.4 && stage.bottom > vh * 0.6;
      setShown(started && !ended && !covers);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [pathname]);

  return (
    <div
      inert={!shown}
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex justify-center transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none md:hidden",
        shown ? "translate-y-0 opacity-100" : "translate-y-[150%] opacity-0",
      )}
    >
      <aside
        aria-label="Quick actions"
        className="pointer-events-auto flex gap-1 rounded-full border border-line-strong bg-surface-solid p-1 shadow-[0_10px_30px_-10px_rgb(0_0_0/0.55)]"
      >
        <a
          href={RESUME_PATH}
          download="Gaurav-Raj-Resume.pdf"
          onClick={() => trackResumeDownload("phone-bar")}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-medium text-brand-fg active:scale-[0.97]"
        >
          Résumé
          <Download aria-hidden className="size-4" />
        </a>
        <Link
          href="/#contact"
          onClick={(e) => {
            if (pathname !== "/") return; // let the link navigate
            e.preventDefault();
            scrollToTarget("#contact");
          }}
          className="inline-flex h-11 items-center rounded-full px-5 text-sm font-medium text-foreground active:scale-[0.97]"
        >
          Book a call
        </Link>
      </aside>
    </div>
  );
}
