import type { NextRequest } from "next/server";

/**
 * Keeps bots from using the collab form to fill the inbox and burn the email quota.
 * Three cheap checks, no captcha and nothing for a visitor to notice:
 *  - the request has to come from a page of this site
 *  - a field people can't see has to be empty (see collab-modal.tsx)
 *  - a handful of tries per visitor, then a pause
 *
 * The counter lives in the server's memory, so each server instance has its own and
 * a restart clears it. That stops the usual form bots; a flood from many addresses
 * would need a rate-limit rule in Vercel's firewall.
 */

/** Name of the trap field. Not a word browsers autofill, so real visitors never trip it. */
export const TRAP_FIELD = "second_note";

const MAX_TRIES = 5;
export const WINDOW_S = 10 * 60;

/** Browsers send Origin with every POST and pages can't fake it. Compared with the host asked for, so previews and localhost work too. */
export function isSameSite(req: NextRequest) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false; // "null", from a sandboxed frame
  }
}

/** Who is asking. Vercel sets these headers itself; one IPv6 visitor owns a whole /64, so count that as one. */
function visitor(req: NextRequest) {
  const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  return ip.includes(":") && !ip.includes(".") ? ip.split(":").slice(0, 4).join(":") : ip;
}

const tries = new Map<string, number[]>();

/** Counts this try. True once a visitor has used up theirs for the last ten minutes. */
export function isOverLimit(req: NextRequest, now = Date.now()) {
  const since = now - WINDOW_S * 1000;
  if (tries.size > 500) for (const [who, at] of tries) if (at[at.length - 1] < since) tries.delete(who);
  const who = visitor(req);
  const recent = (tries.get(who) ?? []).filter((t) => t > since);
  if (recent.length >= MAX_TRIES) return true; // refused tries don't count, or the pause would never end
  tries.set(who, [...recent, now]);
  return false;
}
