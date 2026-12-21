/* eslint-disable @next/next/no-img-element -- the design kit is plain files from public/assets, not next/image; the hero and section photographs are kit-rendered images. */
/*
  Contact / Get a quote (issue #8, spec #1) — the enquiry form (client-side
  validation, lead capture with a confirmation state), the contact block
  (WhatsApp primary, phone and email placeholders) and the FAQ answering every
  pre-booking question. In v1 the form is lead capture, not a booking engine
  (ADR 0002): it is not sent anywhere yet — the live inbox is a pre-launch open
  item, and WhatsApp is the fastest route until then.

  The page is the standard skeleton: the hero (split), the form section, the
  contact block, the FAQ (two screens) and the closing call. All copy comes from
  the content module; nothing is invented.
*/

import Link from "next/link";
import type { CSSProperties } from "react";
import Moments from "@/components/moments";
import EnquiryForm from "@/components/enquiry-form";
import { COPY, FAQ, CONTACTS, HERO_PHOTO, PHOTOS } from "@/lib/content";
import { pageMetadata } from "@/lib/seo";
import { buildFaqJsonLd, serializeJsonLd } from "@/lib/jsonld";


export const metadata = pageMetadata({
  title: "Contact",
  description: COPY.contact.lead,
  path: "/contact",
});

const IMAGE_STYLE = {
  "--ly-pos": "50% 50%",
  "--ly-pos-phone": "50% 50%",
} as CSSProperties;


export default function Contact() {
  const c = COPY.contact;
  const block = c.contactBlock;

  return (
    <>
      {/* JSON-LD: FAQPage for the real (non-placeholder) answers, derived from the content module */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(buildFaqJsonLd()) }}
      />
      {/* the hero — the words on the left, the photograph on the right */}
      <section className="hero hero--split" data-enter aria-labelledby="hero-h">
        <div className="wrap">
          <div className="hero-text grid hero__grid">
            <div className="hero__text span-5">
              <p className="hero__kicker">
                <span className="dot" aria-hidden="true"></span>
                {c.kicker}
              </p>
              <h1 id="hero-h">{c.h1}</h1>
              <p className="hero__lead">{c.lead}</p>
              <p className="hero__fact">{c.fact}</p>
              <div className="btn-row">
                <Link className="btn btn--primary" href="#get-a-quote">
                  {c.heroActions.quote}
                </Link>
                <a className="btn btn--secondary" href={CONTACTS.whatsapp.href} data-placeholder="">
                  {c.heroActions.tours}
                </a>
              </div>
            </div>
            <div className="hero__media span-6 start-7">
              <img
                src={HERO_PHOTO.src}
                alt={HERO_PHOTO.alt}
                fetchPriority="high"
                style={IMAGE_STYLE}
              />
            </div>
          </div>
        </div>
      </section>

      {/* the enquiry form — the one booking surface of the page */}
      <section className="section" id="get-a-quote" aria-labelledby="enquiry-h">
        <div className="wrap">
          <div className="section-head">
            <h2 id="enquiry-h">{c.form.heading}</h2>
            <p>{c.form.lead}</p>
          </div>
          <EnquiryForm />
        </div>
      </section>

      {/* the contact block — WhatsApp primary, phone and email placeholders */}
      <section className="section split" id="contact-block" data-contact-block="" aria-labelledby="contact-block-h">
        <div className="wrap grid">
          <div className="split__text">
            <div className="section-head">
              <h2 id="contact-block-h">{block.heading}</h2>
            </div>
            <div className="contact-block">
              <div className="contact-block__row">
                <p className="t-label">WhatsApp</p>
                <p className="contact-block__note">{block.whatsappLede}</p>
                <a className="btn btn--primary" href={CONTACTS.whatsapp.href} data-placeholder="">
                  Chat on WhatsApp
                </a>
              </div>
              <div className="contact-block__row">
                <p className="t-label">Phone</p>
                <p className="contact-block__placeholder" data-placeholder="">{block.phoneNote}</p>
              </div>
              <div className="contact-block__row">
                <p className="t-label">Email</p>
                <p className="contact-block__placeholder" data-placeholder="">{block.emailNote}</p>
              </div>
            </div>
          </div>
          <div className="split__photo">
            <img
              className="split-photo"
              src={PHOTOS.nairobiCity.src}
              alt={PHOTOS.nairobiCity.alt}
              style={IMAGE_STYLE}
              loading="lazy"
            />
          </div>
        </div>
      </section>

      {/* the FAQ — the pre-booking questions */}
      <section className="section" id="faq" data-faq="" aria-labelledby="faq-h">
        <div className="wrap">
          <div className="section-head">
            <h2 id="faq-h">{c.faqHeading}</h2>
          </div>
          <dl className="faq__list">
            {FAQ.map((item) => (
              <div className="faq__item" key={item.q}>
                <dt className="faq__q">{item.q}</dt>
                <dd className="faq__a" data-placeholder={item.placeholder ? "" : undefined}>{item.a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* the closing call — the one booking surface of the page */}
      <Moments />
      <section className="section statement" id="closing" data-moment="word-highlight" aria-label={c.closingHeading}>
        <div className="wrap">
          <p className="t-label">{c.closingHeading}</p>
          <p className="mo-wh__text">
            Tell us your dates and your budget — we reply on{" "}
            <strong>WhatsApp</strong>.
          </p>
          <p className="deposit-line"><b>{c.closingDeposit}</b></p>
          <div className="btn-row">
            <Link className="btn btn--primary" href="#get-a-quote">
              {c.heroActions.quote}
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
