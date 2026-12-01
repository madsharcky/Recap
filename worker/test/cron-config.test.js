// Behaviour tests for the wrangler.toml cron trigger (issue #57 / retro item 2).
// The weekly keep-alive cron is declared in wrangler.toml; an invalid cron
// string deploys fine but silently never fires (Cloudflare rejects the whole
// trigger config without rolling back the code deploy). Validate the declared
// expressions here so a bad cron fails in `npm test`, not only on deploy.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TOML_PATH = join(ROOT, "worker", "wrangler.toml");

const WEEKDAY_NAMES = new Set([
  "sun", "mon", "tues", "wednes", "thurs", "fri", "sat",
  "sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday",
]);

function parseCrons(toml) {
  const match = toml.match(/crons\s*=\s*\[([^\]]*)\]/);
  assert.ok(match, "wrangler.toml must declare a crons array");
  return [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

function validateCron(expression) {
  const fields = expression.trim().split(/\s+/);
  assert.equal(fields.length, 5, `cron must have 5 fields: "${expression}"`);
  const [minute, hour, dom, month, dow] = fields;
  for (const [name, value, min, max] of [
    ["minute", minute, 0, 59],
    ["hour", hour, 0, 23],
    ["day-of-month", dom, 1, 31],
    ["month", month, 1, 12],
    // day-of-week: 1-7 (sunday=1) per Quartz/Cloudflare — 0 is invalid
    ["day-of-week", dow, 1, 7],
  ]) {
    if (value === "*") continue;
    if (name === "day-of-week" && WEEKDAY_NAMES.has(value.toLowerCase())) continue;
    if (/^\d+(\/\d+)?$/.test(value)) {
      const n = Number(value.split("/")[0]);
      assert.ok(
        n >= min && n <= max,
        `${name} "${value}" out of range ${min}-${max}`,
      );
      continue;
    }
    // ranges like 2-6
    if (/^\d+-\d+$/.test(value)) {
      for (const part of value.split("-")) {
        const n = Number(part);
        assert.ok(n >= min && n <= max, `${name} "${value}" out of range ${min}-${max}`);
      }
      continue;
    }
    assert.fail(`unsupported ${name} expression: "${value}"`);
  }
}

test("wrangler.toml declares a weekly keep-alive cron", () => {
  const toml = readFileSync(TOML_PATH, "utf8");
  const crons = parseCrons(toml);
  assert.ok(crons.length >= 1, "at least one cron declared");
  for (const cron of crons) {
    validateCron(cron);
  }
  assert.ok(
    crons.some((c) => c.endsWith(" * sun") || c.endsWith(" 1")),
    `keep-alive cron must run weekly (e.g. "0 6 * * sun"), got: ${crons.join(", ")}`,
  );
});
