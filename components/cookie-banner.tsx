"use client";

/*
  The informational cookie/usage banner — homepage only, as a framed toast. It states the site never
  uses cookies and uses cookie-less Cloudflare Web Analytics, links to /legal, and
  auto-dismisses after 10 seconds on a fixed timer. It is informational, not a consent
  gate: no accept button, no gating of the beacon, no localStorage persistence —
  the toast shows on each homepage visit and dismisses itself (or via its OK button) after
  10 seconds. The copy, legal link and timing live in scripts/banner.mjs and are
  unit-tested there (scripts/banner.test.js).
*/
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BANNER_COPY,
  AUTO_DISMISS_MS,
  BANNER_OK_LABEL,
} from "@/scripts/banner.mjs";

export default function CookieBanner() {
  const pathname = usePathname();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDismissed(true), AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, []);

  if (pathname !== "/" || dismissed) return null;

  return (
    <section
      className="cookie-banner"
      role="status"
      aria-live="polite"
      aria-label="Cookie and analytics notice"
      data-cookie-banner=""
    >
      <p className="cookie-banner__text">
        {BANNER_COPY.text}{" "}
        <Link href={BANNER_COPY.linkHref}>{BANNER_COPY.linkLabel}</Link>
      </p>
      <button
        type="button"
        className="cookie-banner__ok"
        onClick={() => setDismissed(true)}
      >
        {BANNER_OK_LABEL}
      </button>
    </section>
  );
}
