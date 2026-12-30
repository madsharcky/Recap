import Link from "next/link";
import Image from "next/image";
import { COPY, type Tour } from "@/lib/content";

/*
  The tour card — the shared card of the catalogue (tours index and home's featured tours).
  The price is the one accent touch (proposals: CTAs, prices, active states); the facts are
  small muted labels over their values, not a second card style.
*/

function ArrowIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 8h10M9 4l4 4-4 4" />
    </svg>
  );
}

export default function TourCard({ tour }: { tour: Tour }) {
  const c = COPY.toursIndex.card;
  return (
    <article className="card tour-card">
      <div className="tour-card__head">
        <h3>{tour.name}</h3>
        <p className="tour-card__price">
          <strong>{c.from} {tour.referencePrice.from}</strong> {c.perPerson}
        </p>
      </div>
      <Image
        className="tour-card__photo"
        src={tour.photo.src}
        alt={tour.photo.alt}
        width={tour.photo.width}
        height={tour.photo.height}
      />
      <ul className="tour-card__facts">
        <li><span className="tour-card__label">{c.duration}</span><span className="tour-card__value">{tour.duration}</span></li>
        <li><span className="tour-card__label">{c.groupSize}</span><span className="tour-card__value">{tour.groupSize}</span></li>
        <li><span className="tour-card__label">{c.vehicle}</span><span className="tour-card__value">{tour.vehicle}</span></li>
      </ul>
      <Link
        className="card__link tour-card__view"
        href={`/tours/${tour.slug}`}
        aria-label={`View ${tour.name}`}
      >
        {c.view}
        <ArrowIcon />
      </Link>
    </article>
  );
}
