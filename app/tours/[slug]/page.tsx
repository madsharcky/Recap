/* eslint-disable @next/next/no-img-element -- the design kit is plain files from public/assets, not next/image; the hero photo and section photos are kit-rendered images. */
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import Moments from "@/components/moments";
import { COPY, CONTACTS, CATEGORIES, TOURS, getTour } from "@/lib/content";
import { pageMetadata } from "@/lib/seo";
import { buildTourJsonLd, serializeJsonLd } from "@/lib/jsonld";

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

export async function generateMetadata({ params }: PageProps<"/tours/[slug]">) {
  const { slug } = await params;
  const tour = getTour(slug);

  if (!tour) {
    return pageMetadata({
      title: "Tour not found",
      description: "The tour is not in the catalogue yet — ask a driver-guide on WhatsApp for the current options.",
      path: `/tours/${slug}`,
    });
  }

  const shortName = tour.name.replace(/\s+Package$/, "").trim();
  return pageMetadata({
    title: tour.headline,
    description: `${shortName} — ${tour.duration}. From ${tour.referencePrice.from}${tour.referencePrice.perPerson ? " per person" : ""} (reference).`,
    path: `/tours/${tour.slug}`,
    photo: tour.photo,
  });
}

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

/*
  Honest per-inclusion icons: the same Lucide-style stroke glyphs the home page's
  "how it works" steps carry (fill:none, stroke:currentColor, 2px), picked by the
  item's own wording — never a decorative diagram. The badge is the same .how__ic
  treatment as the booking steps. An unrecognised item falls back to the check
  glyph — the honest "included" mark, not an invented pictogram.
*/
const INCLUSION_ICON_SVG = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

const TRANSPORT_ICON = (
  <svg {...INCLUSION_ICON_SVG}>
    <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
    <circle cx="7" cy="17" r="2" />
    <path d="M9 17h6" />
    <circle cx="17" cy="17" r="2" />
  </svg>
);
const GUIDE_ICON = (
  <svg {...INCLUSION_ICON_SVG}>
    <circle cx="12" cy="12" r="10" />
    <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
  </svg>
);
const FEE_ICON = (
  <svg {...INCLUSION_ICON_SVG}>
    <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
    <path d="M13 5v2" />
    <path d="M13 17v2" />
    <path d="M13 11v2" />
  </svg>
);
const ACCOMMODATION_ICON = (
  <svg {...INCLUSION_ICON_SVG}>
    <path d="M2 4v16" />
    <path d="M2 8h18a2 2 0 0 1 2 2v10" />
    <path d="M2 17h20" />
    <path d="M6 8v9" />
  </svg>
);
const MEALS_ICON = (
  <svg {...INCLUSION_ICON_SVG}>
    <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
    <path d="M7 2v20" />
    <path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
  </svg>
);
const ACTIVITIES_ICON = (
  <svg {...INCLUSION_ICON_SVG}>
    <path d="M8 2v4" />
    <path d="M16 2v4" />
    <rect width="18" height="18" x="3" y="4" rx="2" />
    <path d="M3 10h18" />
    <path d="M8 14h.01" />
    <path d="M12 14h.01" />
    <path d="M16 14h.01" />
    <path d="M8 18h.01" />
    <path d="M12 18h.01" />
  </svg>
);
const CHECK_ICON = (
  <svg {...INCLUSION_ICON_SVG}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

const INCLUSION_ICONS: ReadonlyArray<[RegExp, ReactNode]> = [
  [/transport/i, TRANSPORT_ICON],
  [/driver-guide/i, GUIDE_ICON],
  [/park|conservancy|fee/i, FEE_ICON],
  [/accommodation/i, ACCOMMODATION_ICON],
  [/meal/i, MEALS_ICON],
  [/activit/i, ACTIVITIES_ICON],
];

function inclusionIcon(item: string): ReactNode {
  const match = INCLUSION_ICONS.find(([re]) => re.test(item));
  return match ? match[1] : CHECK_ICON;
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

  const jsonLd = serializeJsonLd(buildTourJsonLd(tour));
  const wa = CONTACTS.whatsapp;
  const d = COPY.tourDetail;
  const imageStyle = { "--ly-pos": "50% 50%", "--ly-pos-phone": "50% 50%" } as CSSProperties;
  const multiDay = tour.archetype === "multi-day safari Package";
  const shortName = tour.name.replace(/\s+Package$/, "").trim();

  return (
    <>
      {/* JSON-LD: the tour, derived from the content module */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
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
            <ul className="checklist inclusions">
              {tour.inclusions.map((item) => (
                <li key={item}>
                  <span className="how__ic inclusions__icon" aria-hidden="true">
                    {inclusionIcon(item)}
                  </span>
                  {item}
                </li>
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
