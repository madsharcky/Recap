/* eslint-disable @next/next/no-img-element -- the design kit is plain files from public/assets, not next/image; the hero and category photographs are kit-rendered images. */
/*
  Destinations (brand guideline: the five-section nav) — the four kinds of trip
  and every destination listed in the content module, in the business's own voice.
  Nothing invented: every place name comes from the module's category lists.
*/
import Link from "next/link";
import type { CSSProperties } from "react";
import Moments from "@/components/moments";
import { COPY, CATEGORIES, CONTACTS } from "@/lib/content";
import { pageMetadata } from "@/lib/seo";


export const metadata = pageMetadata({
  title: "Tours across Kenya",
  description: COPY.destinations.lead,
  path: "/destinations",
});

const IMAGE_STYLE = {
  "--ly-pos": "50% 50%",
  "--ly-pos-phone": "50% 50%",
} as CSSProperties;

export default function Destinations() {
  const c = COPY.destinations;
  return (
    <>
      {/* the hero — the words on the left, the photograph on the right */}
      <section className="hero hero--split" data-enter aria-labelledby="hero-h">
        <div className="wrap">
          <div className="hero-text grid hero__grid">
            <div className="hero__text span-5">
              <p className="hero__kicker">
                <span className="dot" aria-hidden="true"></span>
                {c.kicker}
              </p>
              <h1 id="hero-h">{c.h1}</h1>
              <p className="hero__lead">{c.lead}</p>
              <div className="btn-row">
                <Link className="btn btn--primary" href="/tours">
                  {c.heroActions.tours}
                </Link>
                <Link className="btn btn--secondary" href="/contact">
                  {c.heroActions.quote}
                </Link>
              </div>
            </div>
            <div className="hero__media span-6 start-7">
              <img
                src={CATEGORIES[0].photo.src}
                alt={CATEGORIES[0].photo.alt}
                fetchPriority="high"
                style={IMAGE_STYLE}
              />
            </div>
          </div>
        </div>
      </section>

      {/* one section per category: its places, its blurb, its links to the tours */}
      {CATEGORIES.map((category) => (
        <section
          className="section split"
          key={category.id}
          id={`cat-${category.id}`}
          aria-labelledby={`cat-${category.id}-h`}
        >
          <div className="wrap grid">
            <div className="split__text">
              <div className="section-head">
                <h2 id={`cat-${category.id}-h`}>{category.name}</h2>
                <p>{category.blurb}</p>
              </div>
              <ul className="checklist">
                {category.destinations.map((destination) => (
                  <li key={destination}>{destination}</li>
                ))}
              </ul>
              <Link className="btn btn--secondary" href="/tours">
                See the tours
              </Link>
            </div>
            <div className="split__photo">
              <img
                className="split-photo"
                src={category.photo.src}
                alt={category.photo.alt}
                style={IMAGE_STYLE}
                loading="lazy"
              />
            </div>
          </div>
        </section>
      ))}

      {/* the closing call — the one booking surface of the page */}
      <Moments />
      <section className="section statement" id="closing" data-moment="word-highlight" aria-label={c.closingHeading}>
        <div className="wrap">
          <p className="t-label">{c.closingHeading}</p>
          <p className="mo-wh__text">
            Tell us your dates and your budget — we reply on{" "}
            <strong>WhatsApp</strong>.
          </p>
          <p className="deposit-line"><b>{c.closingDeposit}</b></p>
          <div className="btn-row">
            <a className="btn btn--primary" href={CONTACTS.whatsapp.href} data-placeholder="">
              Ask on WhatsApp
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
