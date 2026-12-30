/*
  The per-page metadata helper — title, description, OG/Twitter card and the
  canonical link, all derived from the content module and the SITE_URL
  constant. Every page builds its metadata here so the shape stays identical
  and nothing is invented: titles and descriptions come from the content
  module, the card image is the hero photograph (default) or the tour's own
  photograph, and the canonical URL exists only when SITE_URL is set — the
  site never claims a fake domain.
*/

import type { Metadata } from "next";
import { SITE, HERO_PHOTO, type Photo } from "./content";
import { SITE_URL } from "./site-url";

export type PageMetadataInput = {
  /** full title, or the short label — either way the helper appends the business name */
  title: string;
  /** the honest one-line description from the content module */
  description: string;
  /** the page's path, used for the canonical link — omitted entirely when SITE_URL is unset */
  path?: string;
  /** the photograph for the OG/Twitter card — the hero by default */
  photo?: Photo;
};

export function fullTitle(label: string): string {
  if (label === SITE.businessName) return label;
  return `${label} — ${SITE.businessName}`;
}

export function pageMetadata({ title, description, path, photo = HERO_PHOTO }: PageMetadataInput): Metadata {
  const ogTitle = fullTitle(title);
  const ogImage = SITE_URL
    ? [{ url: photo.src, width: photo.width, height: photo.height, alt: photo.alt }]
    : undefined;

  return {
    title: ogTitle,
    description,
    // never a fake domain: no canonical, no metadataBase, no absolute image URLs
    alternates: SITE_URL && path ? { canonical: path } : undefined,
    openGraph: {
      title: ogTitle,
      description,
      siteName: SITE.businessName,
      type: "website",
      locale: "en_US",
      ...(ogImage ? { images: ogImage } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description,
      // absolute URLs only — the card image is omitted when no domain is set
      ...(ogImage ? { images: ogImage.map((img) => img.url) } : {}),
    },
  };
}
