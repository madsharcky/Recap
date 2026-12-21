#!/usr/bin/env node
/**
 * Smoke check — asserts the production build boots and every route serves 200 with
 * the SSR-visible markup the layout promises. Catches the three failures this repo
 * has actually hit:
 *   - a page that 500s (runtime error / failed prerender),
 *   - the m-enter contract going missing (the head inline script that adds m-enter
 *     before first paint — a mismatch with the client is a hydration break, and a
 *     missing script leaves the hero hidden with scripts off, caught here as a
 *     straight SSR assertion),
 *   - a tour page whose dealt moment marker never renders (data-moment on the
 *     closing section), which silently breaks the word-highlight moment,
 *   - the Cloudflare Web Analytics beacon disappearing from the built home page
 *     (the token is hardcoded in app/layout.tsx — the built copy is what Cloudflare serves),
 *   - the statement section falling back to a full-screen dead band before the footer
 *     (a statement rule with height: auto in the built stylesheet — the dead band is what
 *     issue #132 removes) and the footer disappearing (every public route renders one);
 *   - the persistent WhatsApp button disappearing (the .wa element every public
 *     route renders — issue #197 keeps it in the DOM on every page).
 *
 * The route list is explicit on purpose: the site has ten routes and a URL added
 * by mistake should be caught here, not silently skipped.
 *
 * Run with: npm run smoke   (needs `npm run build` first — it serves the build).
 */
import { spawn } from "node:child_process";
import net from "node:net";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const ROUTES = [
  { path: "/", must: ["<html", "beacon.min.js", "data-cf-beacon", 'href="/admin"'] },
  { path: "/about", must: ["<html", "credentials", 'data-moment="word-highlight"'] },
  { path: "/contact", must: ["<html", 'data-enquiry-form=""', 'data-contact-block=""'] },
  { path: "/destinations", must: ["<html", 'data-moment="word-highlight"'] },
  { path: "/travel-information", must: ["<html", 'data-moment="word-highlight"', 'data-faq=""'] },
  { path: "/tours", must: ["<html"] },
  { path: "/credits", must: ["<html"] },
  { path: "/legal", must: ["<html", "Made by Hailight", "info@hailight.ch", "www.hailight.ch", "not responsible", 'data-moment="word-highlight"', 'href="/legal"'] },
  { path: "/admin/login", must: ["<html"], admin: true },
  { path: "/admin/", must: ["<html"], admin: true },
  { path: "/tours/3-day-masai-mara-safari", must: ['data-moment="word-highlight"'] },
  { path: "/tours/half-day-nairobi-national-park-tour", must: ['data-moment="word-highlight"'] },
];

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

// Stale-build guard — every class defined in app/globals.css must survive into the
// built stylesheet chunks. A CSS change that reaches the source but not the bundle
// (the standard .next staleness trap) is caught here instead of downstream by a
// stale gate verdict or a silently unstyled page.
function staleCssFailures() {
  if (!existsSync("app/globals.css")) return ["app/globals.css not found — run from the repo root"];
  const source = readFileSync("app/globals.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, " ");
  const ownClasses = new Set();
  for (const m of source.matchAll(/\.([A-Za-z][A-Za-z0-9_-]*)/g)) ownClasses.add(m[1]);
  const chunksDir = ".next/static/chunks";
  if (!existsSync(chunksDir)) return ["no build found at .next — run npm run build first"];
  const built = readdirSync(chunksDir)
    .filter((f) => f.endsWith(".css"))
    .map((f) => readFileSync(`${chunksDir}/${f}`, "utf8"))
    .join("\n");
  if (!built.trim()) return ["no built CSS found in .next/static/chunks — run npm run build first"];
  const missing = [...ownClasses].filter((cls) => !built.includes(`.${cls}`));
  return missing.length
    ? [`built stylesheet is stale: .${missing.join(", .")} defined in app/globals.css but missing from ${chunksDir} — rebuild (rm -rf .next && npm run build)`]
    : [];
}

function statementDeadBandFailures() {
  const chunksDir = ".next/static/chunks";
  if (!existsSync(chunksDir)) return ["no build found at .next — run npm run build first"];
  const built = readdirSync(chunksDir)
    .filter((f) => f.endsWith(".css"))
    .map((f) => readFileSync(`${chunksDir}/${f}`, "utf8"))
    .join("\n");
  if (!built.trim()) return ["no built CSS found in .next/static/chunks — run npm run build first"];
  if (!/main>section\.section\.statement\{[^}]*height:\s*auto/.test(built.replace(/\s+/g, ""))) {
    return ["statement section still takes a full screen before the footer — the built stylesheet carries no height:auto rule for main > section.section.statement"];
  }
  return [];
}

const cssFailures = [...staleCssFailures(), ...statementDeadBandFailures()];
if (cssFailures.length) {
  console.error("smoke: FAIL");
  for (const f of cssFailures) console.error(`  - ${f}`);
  process.exit(1);
}

const port = await freePort();
const base = `http://127.0.0.1:${port}`;
console.log(`smoke: booting the static export on ${base} …`);

const server = spawn(
  process.execPath,
  ["scripts/serve-static.mjs", "-p", String(port)],
  { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, NODE_ENV: "production" } }
);
let serverLog = "";
server.stdout.on("data", (d) => (serverLog += d));
server.stderr.on("data", (d) => (serverLog += d));
const serverExit = new Promise((r) => server.once("exit", r));

