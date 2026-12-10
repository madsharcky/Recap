/* eslint-disable @next/next/no-img-element -- the design kit is plain files from public/assets, not next/image; the hero photograph is kit-rendered. */
/*
  Legal and site information — who is responsible for what on this website, the
  general site information (purpose, data handling, no guarantees, launch-phase
  placeholder disclaimers), and the builder credit for Hailight. The clauses are
  content, not decoration: Hailight is not responsible for any content or contracts
  — that sits purely with RECAP Tours and Travel. Built on the same skeleton as the
  other public pages: the hero, the content, and the closing call. The wording lives
  in lib/content.ts; the page carries no legal copy of its own.
*/

import Link from "next/link";
import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Moments from "@/components/moments";
import { COPY, HERO_PHOTO } from "@/lib/content";

export const metadata: Metadata = {
  title: "Legal — RECAP Tours and Travel",
  description: "Who is responsible for what on this website, how its content is presented, and what RECAP Tours and Travel does and does not guarantee.",
};

const IMAGE_STYLE = {
  "--ly-pos": "50% 50%",
  "--ly-pos-phone": "50% 50%",
} as CSSProperties;

export default function LegalPage() {
  const c = COPY.legal;

  const CLAUSES = [
    { id: "purpose", heading: c.purposeHeading, body: c.purpose },
    { id: "data", heading: c.dataHeading, body: c.data },
    { id: "guarantees", heading: c.guaranteeHeading, body: c.guarantees },
    { id: "placeholder", heading: c.placeholderHeading, body: c.placeholder },
    { id: "responsibility", heading: c.responsibilityHeading, body: c.responsibility },
  ];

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
              <p className="hero__fact">{c.fact}</p>
              <div className="btn-row">
                <Link className="btn btn--primary" href="/contact">{c.heroActions.quote}</Link>
                <Link className="btn btn--secondary" href="/tours">{c.heroActions.tours}</Link>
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

      {/* the clauses — one term and its words per topic, two screens of content */}
      <section className="section" id="legal" style={{ "--h": 2 } as CSSProperties} aria-labelledby="legal-h">
        <div className="wrap">
          <div className="section-head">
            <h2 id="legal-h">{c.sectionHeading}</h2>
          </div>
          <dl className="legal-list">
            {CLAUSES.map((s) => (
              <div className="legal-item" key={s.id}>
                <dt className="legal-q">{s.heading}</dt>
                <dd className="legal-a">{s.body}</dd>
              </div>
            ))}
          </dl>

          {/* the builder credit — Hailight built this site; it is not responsible */}
          <div className="legal-builder">
            <p className="t-label">Builder</p>
            <p className="legal-builder__credit">{c.builderCredit}</p>
            <ul className="legal-builder__contacts">
              <li><a href={`mailto:${c.builderEmail}`}>{c.builderEmail}</a></li>
              <li><a href="https://www.hailight.ch" target="_blank" rel="noreferrer">{c.builderWebsite}</a></li>
            </ul>
          </div>
        </div>
      </section>

      {/* the closing call — the one booking surface of the page */}
      <Moments />
      <section className="section statement" id="closing" data-moment="word-highlight" aria-label={c.closingHeading}>
        <div className="wrap">
          <p className="t-label">{c.closingHeading}</p>
          <p className="mo-wh__text">{c.closingText}</p>
          <div className="btn-row">
            <Link className="btn btn--primary" href="/contact">{c.heroActions.quote}</Link>
          </div>
        </div>
      </section>
    </>
  );
}
