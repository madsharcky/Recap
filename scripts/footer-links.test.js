// Behaviour tests for the italic footer links (issue #196).
// Pure file-content checks, same pattern as the footer-spacing tests: the CSS
// carries the italic treatment on the column links and the legal row, the gold
// hover is kept, and the brand logo/tagline row stays untouched.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const component = readFileSync(new URL("../components/site-footer.tsx", import.meta.url), "utf8");

test("footer column links render in italic", () => {
  assert.match(
    css,
    /body > footer\.closing \.footer__col a[^{]*\{[^}]*font-style:\s*italic/s,
    "footer column links must carry font-style: italic",
  );
});

test("legal-row links render in italic", () => {
  assert.match(
    css,
    /body > footer\.closing \.footer__legal a[^{]*\{[^}]*font-style:\s*italic/s,
    "the legal row's links (credits, legal, admin, socials) must carry font-style: italic",
  );
});

test("the brand logo/tagline row is not italicised and keeps its treatment", () => {
  assert.doesNotMatch(
    css,
    /\.nav__logo[^{]*\{[^}]*font-style/s,
    "the brand logo must not carry font-style",
  );
  assert.doesNotMatch(
    css,
    /\.footer__lede[^{]*\{[^}]*font-style/s,
    "the brand tagline must not carry font-style",
  );
  assert.match(component, /className="nav__logo"/, "the brand logo must still render");
  assert.match(component, /className="footer__lede"/, "the brand tagline must still render");
});

test("the gold hover treatment on the footer links is kept", () => {
  assert.match(
    css,
    /body > footer\.closing \.footer__col a:hover\s*\{[^}]*color:\s*var\(--p-inv-accent\)/s,
    "column links must keep turning gold on hover",
  );
  assert.match(
    css,
    /body > footer\.closing \.footer__legal a:hover\s*\{[^}]*color:\s*var\(--p-inv-accent\)/s,
    "legal-row links must keep turning gold on hover",
  );
  assert.match(
    css,
    /body > footer\.closing \.socials a:hover\s*\{[^}]*color:\s*var\(--p-inv-accent\)/s,
    "socials must keep turning gold on hover",
  );
});
