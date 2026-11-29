/* eslint-disable @next/next/no-img-element -- the design kit is plain files from public/assets, not next/image; the hero and section photographs are kit-rendered images. */
import Link from "next/link";
import type { CSSProperties } from "react";
import Moments from "@/components/moments";
import {
  CATEGORIES,
  TOURS,
  COPY,
  CONTACTS,
  HERO_PHOTO,
  type Tour,
  type Category,
} from "@/lib/content";

/*
  Tours index — the four categories, every one of them, drawn from the content
  module (the single source of tour data). Each category is a screen with its
  photograph, its one-line blurb and its tour cards: the "from" reference price,
  duration, group size and vehicle, every card linking to that tour's detail page.
  A category with no tours yet says so honestly instead of hiding the gap.

  A page of four category screens plus the closing call needs every category's
  own screen to be honest about what is live: no invented tours, no fabricated
  "coming soon" listings, no dead links.
*/

export const metadata = { title: "Tours — RECAP Tours and Travel" };

const IMAGE_STYLE = {
  "--ly-pos": "50% 50%",
  "--ly-pos-phone": "50% 50%",
} as CSSProperties;

function ArrowIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 8h10M9 4l4 4-4 4" />
    </svg>
  );
}

function TourCard({ tour }: { tour: Tour }) {
  const c = COPY.toursIndex.card;
  return (
    <article className="card tour-card">
      <div className="tour-card__head">
        <h3>{tour.name}</h3>
        <p className="tour-card__price">
          <strong>{c.from} {tour.referencePrice.from}</strong> {c.perPerson}
        </p>
      </div>
      <img
        className="tour-card__photo"
        src={tour.photo.src}
        alt={tour.photo.alt}
      />
      <ul className="tour-card__facts">
        <li><span className="tour-card__label">{c.duration}</span><span className="tour-card__value">{tour.duration}</span></li>
        <li><span className="tour-card__label">{c.groupSize}</span><span className="tour-card__value">{tour.groupSize}</span></li>
        <li><span className="tour-card__label">{c.vehicle}</span><span className="tour-card__value">{tour.vehicle}</span></li>
      </ul>
      <Link className="card__link" href={`/tours/${tour.slug}`}>
        {c.view}
        <ArrowIcon />
      </Link>
    </article>
  );
}

function CategorySection({ category }: { category: Category }) {
  const c = COPY.toursIndex;
  const tours = TOURS.filter((t) => t.category === category.id);
  const hasTours = tours.length > 0;
  const head = (
    <div className="section-head">
      <h2 id={`cat-${category.id}-h`}>Tours — {category.name}</h2>
      <p>{category.blurb}</p>
    </div>
  );
  const photo = (
    <img
      className="split-photo"
      src={category.photo.src}
      alt={category.photo.alt}
      style={IMAGE_STYLE}
    />
  );
  if (!hasTours) {
    return (
      <section
        className="section split"
        id={`cat-${category.id}`}
        aria-labelledby={`cat-${category.id}-h`}
      >
        <div className="wrap grid">
          <div className="cat-col">
            {head}
            <p data-placeholder="">{c.comingSoon}</p>
          </div>
          <div className="cat-photo">
            {photo}
          </div>
        </div>
      </section>
    );
  }
  return (
    <section
      className="section g2"
      id={`cat-${category.id}`}
      aria-labelledby={`cat-${category.id}-h`}
    >
      <div className="wrap">
        <div className="group">
          {head}
          <div className="fill">{photo}</div>
        </div>
        <div className="group">
          <div className="grid">
            {tours.map((tour) => (
              <div className="span-6" key={tour.slug}>
                <TourCard tour={tour} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function ToursIndex() {
  const c = COPY.toursIndex;
  const wa = CONTACTS.whatsapp;
  return (
    <>
      {/* the hero (split): the words on the left, the photograph on the right */}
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
                <Link className="btn btn--primary" href="/contact">
                  {c.heroActions.quote}
                </Link>
                <a className="btn btn--secondary" href={wa.href} data-placeholder="">
                  {c.heroActions.whatsapp}
                </a>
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

      {/* the four categories, one section each, drawn from the content module */}
      {CATEGORIES.map((category) => (
        <CategorySection key={category.id} category={category} />
      ))}

      {/* the closing call — the dealt word-highlight moment, the one booking surface of the page */}
      <Moments />
      <section
        className="section statement"
        id="closing"
        data-moment="word-highlight"
        aria-label="Ready to plan it with us?"
      >
        <div className="wrap grid">
          <div className="span-6">
            <p className="t-label">{c.closingHeading}</p>
            <p className="mo-wh__text">
              Tell us your dates and your budget — we reply on{" "}
              <strong>WhatsApp</strong>.
            </p>
          </div>
          <div className="span-6 start-7">
            <p className="t-body">
              A deposit is required to confirm, the amount and your payment link
              follow by WhatsApp.
            </p>
            <p className="t-body">
              Every tour can be tailored — accommodation, activities or travel
              dates — and we reply on WhatsApp.
            </p>
            <div className="btn-row">
              <Link className="btn btn--primary" href="/contact">
                {c.heroActions.quote}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
