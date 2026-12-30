"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import Preloader from "./preloader";
import { getLenis } from "@/lib/scroll";

export const INTRO_KEY = "gr-intro-seen";

/**
 * Runs before first paint (inlined in <head>). Decides whether the intro
 * plays this visit:
 *  - skipped if it already played in this browser session, or under
 *    prefers-reduced-motion → <html data-intro="skip"> (CSS hides it)
 *  - otherwise <html class="is-intro">: page scroll locked and the hero's
 *    CSS entrance animations held until the curtain lifts.
 *
 * It is also the way out when the loader never comes to life, which would leave
 * the page covered for good: if one of the site's scripts fails to load, or the
 * loader still isn't running after 10 s, <html data-intro="failed"> lifts the
 * curtain with CSS alone (globals.css). A loader that runs sets data-intro="on"
 * first, so a normal visit never sees any of this.
 */
export const introBootScript = `(function(){try{var d=document.documentElement;if(sessionStorage.getItem('${INTRO_KEY}')||matchMedia('(prefers-reduced-motion: reduce)').matches){d.dataset.intro='skip'}else{d.classList.add('is-intro');var f=function(){if(!d.dataset.intro){d.dataset.intro='failed';d.classList.remove('is-intro')}};setTimeout(f,10000);addEventListener('error',function(e){var t=e.target;if(t&&t.tagName==='SCRIPT'&&/\\/_next\\/static\\//.test(t.src))setTimeout(f,2500)},true)}}catch(e){document.documentElement.dataset.intro='skip'}})();`;

/** Mounts the Preloader for the first visit of a session and releases the page after. */
export function IntroGate() {
  const [show, setShow] = useState(true);
  /** Skipped visits unmount at once: an exit animation would keep the loader
      running, and its release() would reset the visitor's scroll position. */
  const [skipped, setSkipped] = useState(false);

  useEffect(() => {
    const d = document.documentElement.dataset;
    // "failed": the scripts did arrive in the end, but the curtain is already up
    if (d.intro === "skip" || d.intro === "failed") setSkipped(true);
    else {
      d.intro = "on";
      getLenis()?.stop();
    }
  }, []);

  const release = useCallback(() => {
    const d = document.documentElement;
    d.classList.remove("is-intro"); // hero entrance starts as the curtain lifts
    try {
      sessionStorage.setItem(INTRO_KEY, "1");
    } catch {
      /* private mode */
    }
    // a deep link (/#work) has already put the page on its section
    if (!window.location.hash) window.scrollTo(0, 0);
    getLenis()?.start();
  }, []);

  const done = useCallback(() => setShow(false), []);

  if (skipped) return null;
  return <AnimatePresence>{show && <Preloader onExitStart={release} onComplete={done} />}</AnimatePresence>;
}
