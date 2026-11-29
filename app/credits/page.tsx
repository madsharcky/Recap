import type { Metadata } from "next";
import { PHOTOS } from "@/lib/content";

/*
  Photograph credits — stand-in frames the pages carry, credited to their
  photographers and licences. The client's own photographs replace them one for
  one before launch (spec, imagery; CODING_STANDARDS).
*/

export const metadata: Metadata = {
  title: "Photograph credits — RECAP Tours and Travel",
  description: "The photographers, licences and source pages of the stand-in photographs on the RECAP Tours and Travel website.",
};

export default function CreditsPage() {
  const photos = Object.values(PHOTOS);
  return (
    <section className="section" aria-labelledby="credits-h">
      <div className="wrap">
        <div className="section-head">
          <h2 id="credits-h">Photograph credits</h2>
          <p>
            Stand-in photographs, replaced by the client&apos;s own before launch.
            Every frame is credited to its photographer and licence.
          </p>
        </div>
        <ul className="credits-list">
          {photos.map((p) => (
            <li key={p.src}>
              <a href={p.page} target="_blank" rel="noreferrer">
                {p.by}
              </a>
              , <a href={p.licenceUrl} target="_blank" rel="noreferrer">{p.licence}</a>
              <span className="muted"> — {p.alt}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
