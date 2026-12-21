// Behaviour tests for the footer's legal row (issue #196 follow-up): the credits
// / legal / admin links sit in their own row ABOVE the separator line, and the
// legal row below the separator carries the copyright line and the socials.
// Pure file-content checks, same pattern as the footer-spacing / footer-links tests.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync(new URL("../components/site-footer.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("the credits, legal and admin links render in their own row above the separator", () => {
  const linksRowMatch = component.match(/<div className="footer__links">([\s\S]*?)<\/div>/);
  assert.ok(linksRowMatch, "the footer must carry a .footer__links row above the legal row");
  const linksRow = linksRowMatch[1];
  assert.match(linksRow, /href="\/credits"/, "the credits link must point at /credits");
  assert.match(linksRow, /href="\/legal"/, "the legal link must point at /legal");
  assert.match(linksRow, /href="\/admin\/"/, "the admin link must point at /admin/");
  assert.match(linksRow, /Photographs via Wikimedia Commons/, "the credits link must carry the Wikimedia credit line");
});

test("the links row renders before the separator, the socials and the copyright stay below it", () => {
  const linksRow = component.indexOf('className="footer__links"');
  const legalRow = component.indexOf('className="footer__legal"');
  assert.ok(linksRow !== -1, "the footer must carry the .footer__links row");
  assert.ok(legalRow !== -1, "the footer must carry the .footer__legal row");
  assert.ok(linksRow < legalRow, ".footer__links must render before .footer__legal (the separator line)");

  const legalRowSlice = component.slice(legalRow);
  const linksBelowRow = legalRowSlice.match(/<Link|<a\b/g) ?? [];
  assert.equal(
    linksBelowRow.length,
    2,
    "the legal row must carry only the two social links (no credits/legal/admin links)",
  );
  assert.match(legalRowSlice, /className="socials"/, "the socials must stay in the legal row");
  assert.match(legalRowSlice, /&copy;/, "the copyright line must stay in the legal row");
});

test("the separator line is the border on the legal row, unchanged", () => {
  assert.match(
    css,
    /body > footer\.closing \.footer__legal\s*\{[^}]*border-top:\s*1px solid/s,
    "the legal row must keep its border-top separator line",
  );
});

test("the upper links row is styled as the small muted line, with the same gold hover", () => {
  assert.match(
    css,
    /body > footer\.closing \.footer__links a\s*\{[^}]*color:\s*var\(--p-inv-muted\)/s,
    "the upper links row must carry the small muted treatment",
  );
  assert.match(
    css,
    /body > footer\.closing \.footer__links a:hover\s*\{[^}]*color:\s*var\(--p-inv-accent\)/s,
    "the upper links row must keep turning gold on hover",
  );
});
