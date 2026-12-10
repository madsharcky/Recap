// Pure banner logic (issue #134) — the informational cookie/usage notice shown on
// the homepage only. The banner is informational, not a consent gate: it states
// that the site uses no cookies and no advertising trackers, links to the legal
// page, and auto-disappears after 10 seconds. No localStorage persistence — the
// banner shows on each homepage visit.

// The legal page the banner points at (issue #133).
export const LEGAL_HREF = "/legal";

// Auto-dismiss timing: the banner hides after 10 seconds of inactivity.
export const AUTO_DISMISS_MS = 10000;

export const BANNER_COPY = {
  text: "This site never uses cookies — no advertising trackers, just cookie-less analytics by Cloudflare Web Analytics.",
  linkHref: LEGAL_HREF,
  linkLabel: "Read our legal page",
};

// Pure predicate: has the user been idle for at least `thresholdMs`?
export function isIdlePastAutoDismiss(now, lastInteraction, thresholdMs = AUTO_DISMISS_MS) {
  return now - lastInteraction >= thresholdMs;
}
