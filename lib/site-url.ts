/*
  Single source for the site URL. The client sets NEXT_PUBLIC_SITE_URL once at
  build time (static export); everything — canonical links, metadataBase, OG
  image URLs — derives from it. When the variable is unset the value is null and
  no metadata may emit an absolute URL: the site never claims a domain it does
  not have. No placeholder or example domain is ever used.
*/

function readSiteUrl(): string | null {
  const raw = process.env.NEXT_PUBLIC_SITE_URL;
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, "");
  return trimmed.length > 0 ? trimmed : null;
}

export const SITE_URL: string | null = readSiteUrl();
