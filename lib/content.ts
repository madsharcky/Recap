/*
  The content module — the single source of truth for everything the public
  pages display (spec #1, issue #3). Every category, tour, FAQ entry, route
  copy block and contact placeholder lives here, in English, in RECAP's
  professional-operator voice, so future i18n is a translation pass over one
  file rather than a rewrite.

  Every fact in this file comes from one of three places:
  - the client brief (docs/customer-local/to-questionnaire-judiths-kenya-tours.md,
    all 33 answers verbatim, 2026-11-26; local-only, gitignored — never commit it);
  - a logged reference (ADR 0001: each reference price carries its source);
  - a marked placeholder for what the client has not provided yet.

  Nothing is invented: no reviews, no real contacts, no prices beyond the
  logged reference set, no itinerary beyond the client's own words.
*/

export const SITE = {
  businessName: "RECAP Tours and Travel",
  // the brand signature (RECAP brand guideline, Edition 1.0) — script accent, never body text
  tagline: "Explore. Experience. Create Memories",
  locatedIn: "Nairobi, Kenya",
  // Support line — used selectively (hero, footer lede), never as a second signature
  supportLine: "Journeys thoughtfully planned. Memories made to last.",
  // The client brief names no logo yet. The logo is the wordmark "RECAP" in the
  // header (spec, branding) — logo artwork is owed by the client, so the literal
  // placeholder stays.
  logoPlaceholder: true,
} as const;

/* ---------------------------------------------------------------- photos */

/**
  Licensed stand-in photographs of the real destinations. Every frame is a
  STAND-IN for the client's own photograph: the report (docs/content-module-report.md)
  lists each one's photographer, licence and source page, and the client's
  photograph replaces it one for one before launch (spec, imagery). Alt text
  is written new — the file titles name someone else's place.
*/
export type Photo = {
  /** public/assets/photos-relative path, as the <img> src */
  src: string;
  /** 2x-ish srcset for the hero */
  srcSet?: string;
  width: number;
  height: number;
  alt: string;
  by: string;
  licence: string;
  licenceUrl: string;
  page: string;
  source: "Wikimedia Commons";
};

