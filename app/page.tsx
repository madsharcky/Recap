/* eslint-disable @next/next/no-img-element -- the design kit is plain files from public/assets, not next/image; the hero and section photographs are kit-rendered images. */
import Link from "next/link";
import type { CSSProperties } from "react";
import BookingSteps from "@/components/booking-steps";
import Moments from "@/components/moments";
import CookieBanner from "@/components/cookie-banner";
import TourCard from "@/components/tour-card";
import {
  CATEGORIES,
  TOURS,
  COPY,
  TESTIMONIALS,
  PHOTOS,
  HERO_PHOTO,
  SITE,
} from "@/lib/content";
import { pageMetadata } from "@/lib/seo";
import { buildHomeJsonLd, serializeJsonLd } from "@/lib/jsonld";


/*
  Home — the seven sections (#6): the hero, the four Categories, the featured Tours, Why RECAP
  with the credentials strip, How it works, the optional testimonials section and the final call to
  action. Everything comes from the content module (RECAP's business voice, brief Q17); nothing
  is invented: no reviews, no names or contacts, no prices beyond the logged reference set.

  The hero shows the base-fact line (Nairobi, Kenya — every tour starts there) in one small
  muted line, the two actions, and the photograph. The four Categories are a compact summary
  (the full per-category tour list stays on the tours index), the featured tours reuse the
  catalogue card, the credentials strip is honest about what is held and what is in progress,
  and the testimonials section is hidden until at least one real testimonial is configured —
  entries render name and description only, never a quote.
*/

export const metadata = pageMetadata({
  title: SITE.businessName,
  description: COPY.home.lead,
  path: "/",
});

const IMAGE_STYLE = {
  "--ly-pos": "50% 50%",
  "--ly-pos-phone": "50% 50%",
} as CSSProperties;

const WHY_PHOTO = PHOTOS.why;
const HOW_PHOTO = PHOTOS.how;

/*
  The booking flow, as the page's one honest visual: the client's own three steps — pick a tour,
  chat on WhatsApp, confirm with a deposit — rendered through the shared booking-steps
  treatment (components/booking-steps.tsx), with the copy and icons from the single sources.
*/


function ArrowIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 8h10M9 4l4 4-4 4" />
    </svg>
  );
}

