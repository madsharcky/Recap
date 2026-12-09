// Behaviour tests for the admin SPA's pure helpers (public/admin/helpers.js).
// Same pattern as the Worker tests: behaviour, not implementation — request in,
// HTML/string out. No DOM involved; helpers must stay DOM-free so node can run them.

import { test } from "node:test";
import assert from "node:assert/strict";
import helpers from "../public/admin/helpers.js";

const { escapeHtml, formatAmount, formatDate, buildLinkItem, buildSourcesList, buildCountriesList, buildPagesList, isLoginPath, windowLabel } = helpers;

test("escapeHtml escapes markup characters, keeping plain text intact", () => {
  assert.equal(escapeHtml("<script>alert(1)</script>"), "&lt;script&gt;alert(1)&lt;/script&gt;");
  assert.equal(escapeHtml('a & "b" \'c\''), "a &amp; &quot;b&quot; &#39;c&#39;");
  assert.equal(escapeHtml("jane@example.com"), "jane@example.com");
});

test("escapeHtml handles null/undefined without throwing", () => {
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
});

test("formatAmount shows a dash for missing or non-numeric amounts", () => {
  assert.equal(formatAmount(null), "—");
  assert.equal(formatAmount(undefined), "—");
  assert.equal(formatAmount(""), "—");
  assert.equal(formatAmount("not-a-number"), "—");
});

test("formatAmount formats a numeric amount with the KES prefix", () => {
  assert.match(formatAmount(500), /^KES /);
  assert.match(formatAmount(500), /500/);
});

test("formatDate shows a dash for missing or unparseable dates", () => {
  assert.equal(formatDate(""), "—");
  assert.equal(formatDate("not-a-date"), "—");
  assert.equal(formatDate(null), "—");
});

test("formatDate renders a parseable date", () => {
  const out = formatDate("2026-11-30T10:00:00Z");
  assert.notEqual(out, "—");
});

test("buildLinkItem renders a customer, amount, badge and pending state", () => {
  const html = buildLinkItem({
    status: "pending",
    amount: 500,
    customer: { name: "Jane", email: "jane@example.com", phone: null, note: null },
  });
  assert.match(html, /<strong>Jane<\/strong>/);
  assert.match(html, /jane@example\.com/);
  assert.match(html, /KES /);
  assert.match(html, /status-pending/);
  assert.match(html, /pending/);
  assert.doesNotMatch(html, /<a class="link-link"/);
});

test("buildLinkItem escapes customer-controlled strings (XSS)", () => {
  const html = buildLinkItem({
    status: "pending",
    amount: 500,
    customer: {
      name: '<img src=x onerror=alert(1)>',
      email: '"><script>alert(1)</script>',
      note: '<b>note</b>',
    },
  });
  assert.doesNotMatch(html, /<img /);
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /<b>/);
  assert.match(html, /&lt;img /);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;b&gt;/);
});

test("buildLinkItem shows paid state with a paid date and an open-link anchor", () => {
  const html = buildLinkItem({
    status: "paid",
    amount: 1200,
    url: "https://buy.stripe.com/c/test",
    paid_at: "2026-11-30T12:00:00Z",
    customer: { name: "Jane", email: null, phone: "+254700000000", note: null },
  });
  assert.match(html, /status-paid/);
  assert.match(html, /https:\/\/buy\.stripe\.com\/c\/test/);
  assert.match(html, /<a class="link-link"/);
  assert.match(html, /\+254700000000/);
});

test("buildLinkItem does not emit an anchor for a non-https url", () => {
  const html = buildLinkItem({ status: "pending", amount: 10, url: 'javascript:alert("x")', customer: { name: "Jane", email: null, phone: null, note: null } });
  assert.doesNotMatch(html, /<a class="link-link"/);
  assert.doesNotMatch(html, /href=/);
});

test("buildLinkItem with no customer still renders a pending item", () => {
  const html = buildLinkItem({ status: "pending", amount: 10, customer: null });
  assert.match(html, /\(unknown\)/);
  assert.match(html, /status-pending/);
});

