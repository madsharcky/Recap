#!/usr/bin/env node
/**
 * Smoke check — asserts the production build boots and every route serves 200 with
 * the SSR-visible markup the layout promises. Catches the three failures this repo
 * has actually hit:
 *   - a page that 500s (runtime error / failed prerender),
 *   - the m-enter class going missing from the SSR <html> (the class the layout
 *     renders and the entrance animation depends on — a mismatch with the client
 *     is a hydration break, caught here as a straight SSR assertion),
 *   - a tour page whose dealt moment marker never renders (data-moment on the
 *     closing section), which silently breaks the word-highlight moment.
 *
 * The route list is explicit on purpose: the site has seven routes and a URL added
 * by mistake should be caught here, not silently skipped.
 *
 * Run with: npm run smoke   (needs `npm run build` first — it serves the build).
 */
import { spawn } from "node:child_process";
import net from "node:net";

const ROUTES = [
  { path: "/", must: ["<html"] },
  { path: "/about", must: ["<html"] },
  { path: "/contact", must: ["<html"] },
  { path: "/tours", must: ["<html"] },
  { path: "/credits", must: ["<html"] },
  { path: "/admin/login", must: ["<html"] },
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

const port = await freePort();
const base = `http://127.0.0.1:${port}`;
console.log(`smoke: booting next start on ${base} …`);

const server = spawn(
  process.execPath,
  ["./node_modules/next/dist/bin/next", "start", "-p", String(port)],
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
        else if (!body.includes('class="m-enter"')) failures.push(`${route.path}: m-enter class missing from <html> (SSR/client divergence)`);
        for (const marker of route.must) {
          if (!body.includes(marker)) failures.push(`${route.path}: missing marker ${marker}`);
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
  console.error("\n--- next start output ---");
  console.error(serverLog.trim() || "(no output)");
  process.exit(1);
}
console.error(`smoke: PASS — ${ROUTES.length} routes, 200 + SSR markup each.`);
process.exit(0);
