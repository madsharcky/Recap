import type { Metadata, Viewport } from "next";
import Script from "next/script";
import SiteHeader from "@/components/site-header";
import SiteFooter from "@/components/site-footer";
import { SITE, COPY } from "@/lib/content";
import { SITE_URL } from "@/lib/site-url";
import "./globals.css";

/*
  The design kit is served as plain files from public/assets and linked here —
  never imported through the bundler. Keep the order: system.css, ui/cards.css,
  motion/motion.css, backgrounds/backgrounds.css, layout/layout.css,
  icons/icon.css, then the :root palette block (layout.css resets --ly-scale,
  so the block stays after the links).

  The :root block carries the RECAP brand guideline (RECAP TOURS AND TRAVEL BRAND
  GUIDELINE, Edition 1.0): deep safari green primary, savanna metallic gold accent,
  champagne sand highlight on dark surfaces, charcoal espresso body ink on warm
  ivory canvas. Cinzel/Playfair Display for display headings, Montserrat for
  subheads and nav, Open Sans for body, Allura for the tagline. The prototype
  palette switcher is removed — this is the one block.
*/

export const metadata: Metadata = {
  // metadataBase is set only when SITE_URL is configured — the site never
  // claims a domain it does not have (canonical/OG URLs are omitted at build).
  ...(SITE_URL ? { metadataBase: new URL(SITE_URL) } : {}),
  title: SITE.businessName,
  // the default description — every page sets its own from the content module
  description: COPY.home.lead,
  openGraph: {
    siteName: SITE.businessName,
    type: "website",
    locale: "en_US",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#FAF8F4",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-type="service"
      data-radius="soft"
      data-buttons="solid"
      data-motion
      // The inline <head> script adds .m-enter/.m-enter-done to <html> before
      // first paint; the client DOM intentionally differs from SSR here.
      suppressHydrationWarning
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cinzel:wght@400..700&family=Playfair+Display:wght@400..700&family=Montserrat:wght@400..600&family=Open+Sans:wght@400..700&family=Allura&display=swap"
        />
        <link rel="stylesheet" href="/assets/system.css" />
        <link rel="stylesheet" href="/assets/ui/cards.css" />
        <link rel="stylesheet" href="/assets/motion/motion.css" />
        <link rel="stylesheet" href="/assets/backgrounds/backgrounds.css" />
        <link rel="stylesheet" href="/assets/layout/layout.css" />
        <link rel="stylesheet" href="/assets/icons/icon.css" />
        {/* Cloudflare Web Analytics beacon (issue #54). Manual injection: the
            Pages one-click auto-install is unavailable for this site, so the
            snippet is added explicitly. Site token is the public Web Analytics
            site token (not a secret). */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts -- type=module is async by spec; the beacon must render in static HTML */}
        <script
          type="module"
          src="https://static.cloudflareinsights.com/beacon.min.js"
          data-cf-beacon='{"token": "13667e81a3ba44759bd4d82aaed7ee92"}'
        />
        <style
          dangerouslySetInnerHTML={{
            __html: `
/* RECAP brand guideline (Edition 1.0) — the official palette and type.
   Green carries the brand; gold is the accent; champagne is for dark surfaces. */
:root {
  --p-bg: #FAF8F4;          /* warm ivory canvas */
  --p-surface: #F2EFE8;     /* surface soft */
  --p-ink: #1E1E1B;         /* charcoal espresso body text */
  --p-muted: #454641;       /* secondary text on light */
  --p-accent: #9E7A2F;      /* savanna metallic gold — rules, icons, callouts */
  --p-accent-ink: #0B291A;  /* green text on gold */
  --p-action: #0B291A;      /* deep safari green primary CTA */
  --p-action-ink: #FFFFFF;
  --p-inv-bg: #0B291A;      /* dark surfaces: deep safari green */
  --p-inv-surface: #153D28; /* primary-active green */
  --p-inv-ink: #FAF8F4;     /* ivory on dark */
  --p-inv-muted: #D6B872;   /* champagne sand on dark */
  --p-inv-accent: #D6B872;  /* champagne sand — gold on dark */
  --p-inv-accent-ink: #0B291A;
  --p-inv-action: #D6B872;  /* champagne button on dark */
  --p-inv-action-ink: #0B291A;
  --font-display: "Cinzel", "Playfair Display", Georgia, serif;
  --font-text: "Open Sans", "Lato", "Calibri", sans-serif;
  --font-subhead: "Montserrat", "Poppins", "Calibri", sans-serif;
  --display-weight: 600;
  --display-tracking: 0;
  --display-tracking-xl: 0;
  --ly-scale: 1.06;
}
/* the serif is for display headings only (h1, h2); h3 and below are Montserrat */
h3, h4 { font-family: var(--font-subhead); letter-spacing: -0.01em; font-weight: 600; }
`,
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `document.documentElement.classList.add('m-enter');setTimeout(()=>document.documentElement.classList.add('m-enter-done'),700)`,
          }}
        />
      </head>
      <body>
        <SiteHeader />
        <main id="top">{children}</main>
        <SiteFooter />
        <Script src="/assets/system.js" type="module" strategy="afterInteractive" />
        <Script src="/assets/motion/motion.js" type="module" strategy="afterInteractive" />
        <Script src="/assets/layout/layout.js" type="module" strategy="afterInteractive" />
      </body>
    </html>
  );
}
