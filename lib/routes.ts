/*
  Public routes — the single source of truth for the site's public route list.
  Derived from the content module by nothing in particular: this is the honest
  hand-maintained list of public pages. /admin/ is excluded — the admin panel
  is not public. Both app/sitemap.ts and app/llms.txt/route.ts import this
  list so the two can never drift.
*/

export const PUBLIC_ROUTES = [
  "/",
  "/about",
  "/contact",
  "/destinations",
  "/travel-information",
  "/tours",
  "/credits",
  "/legal",
] as const;