test("buildLinkItem normalizes an unknown status to the pending badge, not a raw CSS class", () => {
  const html = buildLinkItem({ status: "bogus</span><script>", amount: 10, customer: null });
  assert.match(html, /status-pending/);
  assert.doesNotMatch(html, /bogus<\/span>/);
});

test("buildSourcesList renders sources with their visit counts", () => {
  const html = buildSourcesList([
    { name: "google.com", visits: 9 },
    { name: "facebook.com", visits: 4 },
  ]);
  assert.match(html, /google\.com/);
  assert.match(html, /9/);
  assert.match(html, /facebook\.com/);
  assert.match(html, /4/);
  assert.match(html, /analytics-source/);
});

test("buildSourcesList escapes source names (XSS)", () => {
  const html = buildSourcesList([{ name: '<script>alert(1)</script>', visits: 1 }]);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
});

test("buildSourcesList with no sources returns an empty string", () => {
  assert.equal(buildSourcesList([]), "");
  assert.equal(buildSourcesList(null), "");
});

test("buildCountriesList renders a ranked country list with visit counts", () => {
  const html = buildCountriesList([
    { name: "Kenya", visits: 12 },
    { name: "Germany", visits: 3 },
  ]);
  assert.match(html, /Kenya/);
  assert.match(html, /12/);
  assert.match(html, /Germany/);
  assert.match(html, /3/);
  assert.match(html, /analytics-country/);
});

test("buildPagesList renders a ranked page-path list with visit counts", () => {
  const html = buildPagesList([
    { name: "/tours", visits: 15 },
    { name: "/about", visits: 4 },
  ]);
  assert.match(html, /\/tours/);
  assert.match(html, /15/);
  assert.match(html, /\/about/);
  assert.match(html, /4/);
  assert.match(html, /analytics-page/);
});

test("buildPagesList escapes markup in page paths (XSS)", () => {
  const html = buildPagesList([{ name: '<script>alert(1)</script>', visits: 1 }]);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
});

test("buildPagesList with no pages returns an empty string", () => {
  assert.equal(buildPagesList([]), "");
  assert.equal(buildPagesList(null), "");
});

test("buildPagesList tolerates malformed rows", () => {
  const html = buildPagesList([{ name: "", visits: "nope" }]);
  assert.match(html, />0</);
});

test("buildCountriesList escapes markup in country names (XSS)", () => {
  const html = buildCountriesList([{ name: '<script>alert(1)</script>', visits: 1 }]);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
});

test("buildCountriesList with no countries returns an empty string", () => {
  assert.equal(buildCountriesList([]), "");
  assert.equal(buildCountriesList(null), "");
});

test("buildCountriesList tolerates malformed rows", () => {
  const html = buildCountriesList([{ name: "", visits: "nope" }]);
  assert.match(html, />0</);
});

test("buildSourcesList renders a direct source with a zero count for malformed rows", () => {
  const html = buildSourcesList([{ name: "", visits: "nope" }]);
  assert.match(html, /\(direct\)/);
  assert.match(html, />0</);
});

test("isLoginPath matches the clean URL Pages serves, raw .html, and trailing slash", () => {
  assert.equal(isLoginPath("/admin/login"), true);
  assert.equal(isLoginPath("/admin/login.html"), true);
  assert.equal(isLoginPath("/admin/login/"), true);
  assert.equal(isLoginPath("/admin/login.html/"), true);
});

test("isLoginPath rejects non-login admin paths and empty input", () => {
  assert.equal(isLoginPath("/admin/"), false);
  assert.equal(isLoginPath("/admin/index.html"), false);
  assert.equal(isLoginPath("/admin/logout"), false);
  assert.equal(isLoginPath("/"), false);
  assert.equal(isLoginPath(""), false);
  assert.equal(isLoginPath(null), false);
});

test("windowLabel renders an hours label for 24h, days otherwise", () => {
  assert.equal(windowLabel(1), "Last 24 hours");
  assert.equal(windowLabel(7), "Last 7 days");
  assert.equal(windowLabel(30), "Last 30 days");
});

