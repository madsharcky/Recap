---
version: alpha
name: Recap-design-analysis
description: A warm, photography-led travel brand in "The Luxury Explorer" direction — an ivory warm canvas, a single forest-green voltage for brand presence, metallic gold used scarcely for emphasis, and a high-contrast serif carried by a clean geometric sans for body copy. Type trusts photography and generosity over typographic muscle; the brand never feels generic, hurried or purely transactional.

colors:
  primary: "#0B291A"
  primary-active: "#153D28"
  accent: "#9E7A2F"
  highlight: "#D6B872"
  ink: "#1E1E1B"
  ink-muted: "#454641"
  canvas: "#FAF8F4"
  surface: "#F2EFE8"
  hairline: "#E4E0D4"
  hairline-strong: "#C9C2B2"
  on-primary: "#FFFFFF"
  on-accent: "#0B291A"
  on-dark: "#FAF8F4"
  scrim: "#0B291A"

typography:
  display-xl:
    fontFamily: "Cinzel, 'Playfair Display', Georgia, serif"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: 0
  display-lg:
    fontFamily: "Cinzel, 'Playfair Display', Georgia, serif"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: 0
  display-md:
    fontFamily: "Cinzel, 'Playfair Display', Georgia, serif"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0
  title-sm:
    fontFamily: "Montserrat, Poppins, 'Calibri', sans-serif"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.1em"
  body-md:
    fontFamily: "Open Sans, Lato, 'Calibri', sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: 0
  body-sm:
    fontFamily: "Open Sans, Lato, 'Calibri', sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0
  caption:
    fontFamily: "Open Sans, Lato, 'Calibri', sans-serif"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0
  badge:
    fontFamily: "Montserrat, Poppins, 'Calibri', sans-serif"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.12em"
---

## Overview

RECAP Tours & Travel is a professional travel brand in "The Luxury Explorer" direction: a deep forest green carrying brand presence, metallic gold used scarcely for emphasis and premium details, on a warm ivory canvas that does the calming. The brand is never generic, hurried or purely transactional — every touchpoint should communicate "thoughtful journeys, warm hospitality, clear information and dependable care."

