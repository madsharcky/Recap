#!/usr/bin/env node
/**
 * Payment-seam check — guards the PaymentProvider seam (issue #147).
 *
 * worker/src/payments.js is the provider-agnostic route layer: every caller
 * crosses the seam via getProvider() and never contains a provider request
 * shape, API hostname, key name or env access of its own. Anything that
 * re-spreads provider policy into the route code is the failure mode the seam
 * exists to prevent.
 *
 * For worker/src/payments.js it asserts:
 *   1. No provider API hosts/paths (api.stripe.com, api.paystack.co,
 *      payment_links, transaction/initialize, transfer_data).
 *   2. No env access (env.STRIPE_*, env.PAYSTACK_*) — the route passes env
 *      through; the provider reads it.
 *   3. No direct fetch() — the route calls the seam, never the provider.
 *   4. No imports of the provider internals (util/crypto/settings/analytics/
 *      cron/auth/index) — and only getProvider/ProviderListError from
 *      payment-provider.js.
 *   5. getProvider() is actually called (the route must use the seam).
 *
 * Provider names are allowed (getProvider("stripe") / getProvider("paystack")):
 * the webhook routes keep the secret-key bypass explicit at the seam.
 *
 * Fail = non-zero exit. Run with: npm run check:payment-seam
 */
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILE = join(ROOT, "worker", "src", "payments.js");

let failures = 0;
function fail(msg) {
  failures += 1;
  console.error(`✗ ${msg}`);
}

const src = readFileSync(FILE, "utf8");

// 1. No provider request shapes or API hosts.
const BANNED_PATTERNS = [
  /api\.stripe\.com/i,
  /api\.paystack\.co/i,
  /payment_links/i,
  /transaction\/initialize/i,
  /transfer_data/i,
  /application_fee_percent/i,
  /STRIPE_SECRET_KEY/i,
  /STRIPE_WEBHOOK_SECRET/i,
  /PAYSTACK_KEY_MASTER_KEY/i,
];
for (const pattern of BANNED_PATTERNS) {
  if (pattern.test(src)) fail(`payments.js contains banned provider pattern ${pattern}`);
}

// 2. No env access.
if (/\benv\./.test(src)) fail("payments.js must not read env properties (pass env through; the provider reads it)");

// 3. No direct fetch.
if (/\bfetch\(/.test(src)) fail("payments.js must not fetch the providers directly (cross the seam)");

// 4. No banned imports; only getProvider/ProviderListError from the seam.
const ALLOWED_SEAM_EXPORTS = new Set(["getProvider", "ProviderListError"]);
const BANNED_MODULES = new Set(["util", "crypto", "settings", "analytics", "cron", "auth", "index"]);
for (const line of src.split("\n")) {
  const m = line.match(/^\s*import\s*\{([^}]*)\}\s*from\s*["']\.\/([^"']+)["']/);
  if (!m) continue;
  const [, namesRaw, moduleName] = m;
  const stem = moduleName.replace(/\.js$/, "");
  if (BANNED_MODULES.has(stem)) {
    fail(`payments.js imports banned module "${stem}" — provider internals live behind the seam`);
  }
  if (stem === "payment-provider") {
    for (const raw of namesRaw.split(",")) {
      const name = raw.trim().split(/\s+as\s+/)[0].trim();
      if (name && !ALLOWED_SEAM_EXPORTS.has(name)) {
        fail(`payments.js imports "${name}" from payment-provider.js — only getProvider/ProviderListError cross the seam`);
      }
    }
  }
}

// 5. The route must actually cross the seam.
if (!/\bgetProvider\(/.test(src)) fail("payments.js never calls getProvider — the routes must cross the seam");

if (failures > 0) {
  console.error(`check:payment-seam FAILED — ${failures} problem(s) in ${FILE}`);
  process.exit(1);
}
console.log("check:payment-seam: PASS — payments.js stays provider-agnostic");