test("buildChartSvg renders an inline SVG with two polylines for visits and page views", () => {
  const svg = helpers.buildChartSvg([
    { t: "2026-12-01T00:00:00Z", visits: 3, pageViews: 7 },
    { t: "2026-12-02T00:00:00Z", visits: 9, pageViews: 4 },
    { t: "2026-12-03T00:00:00Z", visits: 5, pageViews: 11 },
  ]);
  assert.match(svg, /^<svg/);
  assert.match(svg, /<polyline/);
  assert.match(svg, /visits/);
  assert.match(svg, /pageviews/);
  assert.match(svg, /<title>/);
});

test("buildChartSvg escapes markup in bin timestamps", () => {
  const svg = helpers.buildChartSvg([
    { t: '</title><script>alert(1)</script>', visits: 1, pageViews: 2 },
  ]);
  assert.doesNotMatch(svg, /<script>/);
  assert.match(svg, /&lt;/);
});

test("buildChartSvg renders a placeholder for an empty or invalid series", () => {
  for (const bad of [null, undefined, [], "nope"]) {
    const svg = helpers.buildChartSvg(bad);
    assert.match(svg, /<svg/);
    assert.match(svg, /No data/);
    assert.doesNotMatch(svg, /<polyline/);
  }
});

// Minimal XML well-formedness assertion for the generated SVG — dependency-free:
// every start tag must close with the same tag name in order. This is the check
// that would have caught the bare <title> nested directly inside <svg>.
function assertWellFormedSvg(svg) {
  const tokenRe = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  const stack = [];
  let m;
  while ((m = tokenRe.exec(svg)) !== null) {
    const [, slash, name, , selfClosing] = m;
    if (slash === "/") {
      const top = stack.pop();
      assert.ok(top, `unexpected closing tag </${name}> — unbalanced markup`);
      assert.equal(top, name, `mismatched closing tag </${name}> — expected </${top}>`);
    } else if (selfClosing === "/") {
      // self-closing — nothing to push
    } else {
      stack.push(name);
    }
  }
  assert.deepEqual(stack, [], `unclosed tags: ${stack.join(", ")}`);
}

test("buildChartSvg emits well-formed SVG (balanced tags, valid nesting)", () => {
  const svg = helpers.buildChartSvg([
    { t: "2026-12-01T00:00:00Z", visits: 3, pageViews: 7 },
    { t: "2026-12-02T00:00:00Z", visits: 9, pageViews: 4 },
    { t: "2026-12-03T00:00:00Z", visits: 5, pageViews: 11 },
  ]);
  assertWellFormedSvg(svg);
  const empty = helpers.buildChartSvg([]);
  assertWellFormedSvg(empty);
});

test("assertWellFormedSvg rejects unbalanced markup", () => {
  // unclosed tag
  assert.throws(() => assertWellFormedSvg('<svg><polyline points="0,0 1,1"></svg>'), /mismatched|unclosed/);
  // mismatched pair
  assert.throws(() => assertWellFormedSvg('<svg><g></svg></g>'), /mismatched|unbalanced/);
  // a bare <title> inside <svg> IS valid SVG — the parser must not reject it
  assertWellFormedSvg('<svg><title>headline</title><polyline points="0,0 1,1"/></svg>');
  // properly-scoped <title> never fails
  assertWellFormedSvg('<svg><g><title>ok</title><circle cx="1" cy="1" r="2"/></g></svg>');
});

test("buildSourcesList shows a friendly label for known hosts, keeping the raw host as a hint", () => {
  const html = buildSourcesList([
    { name: "instagram.com", visits: 9 },
    { name: "wa.me", visits: 4 },
    { name: "whatsapp.com", visits: 2 },
    { name: "google.co.ke", visits: 7 },
  ]);
  assert.match(html, /Instagram/);
  assert.match(html, /WhatsApp/);
  assert.match(html, /Google/);
  assert.match(html, /instagram\.com/);
  assert.match(html, /wa\.me/);
  assert.match(html, /whatsapp\.com/);
  assert.match(html, /google\.co\.ke/);
});

test("buildSourcesList maps google.* subdomains to Google", () => {
  const html = buildSourcesList([{ name: "google.com", visits: 1 }, { name: "news.google.com", visits: 2 }]);
  assert.match(html, /Google/);
  assert.match(html, /google\.com/);
  assert.match(html, /news\.google\.com/);
});

