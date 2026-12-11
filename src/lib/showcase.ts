import { scrollToTarget } from "@/lib/scroll";

/** Fired to open one Work Projects case study (detail: its slug). */
export const SHOWCASE_SELECT = "showcase:select";

/** Open a case study in the Work Projects carousel and scroll to it. */
export function showCaseStudy(slug: string) {
  window.dispatchEvent(new CustomEvent<string>(SHOWCASE_SELECT, { detail: slug }));
  scrollToTarget("#projects");
}
