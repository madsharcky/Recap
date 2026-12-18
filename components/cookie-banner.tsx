"use client";

/*
  The informational cookie/usage banner — homepage only. It states the site never
  uses cookies and uses cookie-less Cloudflare Web Analytics, links to /legal, and
  auto-disappears after 10 seconds of inactivity. It is informational, not a consent
  gate: no accept button, no gating of the beacon, no localStorage persistence —
  the banner shows on each homepage visit and re-appears after 10 seconds of
  inactivity. The copy, legal link and timing live in scripts/banner.mjs and are
  unit-tested there (scripts/banner.test.js).
*/
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BANNER_COPY,
  AUTO_DISMISS_MS,
  isIdlePastAutoDismiss,
} from "@/scripts/banner.mjs";

export default function CookieBanner() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(true);
  const lastInteraction = useRef<number>(0);

  useEffect(() => {
    lastInteraction.current = Date.now();
    const recordInteraction = () => {
      lastInteraction.current = Date.now();
    };
    window.addEventListener("pointermove", recordInteraction, { passive: true });
    window.addEventListener("pointerdown", recordInteraction, { passive: true });
    window.addEventListener("keydown", recordInteraction, { passive: true });
    window.addEventListener("scroll", recordInteraction, { passive: true });
    window.addEventListener("touchstart", recordInteraction, { passive: true });

    const interval = setInterval(() => {
      const now = Date.now();
      if (isIdlePastAutoDismiss(now, lastInteraction.current, AUTO_DISMISS_MS)) {
        // Idle for 10s — flip the visibility and restart the inactivity clock,
        // so the banner re-appears after another 10 seconds of inactivity.
        setVisible((v) => !v);
        lastInteraction.current = now;
      }
    }, 250);

    return () => {
      window.removeEventListener("pointermove", recordInteraction);
      window.removeEventListener("pointerdown", recordInteraction);
      window.removeEventListener("keydown", recordInteraction);
      window.removeEventListener("scroll", recordInteraction);
      window.removeEventListener("touchstart", recordInteraction);
      clearInterval(interval);
    };
  }, []);

  if (pathname !== "/") return null;

  return (
    <section
      className="cookie-banner"
      aria-label="Cookie and analytics notice"
      aria-hidden={visible ? undefined : "true"}
    >
      <div className="wrap">
        <p
          className="cookie-banner__text"
          role="status"
          aria-live="polite"
          data-cookie-banner=""
          data-visible={visible ? "true" : "false"}
        >
          {BANNER_COPY.text}{" "}
          <Link href={BANNER_COPY.linkHref}>{BANNER_COPY.linkLabel}</Link>
        </p>
      </div>
    </section>
  );
}