test("buildSourcesList falls back to the raw host for unknown sources", () => {
  const html = buildSourcesList([{ name: "example.com", visits: 3 }]);
  assert.match(html, /example\.com/);
});

test("buildSourcesList keeps (direct) as-is", () => {
  const html = buildSourcesList([{ name: "(direct)", visits: 5 }]);
  assert.match(html, /\(direct\)/);
});

test("buildStatusLine renders the unavailable state when there is no body", () => {
  const s = helpers.buildStatusLine(null);
  assert.equal(s.className, "stripe-status");
  assert.match(s.html, /unavailable/);
});

test("buildStatusLine renders the paystack provider line", () => {
  const s = helpers.buildStatusLine({ provider: "paystack", connected: true, stripe_account: null, application_fee_percent: null });
  assert.equal(s.className, "stripe-status connected");
  assert.match(s.html, /Paystack/);
  assert.match(s.html, /KES/);
});

test("buildStatusLine renders the connected stripe line with fee", () => {
  const s = helpers.buildStatusLine({ provider: "stripe", connected: true, stripe_account: "acct_test_456", application_fee_percent: 2.5 });
  assert.equal(s.className, "stripe-status connected");
  assert.match(s.html, /<code>acct_test_456<\/code>/);
  assert.match(s.html, /platform fee 2\.5%/);
});

test("buildStatusLine escapes the stripe account id (XSS)", () => {
  const s = helpers.buildStatusLine({ provider: "stripe", connected: true, stripe_account: "<script>alert(1)</script>", application_fee_percent: null });
  assert.doesNotMatch(s.html, /<script>/);
  assert.match(s.html, /&lt;script&gt;/);
  assert.match(s.html, /no platform fee configured/);
});

test("buildStatusLine renders the fallback (not connected) stripe line", () => {
  const s = helpers.buildStatusLine({ provider: "stripe", connected: false, stripe_account: null, application_fee_percent: null });
  assert.equal(s.className, "stripe-status");
  assert.match(s.html, /not connected/);
});

test("buildPaymentLinkError maps known error codes", () => {
  assert.match(helpers.buildPaymentLinkError("stripe_failed"), /Stripe could not create the link/);
  assert.match(helpers.buildPaymentLinkError("paystack_failed"), /Paystack could not create the charge/);
  assert.match(helpers.buildPaymentLinkError("paystack_key_missing"), /key is missing or invalid/);
  assert.match(helpers.buildPaymentLinkError("paystack_email_required"), /requires an email address/);
});

test("buildPaymentLinkError falls back to a generic message for unknown codes", () => {
  assert.equal(helpers.buildPaymentLinkError(null), "Could not create the link.");
  assert.equal(helpers.buildPaymentLinkError("some_unknown_error"), "Could not create the link.");
});

test("buildSettingsStatusLine renders the configured state", () => {
  const s = helpers.buildSettingsStatusLine({ paystack_key_configured: true });
  assert.equal(s.className, "stripe-status connected");
  assert.match(s.html, /configured/);
});

test("buildSettingsStatusLine renders the not-configured state", () => {
  const s = helpers.buildSettingsStatusLine({ paystack_key_configured: false });
  assert.equal(s.className, "stripe-status");
  assert.match(s.html, /not set/);
});

test("buildSettingsStatusLine renders the unavailable state for a missing body", () => {
  const s = helpers.buildSettingsStatusLine(null);
  assert.equal(s.className, "stripe-status");
  assert.match(s.html, /unavailable/);
});

test("buildSettingsStatusLine never echoes a key", () => {
  const s = helpers.buildSettingsStatusLine({ paystack_key_configured: true, paystack_secret_key: "sk_live_abc" });
  assert.ok(!JSON.stringify(s).includes("sk_live_abc"));
});

test("buildSettingsStatusLine renders the not-applicable line for a stripe tenant", () => {
  const s = helpers.buildSettingsStatusLine({ provider: "stripe", paystack_key_configured: false });
  assert.equal(s.className, "stripe-status");
  assert.match(s.html, /Not applicable/);
});
