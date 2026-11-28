"use client";

import { useEffect } from "react";

/*
  The design kit's creative moments (taste-skill, references/moments.md): one or two
  per page. The kit's own pattern loads moments.js after the page is up — the layout
  does that with an afterInteractive script tag — but on a hydrated client page that
  mounts the moment on the server-rendered elements before hydration replaces them,
  and the moment is forever gone. So this component is the page's hook: it appends the
  moments.js module inside a post-hydration effect, where the section elements are the
  ones React actually kept.

  Deliberately not next/script: the moments loader expects a plain module script tag
  and links its own moment.css — that is the kit's own documented boot path.
*/
export default function Moments() {
  useEffect(() => {
    if (document.querySelector('[data-moment]') === null) return;
    if (document.querySelector('script[data-moments-loader]')) return;
    const s = document.createElement("script");
    s.type = "module";
    s.src = "/assets/moments/moments.js";
    s.dataset.momentsLoader = "1";
    document.head.appendChild(s);
    return () => {
      try {
        const mod = s.dataset.momentsLoader === "1";
        if (mod) {
          // no destroy path in the module — the moment's scrub is destroyed on unmount
          s.remove();
        }
      } catch {
        /* already gone */
      }
    };
  }, []);
  return null;
}
