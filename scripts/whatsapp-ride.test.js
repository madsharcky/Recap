// Behaviour tests for the pure WhatsApp-button ride logic (scripts/whatsapp-ride.mjs).
// Same pattern as the banner/footer-spacing tests: pure logic, no DOM.

import { test } from "node:test";
import assert from "node:assert/strict";
import { rideBottom } from "./whatsapp-ride.mjs";

test("returns null when the footer is below the viewport — the CSS base is kept", () => {
  const ride = rideBottom({ footerTop: 1200, viewportHeight: 800, buttonHeight: 56 });
  assert.equal(ride, null);
});

test("returns null when the footer is exactly at the viewport bottom edge", () => {
  const ride = rideBottom({ footerTop: 800, viewportHeight: 800, buttonHeight: 56 });
  assert.equal(ride, null);
});

test("rides the button flush with the footer's top edge when the footer is in the viewport", () => {
  // footer's top edge 400px below the viewport top: button's bottom edge must sit at y=400.
  const ride = rideBottom({ footerTop: 400, viewportHeight: 800, buttonHeight: 56 });
  assert.equal(ride, 400);
  assert.equal(800 - ride, 400, "button bottom edge is exactly on the footer's top edge");
});

test("the button's bottom edge never sits above the viewport top (clamped)", () => {
  // footer covers nearly the whole viewport: the button is pinned to the top edge,
  // never driven off-screen above it.
  const ride = rideBottom({ footerTop: 20, viewportHeight: 800, buttonHeight: 56 });
  assert.equal(ride, 800 - 56);
});

test("the button's bottom edge stays flush on the footer's top edge at the phone size", () => {
  // 390x844 phone viewport, footer's top edge 740px down: ride = 844 - 740 = 104px.
  const ride = rideBottom({ footerTop: 740, viewportHeight: 844, buttonHeight: 52 });
  assert.equal(ride, 104);
  assert.equal(844 - ride, 740);
});
