// Behaviour tests for the check:overrides footer-band extension (issue #196).
// The pin is the derivation contract the CI check enforces: the guard must read
// the real app/globals.css + public/assets kit, compare classless-tail rules
// (the footer gold-hover tie), and fail — not pass silently — the bug class.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, cpSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const guardSrc = "../scripts/css-overrides.mjs";
const guardPath = new URL("../scripts/css-overrides.mjs", import.meta.url);

function runCheck(env = {}) {
  const res = spawnSync(process.execPath, [guardPath.pathname], {
    encoding: "utf8",
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  return { status: res.status, output: `${res.stdout}\n${res.stderr}` };
}

test("scripts/css-overrides.mjs exists and uses the shared checkGate contract", () => {
  assert.ok(existsSync(guardPath), "scripts/css-overrides.mjs must exist");
  const src = read(guardSrc);
  assert.match(src, /import\s*\{\s*checkGate\s*\}\s*from\s*["']\.\/check-gate\.mjs["']/);
  assert.match(src, /checkGate\(\s*["']check:overrides["']\s*\)/);
});

test("the guard reads the real globals.css and the kit sheets (not a copy)", () => {
  const src = read(guardSrc);
  assert.match(src, /app["'/]+globals\.css/, "the guard must read app/globals.css");
  assert.match(src, /public["'/]+assets/, "the guard must read the public/assets kit");
});

test("the footer-band extension compares classless-tail project rules against the same-tail kit rules", () => {
  const src = read(guardSrc);
  assert.match(src, /isClasslessTail/, "the extension must branch on classless tails");
  assert.match(src, /footer\\\.closing/, "the extension must scope the footer band");
  assert.match(src, /lastCompound\(k\.selector\) === last/, "the extension must compare on the identical tail");
  assert.match(src, /includes\("ul"\)/, "ul-prefixed footer rules must be checked statically");
  assert.match(src, /unevaluable\.push/, "non-ul footer-band rules must be flagged, not silently passed");
});

test("the check is wired into package.json as check:overrides and into npm test", () => {
  const pkg = read("../package.json");
  assert.match(pkg, /"check:overrides"\s*:\s*"node scripts\/css-overrides\.mjs"/);
  const testChain = pkg.match(/"test"\s*:\s*"([^"]+)"/)?.[1] ?? "";
  assert.match(testChain, /check:overrides/);
});

test("the committed tree passes the check", () => {
  const { status } = runCheck();
  assert.equal(status, 0);
});

test("a losing footer link hover rule is surfaced (not silently passed)", () => {
  const scratch = mkdtempSync(join(tmpdir(), "css-overrides-"));
  try {
    cpSync(new URL("../app", import.meta.url), join(scratch, "app"), { recursive: true });
    cpSync(new URL("../components", import.meta.url), join(scratch, "components"), { recursive: true });
    cpSync(new URL("../public/assets", import.meta.url), join(scratch, "public/assets"), { recursive: true });

    // Reintroduce the issue #196 bug: drop `ul` from the hover rule so it ties
    // the kit's .footer ul a:hover — the exact silent loss that hid the gold hover.
    const buggy = readFileSync(join(scratch, "app/globals.css"), "utf8").replace(
      "body > footer.closing .footer__col ul a:hover",
      "body > footer.closing .footer__col a:hover",
    );
    assert.notEqual(buggy, readFileSync(join(scratch, "app/globals.css"), "utf8"),
      "the temp tree must contain the reintroduced losing rule");
    writeFileSync(join(scratch, "app/globals.css"), buggy);

    const { output } = runCheck({ CSS_OVERRIDES_ROOT: scratch });
    assert.match(
      output,
      /footer__col a:hover/,
      "the losing footer hover rule must be surfaced by the checker",
    );
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