export const PHOTOS = {
  hero: {
    src: "/assets/photos/photo-f181901610.webp",
    srcSet:
      "/assets/photos/photo-f181901610-500.webp 500w, /assets/photos/photo-f181901610-960.webp 960w, /assets/photos/photo-f181901610-1280.webp 1280w, /assets/photos/photo-f181901610.webp 1920w",
    width: 1920,
    height: 1280,
    alt: "Masai Mara landscape at sunset",
    by: "Daniel Case",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    page: "https://commons.wikimedia.org/wiki/File:Landscape_of_Masai_Mara,_Kenya,_at_sunset.jpg",
    source: "Wikimedia Commons",
  },
  wildlife: {
    src: "/assets/photos/photo-f124793824.webp",
    srcSet:
      "/assets/photos/photo-f124793824-500.webp 500w, /assets/photos/photo-f124793824-960.webp 960w, /assets/photos/photo-f124793824.webp 1280w",
    width: 1280,
    height: 837,
    alt: "Masai Mara landscape",
    by: "flowcomm",
    licence: "CC BY 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by/2.0",
    page: "https://commons.wikimedia.org/wiki/File:Landscape,_Masai_Mara,_Kenya_(52452028118).jpg",
    source: "Wikimedia Commons",
  },
  lake: {
    src: "/assets/photos/photo-f194876096.webp",
    srcSet:
      "/assets/photos/photo-f194876096-500.webp 500w, /assets/photos/photo-f194876096-960.webp 960w, /assets/photos/photo-f194876096.webp 1280w",
    width: 1280,
    height: 962,
    alt: "Lake Naivasha shoreline",
    by: "Letherian3",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    page: "https://commons.wikimedia.org/wiki/File:Lake_Naivasha_Kenya_0111.jpg",
    source: "Wikimedia Commons",
  },
  coast: {
    src: "/assets/photos/photo-f25863446.webp",
    srcSet:
      "/assets/photos/photo-f25863446-500.webp 500w, /assets/photos/photo-f25863446-960.webp 960w, /assets/photos/photo-f25863446.webp 1280w",
    width: 1280,
    height: 962,
    alt: "Diani Beach",
    by: "FredD",
    licence: "CC BY-SA 3.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0",
    page: "https://commons.wikimedia.org/wiki/File:Diani_beach.JPG",
    source: "Wikimedia Commons",
  },
  cultural: {
    src: "/assets/photos/photo-f172064342-960.webp",
    srcSet:
      "/assets/photos/photo-f172064342-500.webp 500w, /assets/photos/photo-f172064342-960.webp 960w",
    width: 960,
    height: 722,
    alt: "Karen Blixen Museum House in Nairobi",
    by: "さえぼー",
    licence: "CC0",
    licenceUrl: "http://creativecommons.org/publicdomain/zero/1.0/deed.en",
    page: "https://commons.wikimedia.org/wiki/File:Karen_Blixen_Museum_House.jpg",
    source: "Wikimedia Commons",
  },
  savannaSafari: {
    src: "/assets/photos/photo-f2612785.webp",
    srcSet:
      "/assets/photos/photo-f2612785-500.webp 500w, /assets/photos/photo-f2612785-960.webp 960w, /assets/photos/photo-f2612785.webp 1280w",
    width: 1280,
    height: 883,
    alt: "Elephants in Amboseli National Park",
    by: "Paul Mannix",
    licence: "CC BY-SA 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/2.0",
    page: "https://commons.wikimedia.org/wiki/File:Loxodonta_africana_-Amboseli_National_Park,_Kenya-8.jpg",
    source: "Wikimedia Commons",
  },
  how: {
    src: "/assets/photos/photo-f176792351-960.webp",
    srcSet:
      "/assets/photos/photo-f176792351-500.webp 500w, /assets/photos/photo-f176792351-960.webp 960w",
    width: 960,
    height: 640,
    alt: "A safari vehicle in the morning at Samburu National Reserve",
    by: "Daniel Case",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    page: "https://commons.wikimedia.org/wiki/File:Morning_Samburu_National_Reserve_landscape_with_safari_vehicle,_Kenya.jpg",
    source: "Wikimedia Commons",
  },
  why: {
    src: "/assets/photos/photo-f182462810.webp",
    srcSet:
      "/assets/photos/photo-f182462810-500.webp 500w, /assets/photos/photo-f182462810-960.webp 960w, /assets/photos/photo-f182462810.webp 1280w",
    width: 1280,
    height: 810,
    alt: "Safari vehicle parked under an acacia tree on a savanna",
    by: "Daniel Case",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    page: "https://commons.wikimedia.org/wiki/File:Safari_vehicle_parked_under_acacia_tree_on_savanna,_Maasai_Mara,_Kenya.jpg",
    source: "Wikimedia Commons",
  },
  nairobiCity: {
    src: "/assets/photos/photo-f202243592-960.webp",
    srcSet:
      "/assets/photos/photo-f202243592-500.webp 500w, /assets/photos/photo-f202243592-960.webp 960w",
    width: 960,
    height: 722,
    alt: "Nairobi city skyline viewed from Upper Hill",
    by: "Elite Jac",
    licence: "CC BY 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by/4.0",
    page: "https://commons.wikimedia.org/wiki/File:View_of_Nairobi_City,_Kenya._As_taken_from_Upper_Hill.jpg",
    source: "Wikimedia Commons",
  },
} as const satisfies Record<string, Photo>;

export const HERO_PHOTO: Photo = PHOTOS.hero;

/* ---------------------------------------------------------- categories */

export type Category = {
  id: "wildlife" | "lake-nature" | "coastal" | "cultural";
  name: string;
  /** one line, RECAP's voice */
  blurb: string;
  /** the client's own listed destinations (brief Q1) */
  destinations: string[];
  photo: Photo;
};

