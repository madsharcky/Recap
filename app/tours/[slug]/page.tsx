/* eslint-disable @next/next/no-img-element -- the design kit is plain files from public/assets, not next/image; the hero photo and section photos are kit-rendered images. */
import Link from "next/link";
import type { CSSProperties } from "react";
import Moments from "@/components/moments";
import { COPY, CONTACTS, CATEGORIES, TOURS, getTour } from "@/lib/content";

/*
  Tour detail — the two archetypes (#4) render from the content module, the single
  source of tour data. A multi-day safari Package renders its itinerary day by day;
  a half-day city tour renders its time blocks. Every outstanding item (route and
  drive estimates, highlights, meeting point, exclusions, itinerary detail) is an
  honest placeholder — never an invented fact.

  Product-page structure (RECAP brand guideline): hero (summary + price basis) →
  route and highlights → itinerary → inclusions/exclusions → price and details
  (specs table) → practical notes → closing call. Static export: the dynamic
  segment is fully prerendered from the content module via generateStaticParams.
*/

export function generateStaticParams() {
  return TOURS.map((t) => ({ slug: t.slug }));
}

export const metadata = { title: "Tour — RECAP Tours and Travel" };

function categoryName(slug: string) {
  const tour = TOURS.find((t) => t.slug === slug);
  const cat = CATEGORIES.find((c) => c.id === tour?.category);
  return cat?.name ?? "Tours";
}

function ItineraryRows({ tour }: { tour: NonNullable<ReturnType<typeof getTour>> }) {
  const multiDay = tour.archetype === "multi-day safari Package";
  return multiDay ? (
    <ol className="itinerary">
      {tour.itinerary.map((block, i) => (
        <li className="itinerary__row" key={i}>
          <span className="itinerary__day">Day {i + 1}</span>
          <p data-placeholder="">
            {block.kind === "day" ? block.text : "Confirmed per customer on WhatsApp"}
          </p>
        </li>
      ))}
    </ol>
  ) : (
    <ol className="itinerary itinerary--time">
      {tour.itinerary.map((block, i) => (
        <li className="itinerary__row" key={i}>
          {block.kind === "time" && block.time ? (
            <span className="itinerary__time">{block.time}</span>
          ) : null}
          <p>{block.kind === "time" ? block.text : "Confirmed per customer on WhatsApp"}</p>
        </li>
      ))}
    </ol>
  );
}

