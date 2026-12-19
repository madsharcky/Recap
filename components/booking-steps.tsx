import type { ReactNode } from "react";

/*
  The shared booking-steps treatment — the three client steps (pick a tour, chat on
  WhatsApp, confirm with a deposit), rendered as numbered tiles with honest Lucide icons.
  The copy lives in lib/content.ts (COPY.travelInformation.bookingSteps) as the single
  source of truth; this module owns the icons and the render. Both pages (home and
  travel-information) render through it, so the treatment cannot drift.

  The icon is keyed off the step's own wording, never its index — the honest fallback is a
  check glyph if the wording ever stops matching (the step still renders, with a muted honest mark).
*/

const PICK_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10" />
    <path d="m16.24 7.76l-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z" />
  </svg>
);

const CHAT_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z" />
  </svg>
);

const DEPOSIT_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect width="20" height="14" x="2" y="5" rx="2" />
    <path d="M2 10h20" />
  </svg>
);

const FALLBACK_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

const BOOKING_ICON_MAP: ReadonlyArray<[RegExp, ReactNode]> = [
  [/pick/i, PICK_ICON],
  [/chat|whatsapp/i, CHAT_ICON],
  [/deposit|payment/i, DEPOSIT_ICON],
];

function bookingIcon(label: string): ReactNode {
  const match = BOOKING_ICON_MAP.find(([re]) => re.test(label));
  return match ? match[1] : FALLBACK_ICON;
}

export default function BookingSteps({
  steps,
  ariaLabel,
}: {
  steps: readonly { label: string; sub: string }[];
  ariaLabel?: string;
}) {
  return (
    <ol className="how__steps" aria-label={ariaLabel}>
      {steps.map((step, i) => (
        <li key={step.label} className="how__step">
          <span className="how__text">
            <span className="how__label">{step.label}</span>
            <span className="how__sub">{step.sub}</span>
          </span>
          <span className="how__badge" aria-hidden="true">
            <span className="how__num">{i + 1}</span>
            <span className="how__ic">{bookingIcon(step.label)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