export const CATEGORIES: Category[] = [
  {
    id: "wildlife",
    name: "Wildlife safaris and national parks",
    blurb:
      "Multi-day safaris and half-day park visits into Kenya's reserve lands.",
    destinations: [
      "Masai Mara National Reserve",
      "Amboseli National Park",
      "Tsavo East National Park",
      "Tsavo West National Park",
      "Lake Nakuru National Park",
      "Nairobi National Park",
    ],
    photo: PHOTOS.wildlife,
  },
  {
    id: "lake-nature",
    name: "Lake, nature and adventure",
    blurb:
      "Full-day water, forest and tea-country escapes, and three-day Lake Victoria journeys.",
    destinations: [
      "Lake Naivasha National Park",
      "Hell's Gate National Park",
      "Lake Victoria Tours",
      "Karura Forest",
      "Tea Farm",
    ],
    photo: PHOTOS.lake,
  },
  {
    id: "coastal",
    name: "Coastal Kenya and beach holidays",
    blurb:
      "From three days on the coast, with beachfront stays and the islands.",
    destinations: [
      "Diani Beach",
      "Watamu",
      "Malindi",
      "Lamu Island",
      "Mombasa",
      "Wasini Island",
    ],
    photo: PHOTOS.coast,
  },
  {
    id: "cultural",
    name: "Cultural, historical and unique experiences",
    blurb:
      "Half-day and full-day tours of Nairobi's museums, reserves and story-telling places.",
    destinations: [
      "Bomas of Kenya",
      "Karen Blixen Museum",
      "Giraffe Centre",
      "Sheldrick Wildlife Trust",
      "Nairobi Museum",
    ],
    photo: PHOTOS.cultural,
  },
];

/* ------------------------------------------------------------- tours */

export type ReferencePrice = {
  /** the "from" price as published by the regional operator */
  from: string;
  currency: "KES" | "CHF";
  perPerson: boolean;
  source: {
    operator: string;
    listing: string;
    url: string;
    checkedAt: string;
  };
};

/*
  An itinerary block is one line of the tour's shape: for the half-day archetype it is a time block
  (the client's own words, not a made-up schedule); for the multi-day archetype it is a day row,
  whose text is an honest placeholder until the client confirms the itinerary.
*/
export type ItineraryBlock =
  | { kind: "time"; time: string; text: string }
  | { kind: "day"; text: string; placeholder?: boolean };

export type Tour = {
  slug: string;
  name: string;
  /** the two agreed detail archetypes (spec #1) */
  archetype: "multi-day safari Package" | "half-day city tour";
  category: Category["id"];
  duration: string;
  groupSize: string;
  vehicle: string;
  languages: string[];
  /** route description — null until the client confirms it (placeholder in the page) */
  route: string | null;
  /** honest highlights — empty until the client confirms them (placeholder in the page) */
  highlights: string[];
  /** the client has not provided a meeting point — always marked pending */
  meetingPoint: null;
  itinerary: ItineraryBlock[];
  inclusions: string[];
  exclusions: string[];
  referencePrice: ReferencePrice;
  photo: Photo;
  /** the honest headline the hero h1 shows — the tour name plus where it starts (Nairobi);
      derived from the brief, never invented */
  headline: string;
  /** every archetype in this module is a draft pending the client's confirmation */
  status: "draft";
};