export default function Home() {
  const c = COPY.home;

  return (
    <>
      {/* JSON-LD: TravelAgency + Organization, derived from the content module */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(buildHomeJsonLd()) }}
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
              <p className="hero__tagline">{SITE.tagline}</p>
              <p className="hero__fact">{c.fact}</p>
              <div className="btn-row">
                <Link className="btn btn--primary" href={c.primary.href}>
                  {c.primary.label}
                </Link>
                <Link className="btn btn--secondary" href={c.secondary.href}>
                  {c.secondary.label}
                </Link>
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

      {/* the four categories — a compact text list on the left, one honest photograph on the right */}
      <section className="section split" id="categories" aria-labelledby="categories-h">
        <div className="wrap grid">
          <div className="split__text">
            <div className="section-head">
              <h2 id="categories-h">{c.categoriesHeading}</h2>
              <p>{c.categoriesSub}</p>
            </div>
            <ul className="cat-rows">
              {CATEGORIES.map((category) => (
                <li key={category.id}>
                  <a
                    className="cat-row"
                    href={`/tours#cat-${category.id}`}
                  >
                    <span className="cat-row__name">{category.name}</span>
                    <span className="cat-row__blurb">{category.blurb}</span>
                    <span className="cat-row__link">
                      See the tours
                      <ArrowIcon />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div className="split__photo">
            <a className="cat-lead" href={`/tours#cat-${CATEGORIES[0].id}`}>
              <img
                src={CATEGORIES[0].photo.src}
                srcSet={CATEGORIES[0].photo.srcSet}
                sizes="(max-width: 900px) 100vw, 1280px"
                alt={CATEGORIES[0].photo.alt}
                loading="lazy"
                style={IMAGE_STYLE}
              />
            </a>
          </div>
        </div>
      </section>

      {/* the two featured tours — the catalogue cards, linking to the detail pages */}
      <section className="section" id="featured" aria-labelledby="featured-h">
        <div className="wrap">
          <div className="section-head">
            <h2 id="featured-h">{c.featuredHeading}</h2>
            <p>{c.featuredSub}</p>
          </div>
          <div className="grid">
            {TOURS.map((tour) => (
              <div className="span-6" key={tour.slug}>
                <TourCard tour={tour} />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* why RECAP — the words on the left, the photograph on the right, the credentials strip under the words */}
      <section className="section split" id="why-recap" aria-labelledby="why-h">
        <div className="wrap grid">
          <div className="split__text">
            <div className="section-head">
              <h2 id="why-h">{c.whyHeading}</h2>
              <p>{c.whyLead}</p>
            </div>
            <ul className="checklist">
              {c.whyPromises.map((promise) => (
                <li key={promise}>{promise}</li>
              ))}
            </ul>
            <div className="credentials">
              <p className="t-label">Credentials</p>
              <ul className="credentials__list">
                {COPY.about.credentials.map((credential) => (
                  <li className="credential" key={credential.name}>
                    <p className="credential__name">{credential.name}</p>
                    <p className="credential__state">
                      <b>{credential.state}</b>
                    </p>
                  </li>
                ))}
              </ul>
              <p className="credentials__note">{COPY.about.credentialsNote}</p>
            </div>
          </div>
          <div className="split__photo">
            <img
              className="split-photo"
              src={WHY_PHOTO.src}
              srcSet={WHY_PHOTO.srcSet}
              alt={WHY_PHOTO.alt}
              style={IMAGE_STYLE}
            />
          </div>
        </div>
      </section>

      {/* how a booking runs — the client's three steps on the left, the photograph on the right */}
      <section className="section split" id="how" aria-labelledby="how-h">
        <div className="wrap grid">
          <div className="split__text">
            <div className="section-head">
              <h2 id="how-h">{c.howHeading}</h2>
              <p>{c.howSub}</p>
            </div>
            <BookingSteps steps={COPY.travelInformation.bookingSteps} />
          </div>
          <div className="split__photo">
            <img
              className="split-photo"
              src={HOW_PHOTO.src}
              srcSet={HOW_PHOTO.srcSet}
              alt={HOW_PHOTO.alt}
              style={IMAGE_STYLE}
              loading="lazy"
            />
          </div>
        </div>
      </section>

      {/* the testimonials section — hidden until at least one real testimonial exists;
          entries render name and description only, never a quote */}
      {TESTIMONIALS.length > 0 && (
        <section className="section testimonials" id="testimonials" aria-labelledby="testimonials-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="testimonials-h">{c.testimonialsHeading}</h2>
            </div>
            <ul className="testimonials__list">
              {TESTIMONIALS.map((testimonial) => (
                <li key={testimonial.name} className="testimonial">
                  <p className="testimonial__name">{testimonial.name}</p>
                  <p className="testimonial__description">{testimonial.description}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* the informational cookie/usage banner */}
      <CookieBanner />

      {/* the closing call — the one booking surface of the page */}
      <Moments />
      <section className="section statement" id="closing" data-moment="word-highlight" aria-label="Ready to plan it with us?">
        <div className="wrap">
          <p className="t-label">{c.closingHeading}</p>
          <p className="mo-wh__text">
            Tell us your dates and your budget — we reply on{" "}
            <strong>WhatsApp</strong>.
          </p>
          <p className="deposit-line"><b>{c.closingDeposit}</b></p>
          <div className="btn-row">
            <Link className="btn btn--primary" href={c.secondary.href}>
              {c.secondary.label}
            </Link>
          </div>
        </div>
      </section>

    </>
  );
}
