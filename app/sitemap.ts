/*
  Sitemap — the public routes of the site, derived from the content module and
  the SITE_URL constant. The site is a static export; nothing on this page is
  hardcoded. When SITE_URL is unset, the sitemap is emitted but carries no
  entries: no URL is claimed and no domain is invented. (A relative or empty
  <loc> is not a valid sitemap URL, so omission is the honest shape.)

  Public routes: /, /about, /contact, /destinations, /travel-information,
  /tours, /credits, /legal, plus one entry per tour slug from TOURS.
  /admin/ is excluded — the admin panel is not public, and robots.txt
  disallows it.
*/

import type { MetadataRoute } from "next";
import { TOURS } from "@/lib/content";
import { SITE_URL } from "@/lib/site-url";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const staticRoutes = [
    "/",
    "/about",
    "/contact",
    "/destinations",
    "/travel-information",
    "/tours",
    "/credits",
    "/legal",
  ];

  const tourRoutes = TOURS.map((tour) => `/tours/${tour.slug}`);

  return SITE_URL
    ? [...staticRoutes, ...tourRoutes].map((path) => ({
        url: `${SITE_URL}${path === "/" ? "" : path}`,
      }))
    : [];
}