export const TOURS: Tour[] = [
  {
    slug: "3-day-masai-mara-safari",
    name: "3-Day Masai Mara Safari Package",
    headline: "3-Day Masai Mara Safari Tours",
    archetype: "multi-day safari Package",
    category: "wildlife",
    duration: "3 days / 2 nights",
    groupSize:
      "No fixed group size — solo, private family and joining tours depend on vehicle capacity",
    vehicle: "4x4 Land Cruiser or Safari Van",
    languages: ["English", "Swahili"],
    route: null,
    highlights: [],
    meetingPoint: null,
    // Three day rows (the safari runs 3 days / 2 nights, stated in the duration); each is an honest
    // placeholder — the itinerary is confirmed per customer on WhatsApp, not invented here.
    itinerary: [
      { kind: "day", text: "Confirmed per customer on WhatsApp", placeholder: true },
      { kind: "day", text: "Confirmed per customer on WhatsApp", placeholder: true },
      { kind: "day", text: "Confirmed per customer on WhatsApp", placeholder: true },
    ],
    inclusions: [
      "Transport in a suitable safari vehicle",
      "Professional driver-guide service",
      "Park and conservancy fee",
      "Accommodation",
      "Meals as specified in the itinerary",
      "Scheduled activities",
    ],
    exclusions: [],
    referencePrice: {
      from: "Ksh 23,100",
      currency: "KES",
      perPerson: true,
      source: {
        operator: "Bonfire Adventures",
        listing: "3 Days Samburu",
        url: "https://bonfireadventure.com/packages/3-days-samburu/",
        checkedAt: "2026-11-28",
      },
    },
    photo: PHOTOS.savannaSafari,
    status: "draft",
  },
  {
    slug: "half-day-nairobi-national-park-tour",
    name: "Half-Day Nairobi National Park Tour",
    headline: "Half-Day Nairobi National Park Tour",
    archetype: "half-day city tour",
    category: "wildlife",
    duration: "Half day (approx. 5 hours, from 6:00 AM to 11:00 AM)",
    groupSize:
      "No fixed group size — solo, private family and joining tours depend on vehicle capacity",
    vehicle: "Toyota Noah / Voxy for city tours",
    languages: ["English", "Swahili"],
    route: null,
    highlights: [],
    meetingPoint: null,
    itinerary: [
      { kind: "time", time: "About 6:00 AM", text: "Depart Nairobi" },
      { kind: "time", time: "", text: "Explore Nairobi National Park" },
      { kind: "time", time: "About 11:00 AM", text: "Return to Nairobi" },
    ],
    inclusions: [
      "Transport in a suitable city vehicle",
      "Professional driver-guide service",
      "Park and conservancy fee",
      "Scheduled activities",
    ],
    exclusions: [],
    referencePrice: {
      from: "CHF 163",
      currency: "CHF",
      perPerson: true,
      source: {
        operator: "Mara Triangle Safaris",
        listing: "½-Day Classic Nairobi National Park",
        url: "https://www.safaribookings.com/tours/t82859",
        checkedAt: "2026-11-28",
      },
    },
    photo: PHOTOS.nairobiCity,
    status: "draft",
  },
];

export const getTour = (slug: string) => TOURS.find((t) => t.slug === slug);

/* -------------------------------------------------------------- FAQ */

export type Faq = { q: string; a: string; placeholder?: boolean };

export const FAQ: Faq[] = [
  {
    q: "What is included in the package?",
    a: "Transport, driver-guide, park fees, accommodation, meals and activities — exclusions are per package.",
  },
  {
    q: "What destinations do you cover?",
    a: "Wildlife, Lake and coast, nature and culture — the tours page lists every destination.",
  },
  {
    q: "What does the tour cost?",
    a: "From-prices shown are indicative reference prices — RECAP confirms rates per customer on WhatsApp.",
  },
  {
    q: "Can I customise the itinerary?",
    a: "Yes — accommodation, activities and dates can all be tailored.",
  },
  {
    q: "Do you offer private tours?",
    a: "Yes — solo, private, family and joining tours, depending on vehicle capacity.",
  },
  {
    q: "What accommodation options are available?",
    a: "Specified per package — confirm on WhatsApp.",
    placeholder: true,
  },
  {
    q: "What vehicles do you use?",
    a: "4x4 Land Cruiser and Safari Vans for safaris; Toyota Noah or Voxy for city tours.",
  },
  {
    q: "Are there months when you're fully booked?",
    a: "Peak seasons — school holidays, festive seasons, international travel.",
  },
  {
    q: "Is a deposit required?",
    a: "Yes — a deposit confirms the booking; it is confirmed per customer on WhatsApp.",
  },
  {
    q: "How do I pay?",
    a: "Card via a Stripe Payment link, or M-Pesa.",
  },
  {
    q: "What is the cancellation and refund policy?",
    a: "Being confirmed by the business — ask on WhatsApp before paying.",
    placeholder: true,
  },
  {
    q: "Are airport transfers offered?",
    a: "Being confirmed by the business — confirm on WhatsApp.",
    placeholder: true,
  },
  {
    q: "Can you help with hotel or flight bookings?",
    a: "Being confirmed by the business — confirm on WhatsApp.",
    placeholder: true,
  },
  {
    q: "What should I carry or wear?",
    a: "Confirmed per package — ask on WhatsApp for the list.",
    placeholder: true,
  },
];