async function ready() {
  for (let i = 0; i < 90; i++) {
    try {
      const res = await fetch(`${base}/`, { redirect: "manual" });
      if (res.status > 0) return true;
    } catch {
      /* still booting */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

const failures = [];
try {
  if (!(await ready())) {
    failures.push(`server never became ready on ${base}`);
  } else {
    for (const route of ROUTES) {
      const url = `${base}${route.path}`;
      try {
        const res = await fetch(url, { redirect: "manual" });
        const body = await res.text();
        if (res.status !== 200) failures.push(`${route.path}: expected 200, got ${res.status}`);
        else if (!body.includes('<html')) failures.push(`${route.path}: no <html> tag`);
        // The entrance contract (issue #183): m-enter is added by the head inline
        // script before first paint, never by the SSR <html> class — with scripts
        // off the hero must show as written. The admin SPA is a separate bundle
        // and doesn't use the design kit.
        else if (!route.admin && !body.includes("classList.add('m-enter')")) failures.push(`${route.path}: m-enter contract missing from the head inline script`);
        else if (!route.admin && /<html[\s>][^>]*class="[^"]*m-enter/.test(body)) failures.push(`${route.path}: SSR <html> carries m-enter — the entrance must start from a script, not the SSR markup`);
        for (const marker of route.must) {
          if (!body.includes(marker)) failures.push(`${route.path}: missing marker ${marker}`);
        }
        // the informational cookie/usage banner renders on the homepage only (issue #134)
        if (route.path === "/") {
          if (!body.includes('data-cookie-banner')) failures.push(`${route.path}: cookie/usage banner missing`);
        } else if (!route.admin && body.includes('data-cookie-banner')) {
          failures.push(`${route.path}: cookie/usage banner must not render outside the homepage`);
        }
        // every public route closes on its own statement section and renders the footer
        if (!route.admin && !body.includes('class="footer closing"')) failures.push(`${route.path}: missing marker class="footer closing"`);
        // every public route renders the persistent WhatsApp button (issue #197)
        if (!route.admin && !body.includes('class="wa"')) failures.push(`${route.path}: missing persistent WhatsApp button (class="wa")`);
        // Admin pages must serve with the security headers from _headers (the
        // same headers the Pages project serves in production).
        if (route.admin) {
          const csp = res.headers.get("content-security-policy") || "";
          if (!csp.includes("default-src 'self'")) failures.push(`${route.path}: missing self-only CSP`);
          if (!csp.includes("frame-ancestors 'none'")) failures.push(`${route.path}: CSP missing frame-ancestors 'none'`);
          if (!csp.includes("script-src 'self'")) failures.push(`${route.path}: CSP missing script-src 'self' (no inline scripts allowed)`);
          if (res.headers.get("x-content-type-options") !== "nosniff") failures.push(`${route.path}: missing X-Content-Type-Options: nosniff`);
          if (!res.headers.get("referrer-policy")) failures.push(`${route.path}: missing Referrer-Policy`);
          if (!res.headers.get("strict-transport-security")) failures.push(`${route.path}: missing HSTS`);
        }
      } catch (err) {
        failures.push(`${route.path}: fetch failed — ${err.message}`);
      }
    }
  }
} finally {
  server.kill("SIGTERM");
  const timeout = setTimeout(() => server.kill("SIGKILL"), 5000);
  await Promise.race([serverExit, timeout]);
  clearTimeout(timeout);
}

if (failures.length) {
  console.error("smoke: FAIL");
  for (const f of failures) console.error(`  - ${f}`);
  console.error("\n--- static server output ---");
  console.error(serverLog.trim() || "(no output)");
  process.exit(1);
}
console.error(`smoke: PASS — ${ROUTES.length} routes, 200 + SSR markup each.`);
process.exit(0);
