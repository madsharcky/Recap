// Pure banner logic (issue #134, issue #173) — the informational cookie/usage notice shown on
// the homepage only. The banner is informational, not a consent gate: it states
// that the site uses no cookies and no advertising trackers, links to the legal
// page, and auto-dismisses after 10 seconds. It is a framed toast (an overlay, not
// an in-flow band) with an OK button that dismisses it. No localStorage persistence —
// the banner shows on each homepage visit.

// The legal page the banner points at (issue #133).
export const LEGAL_HREF = "/legal";

// Auto-dismiss timing: the toast hides after a fixed 10-second timer.
export const AUTO_DISMISS_MS = 10000;

export const BANNER_COPY = {
  text: "This site never uses cookies — no advertising trackers, just cookie-less analytics by Cloudflare Web Analytics.",
  linkHref: LEGAL_HREF,
  linkLabel: "Read our legal page",
};

// Label on the toast's dismiss button.
export const BANNER_OK_LABEL = "OK";
