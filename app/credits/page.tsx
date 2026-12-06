/* eslint-disable @next/next/no-img-element -- the design kit is plain files from public/assets, not next/image; the hero photograph is kit-rendered. */
import Link from "next/link";
import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Moments from "@/components/moments";
import { PHOTOS, HERO_PHOTO, COPY } from "@/lib/content";

/*
  Photograph credits — the stand-in frames the pages carry, credited to their
  photographers and licences. The client's own photographs replace them one for
  one before launch (spec, imagery; CODING_STANDARDS). Built on the same skeleton as
  the other public pages: the hero, the credits list and the closing call.
*/

export const metadata: Metadata = {
  title: "Photograph credits — RECAP Tours and Travel",
  description: "The photographers, licences and source pages of the stand-in photographs on the RECAP Tours and Travel website.",
};

const IMAGE_STYLE = {
  "--ly-pos": "50% 50%",
  "--ly-pos-phone": "50% 50%",
} as CSSProperties;

export default function CreditsPage() {
  const photos = Object.values(PHOTOS);
  const c = COPY.credits;

  return (
    <>
      {/* the hero — the words on the left, the site's hero photograph on the right */}
      <section className="hero hero--split" data-enter aria-labelledby="hero-h">
        <div className="wrap">
          <div className="hero-text grid hero__grid">
            <div className="hero__text span-5">
              <p className="hero__kicker"><span className="dot" aria-hidden="true"></span>{c.kicker}</p>
              <h1 id="hero-h">{c.h1}</h1>
              <p className="hero__lead">{c.lead}</p>
              <div className="btn-row">
                <Link className="btn btn--primary" href="/tours">{c.heroActions.tours}</Link>
                <Link className="btn btn--secondary" href="/contact">{c.heroActions.quote}</Link>
              </div>
            </div>
            <div className="hero__media span-6 start-7">
              <img
                src={HERO_PHOTO.src}
                alt={HERO_PHOTO.alt}
                fetchPriority="high"
                style={IMAGE_STYLE}
              />
            </div>
          </div>
        </div>
      </section>

      {/* the credits list — one line per frame: photographer, licence and source */}
      <section className="section" id="credits" aria-labelledby="credits-h">
        <div className="wrap">
          <div className="section-head">
            <h2 id="credits-h">{c.listHeading}</h2>
          </div>
          <ul className="credits-list">
            {photos.map((p) => (
              <li key={p.src}>
                <a href={p.page} target="_blank" rel="noreferrer">
                  {p.by}
                </a>
                , <a href={p.licenceUrl} target="_blank" rel="noreferrer">{p.licence}</a>
                <span className="muted"> — {p.alt}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* the closing call — the one booking surface of the page */}
      <Moments />
      <section className="section statement" id="closing" data-moment="word-highlight" aria-label="Ready to plan it with us?">
        <div className="wrap">
          <p className="t-label">{c.closingHeading}</p>
          <p className="mo-wh__text">Tell us your dates and your budget — we reply on <strong>WhatsApp</strong>.</p>
          <div className="btn-row">
            <Link className="btn btn--primary" href="/contact">{c.heroActions.quote}</Link>
          </div>
        </div>
      </section>
    </>
  );
}
