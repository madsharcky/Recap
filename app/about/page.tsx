/* eslint-disable @next/next/no-img-element -- the design kit is plain files from public/assets, not next/image; the hero and section photographs are kit-rendered images. */
/*
  About (#7) — RECAP's story and credentials, in the business voice. The page is
  the same skeleton as the home page: the hero (split, with the CTA), the story
  and differentiators with the credentials strip, and the closing call with the
  dealt word-highlight moment. The business is presented as RECAP Tours and
  Travel, not as a personal brand (brief Q13): no names, no stats, no photos of a
  person — the client's own story words, the business's own voice.
*/

import Link from "next/link";
import type { CSSProperties } from "react";
import Moments from "@/components/moments";
import { COPY, PHOTOS } from "@/lib/content";
import { pageMetadata } from "@/lib/seo";


export const metadata = pageMetadata({
  title: "About",
  description: COPY.about.lead,
  path: "/about",
});

const IMAGE_STYLE = {
  "--ly-pos": "50% 50%",
  "--ly-pos-phone": "50% 50%",
} as CSSProperties;

export default function About() {
  const c = COPY.about;

  return (
    <>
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
                <Link className="btn btn--primary" href="/contact">
                  {c.heroActions.quote}
                </Link>
                <Link className="btn btn--secondary" href="/tours">
                  {c.heroActions.tours}
                </Link>
              </div>
            </div>
            <div className="hero__media span-6 start-7">
              <img
                src={PHOTOS.nairobiCity.src}
                alt={PHOTOS.nairobiCity.alt}
                fetchPriority="high"
                style={IMAGE_STYLE}
              />
            </div>
          </div>
        </div>
      </section>

      {/* the story and the differentiators, with the credentials strip — the words on the left, the photograph on the right */}
      <section className="section split split--story" aria-labelledby="story-h">
        <div className="wrap grid">
          <div className="split__text">
            <div className="section-head">
              <h2 id="story-h">{c.storyHeading}</h2>
            </div>
            <p>{c.story}</p>
            <p className="t-label">{c.promisesHeading}</p>
            <ul className="checklist">
              {c.promises.map((promise) => (
                <li key={promise}>{promise}</li>
              ))}
            </ul>
            <div className="credentials credentials--about">
              <p className="t-label">{c.credentialsHeading}</p>
              <ul className="credentials__list">
                {c.credentials.map((credential) => (
                  <li className="credential" key={credential.name}>
                    <p className="credential__name">{credential.name}</p>
                    <p className="credential__state">
                      <b>{credential.state}</b>
                    </p>
                  </li>
                ))}
                <li className="credential credential--future">
                  <p className="credential__name">{c.credentialsFutureLabel}</p>
                  <p className="credential__state">{c.credentialsFutureNote}</p>
                </li>
              </ul>
              <p className="credentials__note">{c.credentialsNote}</p>
            </div>
          </div>
          <div className="split__photo">
            <img
              className="split-photo"
              src={PHOTOS.how.src}
              alt={PHOTOS.how.alt}
              style={IMAGE_STYLE}
              loading="lazy"
            />
          </div>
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
            <Link className="btn btn--primary" href="/contact">
              {c.heroActions.quote}
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