/* ----------------------------------------------------------- copy */

/**
  The three differentiators, in the business's own voice. The client brief (Q11)
  phrases the third with an umbrella word that collapses many distinct nations
  and cultures into a single label; the site does NOT use that framing. The
  third differentiator is instead the actual, specific claim: Nairobi-based and
  Kenyan, guided by a licensed individual guide.
*/
const DIFFERENTIATORS = [
  "Professional service — every client is made to feel that their journey was thoughtfully created for them.",
  "Personalised experiences — every tour is tailored to your schedule and your budget.",
  "Genuine Kenyan hospitality — Nairobi-based, guided by a licensed individual guide.",
] as const;

export const COPY = {
  home: {
    h1: "Safaris and tours across Kenya",
    lead: "RECAP Tours and Travel plans safaris, nature escapes, coastal stays and cultural tours around Kenya — every tour tailored to your schedule and your budget.",
    fact: "From Nairobi, Kenya — where every tour starts",
    kicker: "RECAP Tours and Travel",
    primary: { label: "Explore our tours", href: "/tours" },
    secondary: { label: "Enquire", href: "/contact" },
    categoriesHeading: "The four kinds of trip",
    categoriesSub:
      "RECAP covers the whole country — four kinds of trip, every one planned around your schedule and your budget.",
    featuredHeading: "Featured tours",
    featuredSub:
      "The two tours in the catalogue today — both are drafts, every one confirmed per customer.",
    whyHeading: "Why RECAP",
    whyLead:
      "RECAP is a professional tour operator based near Nairobi, shaped by academic training, hospitality-industry experience and practical exposure to travel operations — including a tourism attachment in Rwanda.",
    whyPromises: [...DIFFERENTIATORS],
    howHeading: "How a booking runs",
    howSub: "Three steps from a first message to a confirmed trip.",
    howSteps: [
      { step: "Pick a tour", line: "A Standard package, or a Custom tour built to your preferences." },
      { step: "Chat on WhatsApp", line: "Share your dates, your group and your budget — a driver-guide replies." },
      { step: "Confirm with a deposit", line: "A deposit is required to confirm — the amount and your payment link follow by WhatsApp." },
    ],
    testimonialsHeading: "Testimonials",
    testimonialsLine:
      "There are no verified reviews yet — RECAP is still building its collection. Verified reviews will appear here as they arrive.",
    testimonialsFollow: "Follow RECAP",
    closingHeading: "Ready to plan it with us?",
    closingDeposit:
      "A deposit is required to confirm — the amount and your payment link follow by WhatsApp.",
  },
  toursIndex: {
    h1: "Tours and travel from Nairobi",
    lead: "RECAP Tours and Travel plans safaris, nature escapes, coastal stays and cultural experiences around Kenya — every tour tailored to your schedule and your budget.",
    kicker: "RECAP Tours and Travel",
    heroActions: { quote: "Enquire", whatsapp: "Ask on WhatsApp" },
    comingSoon:
      "No tours in this category are live yet. Ask a driver-guide on WhatsApp for the current options.",
    card: {
      from: "From",
      perPerson: "per person · reference price",
      duration: "Duration",
      groupSize: "Group size",
      vehicle: "Vehicle",
      view: "View the tour",
    },
    closingHeading: "Ready to plan it with us?",
    closingText:
      "Tell us your dates and your budget — we reply on WhatsApp.",
  },
  credits: {
    h1: "Credited photographs — RECAP Tours",
    kicker: "Photographs",
    lead: "Nine frames, all from Wikimedia Commons — each credited to its photographer and licence.",
    heroActions: { tours: "Explore tours", quote: "Enquire" },
    listHeading: "The frames and their sources",
    closingHeading: "Ready to plan it with us?",
  },
  tourDetail: {
    heroActions: { quote: "Enquire", whatsapp: "Ask on WhatsApp" },
    routeHeading: "Route",
    routePlaceholder: "Route and drive estimates are set per package — ask a driver-guide on WhatsApp.",
    highlightsHeading: "Highlights",
    highlightsPlaceholder: "Highlights are being confirmed per package — ask a driver-guide on WhatsApp.",
    practicalNotesHeading: "Practical notes",
    practicalNotesPlaceholder: "Departure point, luggage, accessibility, age limits, weather and what to bring are set per package — ask a driver-guide on WhatsApp.",
    itineraryHeading: "Itinerary",
    itinerarySub: {
      day: "The trip runs 3 days and 2 nights — the day-by-day rhythm is set per customer.",
      time: "The trip runs about 5 hours — the schedule is set per customer.",
    },
    inclusionsHeading: "What is included",
    exclusionsHeading: "What is not included",
    exclusionsPending: "None are listed for this package yet — exclusions are set per customer.",
    detailsHeading: "Price and details",
    detailsLead: "The reference price is a starting point — the final cost, vehicle option and meeting point are set per customer.",
    meetingPending: "Set per customer — ask a driver-guide on WhatsApp.",
    deposit: "A deposit is required to confirm — the amount and your payment link follow by WhatsApp.",
    customNote: "Can't find the details you want? Every package can be tailored — accommodation, activities or travel dates. Ask for a custom tour and we will reply on WhatsApp.",
    closingHeading: "Ready to plan it with us?",
  },
  about: {
    h1: "About RECAP",
    kicker: "RECAP Tours and Travel",
    lead: "RECAP Tours and Travel is a professional tour operator based near Nairobi, built on a passion for travel, tourism and hospitality — and on a desire to connect people with meaningful experiences.",
    fact: "From Nairobi, Kenya — where every tour starts",
    heroActions: { quote: "Enquire", tours: "See the tours" },
    storyHeading: "Our history",
    story:
      "The business was born out of a passion for travel, tourism and hospitality and the desire to connect people with meaningful experiences. It is shaped by academic training, hospitality-industry experience and practical exposure to travel operations — including a tourism attachment in Rwanda, where tour operations, destination experiences, cultural tourism and hospitality were learned hands on with international travellers.",
    promisesHeading: "What makes RECAP different",
    promises: [...DIFFERENTIATORS],
    credentialsHeading: "Credentials and accreditation",
    credentials: [
      { name: "Individual tour guide licence", state: "Held" },
      { name: "Tour operator licence", state: "In progress" },
    ],
    credentialsFutureLabel: "More accreditations",
    credentialsFutureNote: "This slot opens as the business grows.",
    credentialsNote:
      "The credentials and accreditation section is updated as the business grows.",
    closingHeading: "Ready to plan it with us?",
    closingDeposit:
      "A deposit is required to confirm — the amount and your payment link follow by WhatsApp.",
  },
  contact: {
    h1: "Tours and travel from Nairobi",
    kicker: "Enquire",
    lead: "Enquire with RECAP Tours and Travel. WhatsApp is the fastest way to reach a driver-guide — send your dates and your budget.",
    fact: "From Nairobi, Kenya — where every tour starts",
    heroActions: { quote: "Enquire", tours: "Ask on WhatsApp" },
    note: "Official contacts are being confirmed — the WhatsApp number shown in the corner is a placeholder.",
    closingHeading: "Ready to plan it with us?",
    closingDeposit:
      "A deposit is required to confirm — the amount and your payment link follow by WhatsApp.",
    form: {
      heading: "Ask RECAP for a quote",
      lead: "Tell us your dates and your budget — we reply on WhatsApp or email. The deposit is confirmed per customer before anything is booked.",
      labels: {
        name: "Full name",
        email: "Email",
        phone: "Phone / WhatsApp (optional)",
        tour: "Tour of interest",
        groupSize: "Group size",
        dates: "Preferred dates",
        message: "Message",
      },
      tourPlaceholder: "Choose a tour",
      notSureOption: "Not sure yet — help me choose",
      flexibleOption: "Flexible — no fixed date",
      note: "Your enquiry is not sent anywhere yet — the live inbox is a pre-launch open item. Until then, WhatsApp is the fastest route.",
      submit: "Send my enquiry",
      confirmKicker: "Enquiry received",
      confirmTitle: "We'll reply on WhatsApp or email",
      confirmBody: "A driver-guide will reply to you on WhatsApp or email with a tailored quote. For anything time-critical, use the WhatsApp button on the page.",
      sendAnother: "Send another enquiry",
      errors: {
        nameRequired: "Please enter your full name.",
        emailRequired: "Please enter your email.",
        emailInvalid: "That doesn't look like a valid email — check it and try again.",
        phoneInvalid: "That doesn't look like a valid phone or WhatsApp number.",
        tourRequired: "Please choose a tour — or tell us you're not sure yet.",
        datesRequired: "Please choose a preferred date, or tick “Flexible”.",
        groupSizeRequired: "Please enter your group size.",
        groupSizeInvalid: "Group size must be a whole number between 1 and 20.",
        messageRequired: "Please tell us a little about your trip.",
        messageTooShort: "A little more detail would help — at least a sentence or two.",
      },
    },
    contactBlock: {
      heading: "Reach RECAP",
      whatsappLede: "WhatsApp is the fastest way to reach a driver-guide.",
      phoneNote: "Phone — being confirmed by the business",
      emailNote: "Email — being confirmed by the business",
    },
    faqHeading: "Frequently asked questions",
  },
  legal: {
    h1: "Legal — RECAP",
    kicker: "Legal",
    lead: "Who is responsible for what on this website, how its content is presented, and what RECAP Tours and Travel does and does not guarantee.",
    fact: "Based near Nairobi, Kenya — where every tour starts",
    heroActions: { quote: "Enquire", tours: "See the tours" },
    sectionHeading: "Legal and site information",
    purposeHeading: "About this website",
    purpose: "This website is RECAP Tours and Travel's public presence — a general source of information about its tours and services. Nothing here is a binding offer or a confirmation.",
    dataHeading: "How your enquiry is handled",
    data: "RECAP only uses the details you choose to send — by message, WhatsApp or the enquiry form — to reply to your enquiry. It does not use them for anything else, and this site has no live inbox yet; WhatsApp is the fastest route.",
    guaranteeHeading: "What this site does not guarantee",
    guarantees: "Routes, reference prices, vehicle options and meeting points are quoted as reference only and set per customer. RECAP makes no guarantee of availability or outcome — no contract is formed until a quote is confirmed with the customer.",
    placeholderHeading: "The website's pre-launch phase",
    placeholder: "This site is in pre-launch phase: some contacts, credentials and form delivery are not final and are marked as such throughout. Nothing rendered here is a final commitment.",
    responsibilityHeading: "Who is responsible",
    responsibility: "Hailight — the builder of this website — is not responsible for any of the content on this site or for any contracts, quotes or services made by RECAP Tours and Travel. All content, contracts and obligations sit with RECAP Tours and Travel.",
    builderCredit: "Made by Hailight",
    builderEmail: "info@hailight.ch",
    builderWebsite: "www.hailight.ch",
    closingHeading: "Ready to plan it with us?",
    closingText: "Tell us your dates and your budget — we reply on WhatsApp.",
  },
  destinations: {
    h1: "Tours across Kenya",
    kicker: "Where RECAP goes",
    lead: "Four kinds of trip across Kenya — every one planned around your schedule and your budget.",
    heroActions: { tours: "See the tours", quote: "Enquire" },
    sectionHeading: "The four kinds of trip",
    sectionSub:
      "Every category lists its destinations. If your place is not on the list, ask a driver-guide — every tour is tailored.",
    destinationsHeading: "Destinations",
    destinationsSub: "Place names in this list come straight from the business brief.",
    closingHeading: "Ready to plan it with us?",
    closingText: "Tell us your dates and your budget — we reply on WhatsApp.",
    closingDeposit:
      "A deposit is required to confirm — the amount and your payment link follow by WhatsApp.",
  },
  travelInformation: {
    h1: "Travel details for RECAP tours",
    kicker: "Travel Information",
    lead: "The practical details for your journey from Nairobi — honest about what is set out today and what is confirmed per customer.",
    heroActions: { tours: "See the tours", quote: "Enquire" },
    sections: [
      {
        heading: "Starting point",
        body: "Every RECAP journey starts from Nairobi, Kenya — the vehicle meets you where you are.",
      },
      {
        heading: "How bookings run",
        body: "Pick a tour, share your dates and budget on WhatsApp, and confirm with a deposit — the amount and your payment link follow on WhatsApp.",
      },
      {
        heading: "What is not final yet",
        body: "Departure points, drive estimates, accessibility, luggage, age limits, weather and what to bring are confirmed per package — ask a driver-guide on WhatsApp before you book.",
      },
    ],
    // The three honest booking steps, rendered as the numbered step-by-step
    // list on /travel-information. The icons live in the page (JSX); the copy
    // lives here. Nothing is invented beyond the home page's how-it-works steps.
    bookingSteps: [
      { label: "Pick a tour", sub: "Standard or Custom" },
      { label: "Chat on WhatsApp", sub: "Dates and budget" },
      { label: "Confirm with a deposit", sub: "Payment link on WhatsApp" },
    ],
    closingHeading: "Ready to plan it with us?",
    closingText: "Tell us your dates and your budget — we reply on WhatsApp.",
    closingDeposit:
      "A deposit is required to confirm — the amount and your payment link follow by WhatsApp.",
  },
  faq: {
    h1: "Frequently asked questions",
    lead: "The questions travellers ask before they book — answered here so you do not have to ask.",
  },
} as const;

