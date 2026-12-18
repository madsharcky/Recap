/* eslint-disable @next/next/no-img-element -- the design kit is plain files from public/assets, not next/image; the hero and section photographs are kit-rendered images. */
import Link from "next/link";
import type { CSSProperties } from "react";
import Moments from "@/components/moments";
import CookieBanner from "@/components/cookie-banner";
import TourCard from "@/components/tour-card";
import {
  CATEGORIES,
  TOURS,
  COPY,
  CONTACTS,
  PHOTOS,
  HERO_PHOTO,
  SITE,
} from "@/lib/content";

/*
  Home — the seven sections (#6): the hero, the four Categories, the featured Tours, Why RECAP
  with the credentials strip, How it works, the testimonials empty state and the final call to
  action. Everything comes from the content module (RECAP's business voice, brief Q17); nothing
  is invented: no reviews, no names or contacts, no prices beyond the logged reference set.

  The hero shows the base-fact line (Nairobi, Kenya — every tour starts there) in one small
  muted line, the two actions, and the photograph. The four Categories are a compact summary
  (the full per-category tour list stays on the tours index), the featured tours reuse the
  catalogue card, the credentials strip is honest about what is held and what is in progress,
  the testimonials section is an empty state with follow-along links, and the closing call is
  the one booking surface of the page.
*/

export const metadata = { title: "RECAP Tours and Travel" };

const IMAGE_STYLE = {
  "--ly-pos": "50% 50%",
  "--ly-pos-phone": "50% 50%",
} as CSSProperties;

const ICON = {
  instagram: (
    <svg viewBox="0 0 24 24" fill="currentColor" role="img" aria-hidden="true">
      <path d="M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077Z" />
    </svg>
  ),
  facebook: (
    <svg viewBox="0 0 24 24" fill="currentColor" role="img" aria-hidden="true">
      <path d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z" />
    </svg>
  ),
} as const;

const WHY_PHOTO = PHOTOS.why;
const HOW_PHOTO = PHOTOS.how;

/*
  The booking flow, as the page's one honest visual: the client's own three steps — pick a tour,
  chat on WhatsApp, confirm with a deposit — drawn as honest tiles with real icons, not a
  diagram that pretends to be a flow. The icons are the same files the kit would read
  (public/assets/icons/, icons.mjs-fetched Lucide glyphs, ISC), used inline here.
*/
const HOW_STEPS = [
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <path d="m16.24 7.76l-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z" />
      </svg>
    ),
    label: "Pick a tour",
    sub: "Standard or Custom",
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z" />
      </svg>
    ),
    label: "Chat on WhatsApp",
    sub: "Dates and budget",
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect width="20" height="14" x="2" y="5" rx="2" />
        <path d="M2 10h20" />
      </svg>
    ),
    label: "Confirm with a deposit",
    sub: "Payment link on WhatsApp",
  },
] as const;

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
            <ol className="how__steps">
              {HOW_STEPS.map((step, i) => (
                <li key={step.label} className="how__step">
                  <span className="how__text">
                    <span className="how__label">{step.label}</span>
                    <span className="how__sub">{step.sub}</span>
                  </span>
                  <span className="how__badge" aria-hidden="true">
                    <span className="how__num">{i + 1}</span>
                    <span className="how__ic">{step.icon}</span>
                  </span>
                </li>
              ))}
            </ol>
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

      {/* the testimonials empty state — one honest line, a decorative quote mark and the follow-along links */}
      <section className="section testimonials" id="testimonials" aria-labelledby="testimonials-h">
        <div className="wrap grid">
          <div className="testimonials__main">
            <p className="testimonials__mark" aria-hidden="true">&ldquo;</p>
            <h2 id="testimonials-h">{c.testimonialsHeading}</h2>
            <p>{c.testimonialsLine}</p>
          </div>
          <aside className="testimonials__follow" aria-label={c.testimonialsFollow}>
            <p className="t-label">{c.testimonialsFollow}</p>
            <div className="testimonials__links">
              <a className="testimonials__link" href={CONTACTS.instagram.href} data-placeholder="">
                {ICON.instagram}
                Instagram
              </a>
              <a className="testimonials__link" href={CONTACTS.facebook.href} data-placeholder="">
                {ICON.facebook}
                Facebook
              </a>
            </div>
          </aside>
        </div>
      </section>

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
