/* eslint-disable @next/next/no-img-element -- the design kit is plain files from public/assets, not next/image; the hero and section photographs are kit-rendered images. */
/*
  Travel Information (brand guideline: the five-section nav) — the honest practical
  details: where every journey starts, how a booking runs, and what is not final yet.
  Nothing is invented — every "not final" line is an honest placeholder, never a
  fabricated figure.

  The "How bookings run" section is drawn as the home page's numbered step-by-step
  pattern (honest tiles with real icons, not a diagram that pretends to be a flow):
  the step labels and subs come from the content module, and the icons and render
  come from the shared booking-steps component — the same treatment the home page uses.
*/
import Link from "next/link";
import type { CSSProperties } from "react";
import BookingSteps from "@/components/booking-steps";
import Moments from "@/components/moments";
import { COPY, CONTACTS, FAQ, PHOTOS } from "@/lib/content";
import { pageMetadata } from "@/lib/seo";
import { buildFaqJsonLd, serializeJsonLd } from "@/lib/jsonld";


export const metadata = pageMetadata({
  title: "Travel Information",
  description: COPY.travelInformation.lead,
  path: "/travel-information",
});

const IMAGE_STYLE = {
  "--ly-pos": "50% 50%",
  "--ly-pos-phone": "50% 50%",
} as CSSProperties;

export default function TravelInformation() {
  const c = COPY.travelInformation;
  return (
    <>
      {/* JSON-LD: FAQPage for the real (non-placeholder) answers, derived from the content module */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(buildFaqJsonLd()) }}
      />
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
                  <BookingSteps steps={c.bookingSteps} ariaLabel={section.heading} />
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

      {/* the FAQ — the pre-booking questions, after the practical sections */}
      <section className="section" id="faq" data-faq="" aria-labelledby="faq-h">
        <div className="wrap">
          <div className="section-head">
            <h2 id="faq-h">{COPY.faq.h1}</h2>
          </div>
          <dl className="faq__list">
            {FAQ.map((item) => (
              <div className="faq__item" key={item.q}>
                <dt className="faq__q">{item.q}</dt>
                <dd className="faq__a" data-placeholder={item.placeholder ? "" : undefined}>{item.a}</dd>
              </div>
            ))}
          </dl>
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
