/*
  Robots policy — the admin panel is never indexed; everything else is allowed.
  The sitemap directive is emitted only when SITE_URL is set — no domain is
  claimed while the site has none.
*/

import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site-url";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin/", "/admin/login"],
    },
    ...(SITE_URL ? { sitemap: `${SITE_URL}/sitemap.xml` } : {}),
  };
}
