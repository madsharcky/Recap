// Pure WhatsApp-button ride logic (issue #197).
//
// The persistent WhatsApp button (.wa) is fixed bottom-right. When the footer
// enters the viewport it would overlap the footer, so the button rides up and
// its bottom edge sits exactly on the footer's top edge. Scroll back up and
// the button settles back to the CSS base (bottom edge: var(--s-6) + safe-area).
//
// Pure function, no DOM — the client (components/whatsapp-button.tsx) reads the
// live geometry and applies the returned offset.

// footerTop: the footer's top edge relative to the viewport top (px).
// viewportHeight: viewport height (px).
// buttonHeight: the button's own height (px).
//
// Returns:
//   null  — the footer is at/below the viewport bottom: keep the CSS base.
//   number — the bottom offset (px) to set on .wa so the button's bottom edge
//   sits exactly on the footer's top edge. Clamped so the button never rides
//   above the viewport top (a footer taller than the viewport is the one
//   case where overlap is unavoidable; the button is pinned to the top edge
//   rather than driven off-screen).
export function rideBottom({ footerTop, viewportHeight, buttonHeight }) {
  if (footerTop >= viewportHeight) return null;
  const ride = viewportHeight - footerTop;
  const max = viewportHeight - buttonHeight;
  return Math.min(ride, max);
}