The canvas is **Warm Ivory Canvas** (`{colors.canvas}` — #FAF8F4) rather than pure white — warm paper, like brochure paper tone, giving light a slightly golden cast. The primary voltage is **Deep Safari Green** (`{colors.primary}` — #0B291A), used for the wordmark, dark luxury headers, cover blocks, primary buttons and high-contrast backgrounds. **Savanna Metallic Gold** (`{colors.accent}` — #9E7A2F) is the accent — subtitle, flight trail, divider lines, icons and premium callouts — used sparingly. **Champagne Sand** (`{colors.highlight}` — #D6B872) is the highlight gold for highlights, metallic foil-like stamps and text on dark surfaces. **Charcoal Espresso** (`{colors.ink}` — #1E1E1B) carries body copy.

The visual balance is ~45% ivory canvas / 25% safari green / 15% savanna gold / 10% champagne / 5% ink. **Never use gold for small body text on ivory** — gold is for rules, icons, emphasis and action buttons on dark surfaces.

**Key Characteristics:**
- Single brand green: `{colors.primary}` (#0B291A) carries every primary CTA, dark header/footer band, and the brand wordmark. Not more than 25% of any page.
- Savanna Gold `{colors.accent}` (#9E7A2F) sparingly — dividers, icons, premium callouts, subtitle — never for small body text on light surfaces.
- Champagne Sand `{colors.highlight}` (#D6B872) only on dark green surfaces and for foil-like highlights.
- High-contrast serif display (Cinzel / Playfair Display / Georgia) for headlines — Deep Safari Green on light, Champagne Sand on dark.
- Geometric sans (Montserrat / Poppins / Calibri) for subheads, navigation and labels — wide tracking, Savanna Gold on light; clean sans (Open Sans / Lato / Calibri) for body in Charcoal Espresso.
- Script accents (Allura / Great Vibes) strictly only for the tagline "Explore • Experience • Create Memories".
- No more than two primary fonts per design; bold weights for hierarchy, not all-caps for long text.
- Photography leads; the interface stays quiet. No decorative chrome, no ornament.
- Generous whitespace; no cluttered layouts, no endless pop-ups (explicit client constraint).

**Tagline** — "Explore. Experience. Create Memories" — used as a brand signature on the website and selected graphics; it supports the RECAP name, never replaces it. Support lines (selectively): "Journeys thoughtfully planned. Memories made to last." / "More than just a trip." / "Your journey, carefully considered."

**Brand promise** — Every RECAP journey is approached with care, clear communication and attention to the details that make travel rewarding.

## Colors

### Brand & Accent
- **Primary (Deep Safari Green)** (`{colors.primary}` — #0B291A): The brand's presence. Reserved for the RECAP wordmark, dark luxury headers, cover blocks, primary buttons and high-contrast backgrounds. 60% of the visual dominance. CMYK C88 M52 Y85 K68.
- **Accent (Savanna Metallic Gold)** (`{colors.accent}` — #9E7A2F): The secondary voltage. Reserved for the "TOURS & TRAVEL" subtitle, the flight trail, divider lines, icons and premium callouts. CMYK C32 M47 Y88 K16.
- **Highlight (Champagne Sand)** (`{colors.highlight}` — #D6B872): The lighter gold. Reserved for the highlight gradient/foil moment and for text/accents on Deep Safari Green. CMYK C17 M26 Y62 K1.
- **Ink (Charcoal Espresso)** (`{colors.ink}` — #1E1E1B): Body copy, itinerary details, fine print. CMYK C70 M64 Y68 K75.
- **Muted** (`{colors.ink-muted}` — #454641): Secondary body text, captions, meta labels on light surfaces. Not for long-form copy.

### Surface
- **Canvas (Warm Ivory)** (`{colors.canvas}` — #FAF8F4): The page floor and the default background on desktop and mobile. CMYK C2 M2 Y4 K0.
- **Surface Soft** (`{colors.surface}` — #F2EFE8): Lighter card / band surfaces on top of ivory — checklists, callout blocks, sub-navigation band. Never pure-white surfaces inside cards.
- **Hairline** (`{colors.hairline}` — #E4E0D4): 1px border on cards, dividers, table separators.
- **Hairline Strong** (`{colors.hairline-strong}` — #C9C2B2): Slightly heavier stroke — disabled outline buttons, form borders after focus.
- **Scrim** (`{colors.scrim}` — #0B291A at 50% opacity): Modal backdrop and photo scrims for text-over-image contrast.

### Text
- **Ink** (`{colors.ink}` — #1E1E1B): Dominant text on light surfaces. Never pure black.
- **On-primary** (`{colors.on-primary}` — #FFFFFF): White text on green primary buttons.
- **On-accent** (`{colors.on-accent}` — #0B291A): Green text on gold accent buttons (action buttons on dark / ivory).
- **On-dark** (`{colors.on-dark}` — #FAF8F4): Ivory text on Deep Safari Green / dark surfaces; champagne sand for gold highlights.

### Semantic
- **Error** — Proposed: a warm terracotta/red toned toward the green/gold palette (e.g. #A63A2B), deliberately distinct from pure red. To be confirmed with the client.
- **Success** — Proposed: Deep Safari Green with check iconography; no bright-saturated green.

### Balance
~45% ivory canvas / 25% safari green / 15% savanna gold / 10% champagne / 5% ink. White, sand or ivory as the main page/background; forest green for primary brand presence (titles, navigation, key panels); gold sparingly for rules, small icons, emphasis and premium details; charcoal for body copy. Do not invert the 60/30/10 balance — gold must stay the accent.

## Typography

### Font Family
The system runs **Cinzel** (or Playfair Display / Georgia as fallback) for headlines — a high-contrast serif with heritage authority. Sub-heads and navigation run **Montserrat / Poppins / Calibri Medium-Semi Bold** — clean geometric sans with wide tracking (+100 to +150). Body copy runs **Open Sans / Lato / Calibri** in 10–11pt at generous line spacing. Script accents run **Allura / Great Vibes** strictly for the tagline.

No more than two primary fonts per design. Bold weights for hierarchy, not all-caps for long text. Confirm font licences with the client before print; web use may embed from Google Fonts.

### Hierarchy

| Token | Family | Size | Weight | Line Height | Letter Spacing | Use |
|---|---|---|---|---|---|---|
| `{typography.display-xl}` | Cinzel / Playfair | 48px | 700 | 1.1 | 0 | Hero h1 |
| `{typography.display-lg}` | Cinzel / Playfair | 36px | 700 | 1.15 | 0 | Section h2 on dark green |
| `{typography.display-md}` | Cinzel / Playfair | 28px | 600 | 1.2 | 0 | Section heads on light |
| `{typography.title-sm}` | Montserrat / Poppins | 16px | 600 | 1.3 | +0.1em | Subheads, nav, section eyebrow |
| `{typography.body-md}` | Open Sans / Lato | 16px | 400 | 1.6 | 0 | Default running text |
| `{typography.body-sm}` | Open Sans / Lato | 14px | 400 | 1.5 | 0 | Card meta, itinerary lines, dates |
| `{typography.caption}` | Open Sans / Lato | 12px | 400 | 1.5 | 0 | Fina print, legal micro-copy |
| `{typography.badge}` | Montserrat / Poppins | 12px | 600 | 1.3 | +0.12em | Eyebrow badges, uppercase tags |

### Principles
Display weights stay moderate — 500–700, never heavy 800+. The serif carries the authority; the sans carries the information. Script is reserved for the tagline and never used for body or labels.

### Note on Font Substitutes
Cinzel is a classical-Latin inspired serif — if it is unavailable, Playfair Display is the closest open-source substitute. The fallback chain in the spec is Cinzel → Playfair Display → Georgia. Body fonts: Open Sans → Lato → Calibri. Do not substitute serifs for the body or sans for the display — the contrast is the brand.

## Layout

### Spacing System
`{spacing.xs}` = 4px · `{spacing.sm}` = 8px · `{spacing.md}` = 16px · `{spacing.lg}` = 24px · `{spacing.xl}` = 32px · `{spacing.section}` = 64px · page-margin = 24px on mobile, 56px+ on desktop. 8px base spacing ladder.

### Grid & Container
Content column capped at ~1200px, centred on the viewport. Multi-column layouts use a 12-column grid; mobile collapses to a single column at `{spacing.lg}`. Generous vertical rhythm — sections separated by ≥64px and the hero by ≥96px above and below.

### Whitespace Philosophy
The brand trusts generous whitespace and photography over typographic muscle. White space is intentional brand space, not emptiness. No cluttered layouts, no endless pop-ups, no stacks of icons.

## Elevation

Elevation is reserved for interactive surfaces only. Shadows stay subtle and warm-toned (green-tinted, never pure black):

- **Card** — `0 1px 0 rgba(11,41,26,0.06), 0 2px 8px rgba(11,41,26,0.08)`
- **Hero / overlay** — `0 8px 32px rgba(11,41,26,0.18)` for modal / overlay backdrops and photo scrims only

Never apply a drop shadow to the logo or any hero element — the brand is quiet.

## Components

### Buttons
- **Primary** — Green `{colors.primary}` background, ivory text `{colors.on-primary}`, 8px radius, full-width or auto-width. The only button in the system that is solid-filled.
- **Secondary / Outline** — Transparent with 1px `{colors.hairline-strong}` border, `{colors.ink}` text, 8px radius. Hover: border goes to `{colors.accent}`.
- **Gold accent** — Champagne Sand `{colors.highlight}` background on dark surfaces with `{colors.on-accent}` text. Used only for action buttons on Deep Safari Green.
- **Ghost** — Transparent, `{colors.ink}` text, no border. Hover only.

### Cards
Warm surface `{colors.surface}`, 1px hairline border, 12px radius, padding `{spacing.lg}`. Photo-first layouts — 4:3 aspect-ratio rectangle clipping, meta text below, never floating decorative borders.

### Top Navigation
- Structure: Destinations · Tours & Experiences · About · Travel Information · Contact/Enquire
- Background: Warm Ivory canvas, no shadow. Active tab: Savanna Gold underline rule. Labels: Montserrat Medium-Semi, wide tracking, `{colors.primary}` on light.
- Mobile: collapsed hamburger menu, full-screen sheet. No endless pop-up modals.

### Product Page Structure (tour / package cards)
Name & summary → Duration → Route (place order + drive estimates) → 3–5 highlights → Inclusions / Exclusions → Price basis, occupancy, child rates, deposit / balance / cancellation → Practical notes (departure point, luggage, accessibility, age limits, weather, what to bring) → Booking action (explicit: "booking considered confirmed once supplier confirms"). Date-stamp quotes; never quote park fees or hours without verifying.

### Forms
Secure, minimal, collecting only what's needed to plan or fulfill a booking. Ivory background, charcoal text, 1px hairline borders, 8px radius. Focused state: Savanna Gold 2px outline.

### Footer
Deep Safari Green band, ivory text, champagne gold headings, 8px radius. Contains: brand logo/wordmark, tagline, core nav, contact and WhatsApp routes, contact details, legal (terms, privacy), and a clear enquiry path.

## Responsive Behavior

- Mobile-first. Single column below `{spacing.lg}`; two-column grids above.
- Touch targets ≥ 44px; nav hamburger ≥ 48px; body text ≥ 16px on mobile.
- Photo heroes scale with `aspect-ratio: 16/9` on desktop, `16/10` on mobile.
- No horizontal overflow; body copy remains readable at 320px.

## Known Gaps

- **Logo** — Not yet supplied by the client. The literal "LOGO" placeholder is used in the site header/footer and is the main open item. All other components are designed around it.
- **Photos** — Owner/client will supply tour, people and vehicle photography. The design assumes authentic safari landscapes, boutique lodges, scenic coastlines, golden-hour warmth. Photography must be high-resolution, natural colour, never misleading composites.
- **Exact business contacts** — WhatsApp route, email, address — owed by the client. All contact details in the current prototype are placeholders.
- **Testimonials** — Client has not yet provided guest photos/stories; do not invent.
- **Domain registration** — Pending. Styling is ready for any future domain.
- **Font licences** — Cinzel / Playfair Display / Montserrat / Open Sans are Google Fonts; licence terms confirmed for web use only. Confirm with the client before print use.
- **Confirmation language** — Prototype copy should avoid promising bookings until a supplier confirms them.
- **Exact hex values** — The guideline is a working brand standard. Colour values are recommended production specs pending reconciliation with the final approved logo master (the brief says the logo will arrive later).