export default async function TourDetail({ params }: PageProps<"/tours/[slug]">) {
  const { slug } = await params;
  const tour = getTour(slug);

  if (!tour) {
    return (
      <section className="section" aria-labelledby="tour-h">
        <div className="wrap">
          <div className="section-head">
            <h1 id="tour-h">Tour not found</h1>
            <p className="t-lead measure" data-placeholder="">
              The tour <b>{slug}</b> is not in the catalogue yet. Ask a
              driver-guide on WhatsApp for the current options.
            </p>
          </div>
          <Link className="btn btn--primary" href="/tours">
            Back to tours
          </Link>
        </div>
      </section>
    );
  }

  const wa = CONTACTS.whatsapp;
  const d = COPY.tourDetail;
  const imageStyle = { "--ly-pos": "50% 50%", "--ly-pos-phone": "50% 50%" } as CSSProperties;
  const multiDay = tour.archetype === "multi-day safari Package";
  const shortName = tour.name.replace(/\s+Package$/, "").trim();

  return (
    <>
      {/* the hero (split): the photograph on the right, the words on the left */}
      <section className="hero hero--split" data-enter aria-labelledby="hero-h">
        <div className="wrap">
          <div className="hero-text grid hero__grid">
            <div className="hero__text span-5">
              <p className="hero__kicker"><span className="dot" aria-hidden="true"></span>{categoryName(tour.slug)}</p>
              <h1 id="hero-h">{tour.headline}</h1>
              <p className="hero__lead">
                {tour.duration} — From <b>{tour.referencePrice.from}</b> per person. <span>(reference)</span>
              </p>
              <div className="btn-row">
                <Link className="btn btn--primary" href="/contact">{d.heroActions.quote}</Link>
                <a className="btn btn--secondary" href={wa.href} data-placeholder="">{d.heroActions.whatsapp}</a>
              </div>
            </div>
            <div className="hero__media span-6 start-7">
              <img
                src={tour.photo.src}
                alt={tour.photo.alt}
                fetchPriority="high"
                style={imageStyle}
              />
            </div>
          </div>
        </div>
      </section>

      {/* route and highlights — honest placeholders, never invented facts */}
      <section className="section split" id="route" aria-labelledby="route-h">
        <div className="wrap grid">
          <div className="split__text">
            <div className="section-head">
              <h2 id="route-h">{d.routeHeading} — {shortName}</h2>
            </div>
            {tour.route ? (
              <p>{tour.route}</p>
            ) : (
              <p data-placeholder="">{d.routePlaceholder}</p>
            )}
            <p className="t-label">{d.highlightsHeading}</p>
            {tour.highlights.length > 0 ? (
              <ul className="checklist">
                {tour.highlights.map((highlight) => (
                  <li key={highlight}>{highlight}</li>
                ))}
              </ul>
            ) : (
              <p data-placeholder="">{d.highlightsPlaceholder}</p>
            )}
          </div>
          <div className="split__photo">
            <img className="split-photo" src={tour.photo.src} alt={tour.photo.alt} style={imageStyle} loading="lazy" />
          </div>
        </div>
      </section>

      {/* the itinerary — words on the left, a photograph of the trip on the right */}
      <section className="section split" id="itinerary" aria-labelledby="itinerary-h">
        <div className="wrap grid">
          <div className="span-6">
            <div className="section-head">
              <h2 id="itinerary-h">Itinerary — {shortName}</h2>
              <p>{multiDay ? d.itinerarySub.day : d.itinerarySub.time}</p>
            </div>
            <ItineraryRows tour={tour} />
          </div>
          <div className="span-6 start-7">
            <img className="split-photo" src={tour.photo.src} alt={tour.photo.alt} style={imageStyle} />
          </div>
        </div>
      </section>

      {/* what is included in the package */}
      <section className="section split" id="inclusions" aria-labelledby="inclusions-h">
        <div className="wrap grid">
          <div className="span-6">
            <div className="section-head">
              <h2 id="inclusions-h">What is included — {shortName}</h2>
            </div>
            <ul className="checklist">
              {tour.inclusions.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="t-label" style={{ marginTop: "1rem" }}>{d.exclusionsHeading}</p>
            {tour.exclusions.length > 0 ? (
              <ul className="checklist">
                {tour.exclusions.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : (
              <p data-placeholder="">{d.exclusionsPending}</p>
            )}
          </div>
          <div className="span-6 start-7">
            <img className="split-photo" src={tour.photo.src} alt={tour.photo.alt} style={imageStyle} />
          </div>
        </div>
      </section>

      {/* price and details — the honest specs of the package */}
      <section className="section" id="details" aria-labelledby="details-h">
        <div className="wrap">
          <div className="section-head">
            <h2 id="details-h">{d.detailsHeading} — {shortName}</h2>
            <p>{d.detailsLead}</p>
          </div>
          <ul className="rows rows--spec">
            <li><span className="rows__name">Duration</span><p>{tour.duration}</p></li>
            <li><span className="rows__name">Group size</span><p>{tour.groupSize}</p></li>
            <li><span className="rows__name">Vehicle</span><p>{tour.vehicle}</p></li>
            <li><span className="rows__name">Languages</span><p>{tour.languages.join(" and ")}</p></li>
            <li><span className="rows__name">Meeting point</span><p data-placeholder="">{d.meetingPending}</p></li>
            <li><span className="rows__name">Reference price</span><p>{tour.referencePrice.from} per person (reference)</p></li>
            <li><span className="rows__name">{d.practicalNotesHeading}</span><p data-placeholder="">{d.practicalNotesPlaceholder}</p></li>
          </ul>
        </div>
      </section>

      {/* the closing call — the dealt word-highlight moment, the deposit line and the offer */}
      <Moments />
      <section className="section statement" id="closing" data-moment="word-highlight" aria-label="Ready to plan it with us?">
        <div className="wrap">
          <p className="t-label">{d.closingHeading}</p>
          <p className="mo-wh__text">Tell us your dates and your budget — we reply on <strong>WhatsApp</strong>.</p>
          <p className="deposit-line"><b>{d.deposit}</b></p>
          <p>{d.customNote}</p>
          <div className="btn-row">
            <Link className="btn btn--primary" href="/contact">{d.heroActions.quote}</Link>
          </div>
        </div>
      </section>
    </>
  );
}
