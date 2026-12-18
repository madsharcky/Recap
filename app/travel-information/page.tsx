/* eslint-disable @next/next/no-img-element -- the design kit is plain files from public/assets, not next/image; the hero and section photographs are kit-rendered images. */
/*
  Travel Information (brand guideline: the five-section nav) — the honest practical
  details: where every journey starts, how a booking runs, and what is not final yet.
  Nothing is invented — every "not final" line is an honest placeholder, never a
  fabricated figure.

  The "How bookings run" section is drawn as the home page's numbered step-by-step
  pattern (honest tiles with real icons, not a diagram that pretends to be a flow):
  the step labels and subs come from the content module, the icons are the same
  Lucide glyphs the home page uses inline.
*/
import Link from "next/link";
import type { CSSProperties } from "react";
import Moments from "@/components/moments";
import { COPY, CONTACTS, PHOTOS } from "@/lib/content";

export const metadata = { title: "Travel Information — RECAP Tours and Travel" };

const IMAGE_STYLE = {
  "--ly-pos": "50% 50%",
  "--ly-pos-phone": "50% 50%",
} as CSSProperties;

/* The same three Lucide glyphs the home page's how-it-works steps use, inline. */
const BOOKING_ICONS = [
  <svg key="pick" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10" />
    <path d="m16.24 7.76l-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z" />
  </svg>,
  <svg key="chat" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z" />
  </svg>,
  <svg key="deposit" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect width="20" height="14" x="2" y="5" rx="2" />
    <path d="M2 10h20" />
  </svg>,
] as const;

export default function TravelInformation() {
  const c = COPY.travelInformation;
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
                src={PHOTOS.how.src}
                alt={PHOTOS.how.alt}
                fetchPriority="high"
                style={IMAGE_STYLE}
              />
            </div>
          </div>
        </div>
      </section>

      {/* the three practical sections */}
      <section className="section split" aria-labelledby="ti-h">
        <div className="wrap grid">
          <div className="split__text">
            <div className="section-head">
              <h2 id="ti-h">Practical details</h2>
              <p>The details below reflect what is set out today — everything else is confirmed per customer.</p>
            </div>
            {c.sections.map((section) =>
              section.heading === "How bookings run" ? (
                <div key={section.heading} className="legal-item">
                  <p className="legal-q">{section.heading}</p>
                  <p className="legal-a">{section.body}</p>
                  <ol className="how__steps" aria-label={section.heading}>
                    {c.bookingSteps.map((step, i) => (
                      <li key={step.label} className="how__step">
                        <span className="how__text">
                          <span className="how__label">{step.label}</span>
                          <span className="how__sub">{step.sub}</span>
                        </span>
                        <span className="how__badge" aria-hidden="true">
                          <span className="how__num">{i + 1}</span>
                          <span className="how__ic">{BOOKING_ICONS[i]}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : (
                <div key={section.heading} className="legal-item">
                  <p className="legal-q">{section.heading}</p>
                  <p className="legal-a">{section.body}</p>
                </div>
              ),
            )}
          </div>
          <div className="split__photo">
            <img
              className="split-photo"
              src={PHOTOS.why.src}
              alt={PHOTOS.why.alt}
              style={IMAGE_STYLE}
              loading="lazy"
            />
          </div>
        </div>
      </section>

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