/* ---------------------------------------------------------- contacts */

/**
  Placeholder contacts until the client supplies the official values (brief Q18).
  No real-format phone number or email address is rendered anywhere.
*/
export const CONTACTS = {
  whatsapp: {
    value: "0000000000",
    href: "https://wa.me/0000000000",
    display: "WhatsApp",
    placeholder: true,
    note: "Number to be confirmed by the client before launch",
  },
  phone: {
    value: null,
    href: null,
    display: "Phone",
    placeholder: true,
    note: "Phone number to be confirmed by the client before launch",
  },
  email: {
    value: null,
    href: null,
    display: "Email",
    placeholder: true,
    note: "Email to be confirmed by the client before launch",
  },
  instagram: {
    value: "https://www.instagram.com/",
    href: "https://www.instagram.com/",
    display: "Instagram",
    placeholder: true,
    note: "Profile to be confirmed by the client before launch",
  },
  facebook: {
    value: "https://www.facebook.com/",
    href: "https://www.facebook.com/",
    display: "Facebook",
    placeholder: true,
    note: "Profile to be confirmed by the client before launch",
  },
  mpesa: {
    value: null,
    href: null,
    display: "M-Pesa",
    placeholder: true,
    note: "M-Pesa number to be confirmed by the client before launch",
  },
} as const;

export type Contacts = typeof CONTACTS;
