/*
  Legal and site information — who is responsible for what on this website, the
  general site information (purpose, data handling, no guarantees, launch-phase
  placeholder disclaimers), and the builder credit for Hailight. The clauses are
  content, not decoration: Hailight is not responsible for any content or contracts
  — that sits purely with RECAP Tours and Travel. Built on the same skeleton as the
  other public pages: the hero, the content, and the closing call — with no hero
  photograph (a quiet type-only hero). The wording lives in lib/content.ts; the page
  carries no legal copy of its own.
*/

import Link from "next/link";
import type { Metadata } from "next";
import Moments from "@/components/moments";
import { COPY } from "@/lib/content";

export const metadata: Metadata = {
  title: "Legal — RECAP Tours and Travel",
  description: "Who is responsible for what on this website, how its content is presented, and what RECAP Tours and Travel does and does not guarantee.",
};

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
      {/* the hero — a quiet type-only hero, no photograph */}
      <section className="hero hero--statement" data-enter aria-labelledby="hero-h">
        <div className="wrap">
          <div className="hero-text hero__in">
            <div>
              <p className="hero__kicker"><span className="dot" aria-hidden="true"></span>{c.kicker}</p>
              <h1 id="hero-h">{c.h1}</h1>
              <p className="hero__lead">{c.lead}</p>
              <p className="hero__fact">{c.fact}</p>
              <div className="btn-row">
                <Link className="btn btn--primary" href="/contact">{c.heroActions.quote}</Link>
                <Link className="btn btn--secondary" href="/tours">{c.heroActions.tours}</Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* the clauses — the terms on the left, the builder credit on the right */}
      <section className="section" id="legal" aria-labelledby="legal-h">
        <div className="wrap grid">
          <div className="legal__main">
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
          </div>
          <aside className="legal__builder" aria-labelledby="legal-builder-h">
            <p className="t-label" id="legal-builder-h">Builder</p>
            <p className="legal-builder__credit">{c.builderCredit}</p>
            <ul className="legal-builder__contacts">
              <li><a href={`mailto:${c.builderEmail}`}>{c.builderEmail}</a></li>
              <li><a href="https://www.hailight.ch" target="_blank" rel="noreferrer">{c.builderWebsite}</a></li>
            </ul>
          </aside>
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
