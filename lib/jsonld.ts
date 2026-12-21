/*
  JSON-LD structured data — derived entirely from the content module, never
  invented. One shared builder for every page so the shape stays identical:

  - buildHomeJsonLd()  — TravelAgency + Organization on the root page
  - buildTourJsonLd()  — a TouristTrip on every tour page
  - buildFaqJsonLd()   — FAQPage on the travel-information page (non-placeholder answers only)
  - serializeJsonLd()  — the shared escape ('<' → \\u003c) for the script tag

  No reviews or testimonials markup anywhere: no real reviews exist.
*/

import { SITE, FAQ, type Tour } from "@/lib/content";
import { SITE_URL } from "@/lib/site-url";

const SCHEMA = "https://schema.org";

type Address = {
  "@type": "PostalAddress";
  addressLocality?: string;
  addressCountry?: string;
  addressRegion?: string;
};

/** SITE.locatedIn is "Nairobi, Kenya" — split honestly, never invented. */
function locatedAddress(): Address {
  const parts = SITE.locatedIn.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) {
    return { "@type": "PostalAddress", addressRegion: parts[0] };
  }
  return {
    "@type": "PostalAddress",
    addressLocality: parts[0],
    addressCountry: parts[parts.length - 1],
  };
}

/** Numeric price from the reference price string, e.g. "Ksh 23,100" → 23100. */
function referencePriceAmount(from: string): number | null {
  const digits = from.replace(/[^0-9]/g, "");
  if (digits.length === 0) return null;
  const n = Number.parseInt(digits, 10);
  return Number.isFinite(n) ? n : null;
}

/** Absolute image URL only when SITE_URL is set — never a fake domain. */
function absoluteImage(src: string): string | undefined {
  return SITE_URL ? `${SITE_URL}${src}` : undefined;
}

export function buildHomeJsonLd() {
  const url = SITE_URL ?? undefined;
  const organization = {
    "@type": "Organization",
    name: SITE.businessName,
    ...(url ? { url } : {}),
    address: locatedAddress(),
  };
  const travelAgency = {
    "@type": "TravelAgency",
    name: SITE.businessName,
    description: SITE.tagline,
    ...(url ? { url } : {}),
    address: locatedAddress(),
    areaServed: SITE.locatedIn.split(",").map((p) => p.trim()).filter(Boolean).slice(-1)[0] ?? SITE.locatedIn,
  };
  return {
    "@context": SCHEMA,
    "@graph": [travelAgency, organization],
  };
}

export function buildTourJsonLd(tour: Tour) {
  const priceAmount = referencePriceAmount(tour.referencePrice.from);
  const image = absoluteImage(tour.photo.src);
  const offer =
    priceAmount !== null
      ? {
          "@type": "Offer",
          price: String(priceAmount),
          priceCurrency: tour.referencePrice.currency,
          description: `Reference price — ${tour.referencePrice.from}${tour.referencePrice.perPerson ? " per person" : ""} (reference)`,
        }
      : undefined;
  return {
    "@context": SCHEMA,
    "@type": "TouristTrip",
    name: tour.name,
    description: `${tour.headline} — ${tour.duration}.`,
    ...(image ? { image } : {}),
    ...(offer ? { offers: offer } : {}),
  };
}

export function buildFaqJsonLd() {
  const items = FAQ.filter((entry) => !entry.placeholder);
  return {
    "@context": SCHEMA,
    "@type": "FAQPage",
    mainEntity: items.map((entry) => ({
      "@type": "Question",
      name: entry.q,
      acceptedAnswer: { "@type": "Answer", text: entry.a },
    })),
  };
}

/** Serialize for the <script type="application/ld+json"> tag — '<' escaped. */
export function serializeJsonLd(payload: unknown): string {
  return JSON.stringify(payload).replace(/</g, "\\u003c");
}
