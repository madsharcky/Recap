"use client";

/* eslint-disable @next/next/no-img-element -- the kit's icon is a plain SVG file in public/assets, not an image to optimise */

import { useEffect, useRef } from "react";
import { CONTACTS } from "@/lib/content";
import { rideBottom } from "@/scripts/whatsapp-ride.mjs";

/*
  The persistent WhatsApp element (brief Q18: WhatsApp is the primary enquiry
  channel, visible throughout). It is the only place the WhatsApp green appears
  (CODING_STANDARDS, #15) — the glyph is the kit's own full-colour icon
  (assets/ui/icons/whatsapp.svg), never redrawn.

  The number is a stand-in until the client supplies the official one; the
  placeholder value comes from the content module, 0000000000 — deliberately
  not a real-format number.

  Issue #197: the button stays fixed bottom-right and never overlaps the footer.
  When the footer enters the viewport the button rides up, its bottom edge flush
  with the footer's top edge (scroll back up and it settles back to the CSS base).
  The ride math lives in scripts/whatsapp-ride.mjs and is unit-tested there; this
  component only reads the live geometry and applies the returned offset.
*/
export default function WhatsAppButton() {
  const ref = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const footer = document.querySelector("footer.closing");
      if (!footer) {
        el.style.bottom = "";
        return;
      }
      const ride = rideBottom({
        footerTop: footer.getBoundingClientRect().top,
        viewportHeight: window.innerHeight,
        buttonHeight: el.getBoundingClientRect().height,
      });
      el.style.bottom = ride === null ? "" : `${ride}px`;
    };

    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <a
      ref={ref}
      className="wa"
      href={CONTACTS.whatsapp.href}
      aria-label="Chat with RECAP on WhatsApp (number to be confirmed)"
      data-placeholder=""
    >
      <img src="/assets/ui/icons/whatsapp.svg" alt="" width={30} height={30} />
    </a>
  );
}
