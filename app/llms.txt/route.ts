/*
  llms.txt — the machine-readable summary of the site, derived from the
  content module and SITE_URL. llms.txt.org convention: the business name and
  tagline first, then what the business offers (categories + tours), then the
  contact/location, then a link to each public page. Nothing is invented:
  every line reads from lib/content.ts. Contact details are placeholders until
  the client supplies the official values, so the note is honest about that.

  Static export: force-static, no server code. No domain is claimed when
  SITE_URL is unset — links stay relative, never a fake domain.
*/

import { SITE, CATEGORIES, TOURS, CONTACTS } from "@/lib/content";
import { SITE_URL } from "@/lib/site-url";

export const dynamic = "force-static";

const PUBLIC_ROUTES = [
  "/",
  "/about",
  "/destinations",
  "/tours",
  "/contact",
  "/credits",
  "/legal",
  "/travel-information",
] as const;

export function GET() {
  const lines: string[] = [
    `# ${SITE.businessName}`,
    "",
    `> ${SITE.tagline}`,
    "",
    `Based in ${SITE.locatedIn}.`,
    "",
    "## What it offers",
    "",
    `Four kinds of trip — every one planned around your schedule and your budget:`,
    ...CATEGORIES.map((c) => `- ${c.name}: ${c.blurb}`),
    "",
    "Tours in the catalogue:",
    ...TOURS.map((t) => `- ${t.name} — ${t.duration}, from ${t.referencePrice.from}${t.referencePrice.perPerson ? " per person" : ""} (reference). ${SITE_URL ? `${SITE_URL}/tours/${t.slug}` : `/tours/${t.slug}`}`),
    "",
    "## Contact",
    "",
    `- WhatsApp: ${CONTACTS.whatsapp.display} — ${CONTACTS.whatsapp.note}`,
    `- Phone: ${CONTACTS.phone.display} — ${CONTACTS.phone.note}`,
    `- Email: ${CONTACTS.email.display} — ${CONTACTS.email.note}`,
    "",
    "## Pages",
    "",
    ...PUBLIC_ROUTES.map((route) => {
      const label = SITE_URL ? `${SITE_URL}${route === "/" ? "" : route}` : route;
      return `- ${route}: ${label}`;
    }),
  ];

  const body = lines.join("\n");

  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
