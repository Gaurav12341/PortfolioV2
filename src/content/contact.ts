/**
 * Booking / contact copy (PHASES.md · Phase 7). Edit here, not in the
 * component. Keep em-dashes out of visible copy.
 */
export const contact = {
  heading: "Hiring for backend or AI? Let's talk.",
  sub: "Pick a 30-minute slot, or reach me directly. Expect a reply within 24–48 hours.",
  badge: "Available for Backend, AI & Full-stack roles",

  /**
   * Booking card illustration (night workstation). The motion layer in
   * components/sections/contact/workspace-motion.tsx is drawn in this
   * image's pixel space: replacing the image means re-placing its shapes.
   * Build commands: docs/SEQUENCE.md → "Other portraits".
   */
  portrait: {
    src: "/images/workspace.webp",
    srcSmall: "/images/workspace-sm.webp",
    width: 1448,
    height: 1086,
    alt: "Illustration of Gaurav Raj from behind at his desk at night, code and a system diagram on two monitors, city lights outside",
  },

  /** Clicking one prefills the notes field in the Cal.com booking form. */
  topics: ["Full-time role", "Referral", "AI collab", "Just saying hi"],

  /** Cal.com event slug (event type must exist on the account). */
  calEvent: "30min",
} as const;
