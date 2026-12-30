#!/usr/bin/env node
/**
 * Visual smoke — renders the built export in headless Chrome and asserts the
 * computed styles on the footer-band surfaces (and a 390px overflow check).
 *
 * This is the honest counterpart to scripts/smoke.mjs, which checks fetched
 * HTML only: cascade loss (a project rule that looks right in globals.css but
 * loses to the kit stylesheet, e.g. issue #196) is invisible to HTML-level and
 * CSS-text checks. This runs the real cascade in a real browser and reads the
 * browser's own computed values.
 *
 * Run with: npm run build && npm run visual-smoke
 * Needs: out/ + a Chromium binary (CHROME_PATH or PATH). Exit 0 = every
 * surface computed as expected; exit 1 = a surface drifted.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import net from "node:net";
import { spawn } from "node:child_process";
import { checkGate } from "./check-gate.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const gate = checkGate("visual-smoke");

// ---------- helpers ----------
function findChrome() {
  const env = process.env.CHROME_PATH;
  if (env && existsSync(env)) return env;
  const list = [
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/snap/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  return list.find((c) => c && existsSync(c)) || null;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}

async function waitForServer(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const res = await fetch(url);
      if (res.status === 200) return;
    } catch { /* not up yet */ }
    if (Date.now() > deadline) throw new Error(`server did not start on ${url}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

class Cdp {
  static async connect(wsUrl) {
    const c = new Cdp();
    c.n = 1; c.pending = new Map(); c.listeners = new Map();
    c.ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { c.ws.onopen = res; c.ws.onerror = () => rej(new Error("CDP socket failed")); });
    c.ws.onclose = () => { c.closed = true; for (const p of c.pending.values()) { clearTimeout(p.t); p.rej(new Error("CDP socket closed")); } c.pending.clear(); };
    c.ws.onmessage = (ev) => {
      const msg = JSON.parse(typeof ev.data === "string" ? ev.data : Buffer.from(ev.data).toString());
      if (msg.id && c.pending.has(msg.id)) {
        const p = c.pending.get(msg.id); c.pending.delete(msg.id); clearTimeout(p.t);
        if (msg.error) p.rej(new Error(msg.error.message)); else p.res(msg.result);
      } else if (msg.method) {
        const fns = c.listeners.get((msg.sessionId || "") + "|" + msg.method);
        if (fns) for (const fn of [...fns]) fn(msg.params);
      }
    };
    return c;
  }
  send(method, params = {}, sessionId, ms = 30000) {
    if (this.closed) return Promise.reject(new Error("CDP socket closed"));
    const id = this.n++;
    return new Promise((res, rej) => {
      const t = setTimeout(() => { this.pending.delete(id); rej(new Error("CDP timeout: " + method)); }, ms);
      this.pending.set(id, { res, rej, t });
      this.ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
    });
  }
}

async function launchChrome() {
  const exe = findChrome();
  if (!exe) throw new Error("No Chrome/Chromium found — set CHROME_PATH");
  if (typeof WebSocket === "undefined") throw new Error("Node 22+ required (no built-in WebSocket)");
  const dir = mkdtempSync(join(tmpdir(), "visual-smoke-chrome-"));
  const proc = spawn(exe, [
    "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--no-first-run",
    "--no-default-browser-check", "--mute-audio", "--hide-scrollbars", "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding", "--disable-features=Translate,MediaRouter", "--force-color-profile=srgb",
    "--disable-gpu", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--window-size=1440,900",
    "--hide-scrollbars", "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  let stopped = false;
  const stop = () => {
    if (stopped) return; stopped = true;
    try { if (proc.exitCode === null) proc.kill("SIGKILL"); } catch {}
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
  };
  process.once("exit", stop);
  for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(s, () => { stop(); process.exit(130); });
  let ws;
  let err;
  await new Promise((res, rej) => {
    let buf = "";
    const t = setTimeout(() => { err = new Error("Chrome did not start within 60s"); rej(err); }, 60000);
    proc.stderr.on("data", (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(t); ws = m[1]; res(); }
    });
    proc.once("exit", (c) => { clearTimeout(t); rej(new Error("Chrome exited early (" + c + ")")); });
  }).catch((e) => { stop(); throw e; });
  const cdp = await Cdp.connect(ws);
  return { cdp, proc, stop, dir };
}

// ---------- the smoke itself ----------
const failures = [];
const check = (msg, ok, detail = "") => {
  if (ok) gate.ok(msg);
  else failures.push(msg + (detail ? ` — ${detail}` : ""));
};

let server;
let chrome;
try {
  if (!existsSync(join(ROOT, "out"))) {
    gate.fail("out/ not found — run npm run build first");
    gate.finish();
  }
  const port = await freePort();
  server = spawn(process.execPath, [join(ROOT, "scripts/serve-static.mjs"), "-p", String(port)], { stdio: "ignore", cwd: ROOT });
  await waitForServer(`http://127.0.0.1:${port}/`);

  chrome = await launchChrome();
  const { cdp } = chrome;
  const targetId = await cdp.send("Target.createTarget", { url: "about:blank" }).then((r) => r.targetId);
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (m, p, ms) => cdp.send(m, p ?? {}, sessionId, ms);
  await send("Page.enable", undefined, 30000);
  await send("Runtime.enable", undefined, 30000);
  const evaluate = async (expr, ms = 30000) => {
    const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }, ms);
    if (r.exceptionDetails) throw new Error("page: " + String(r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 500));
    return r.result?.value;
  };
  const goto = async (url) => {
    await send("Page.navigate", { url }, 30000);
    const deadline = Date.now() + 30000;
    for (;;) {
      const state = await evaluate(`document.readyState`, 10000).catch(() => "not_ready");
      if (state === "complete") return;
      if (Date.now() > deadline) throw new Error(`page never reached readyState complete on ${url}`);
      await new Promise((r) => setTimeout(r, 150));
    }
  };

  const base = `http://127.0.0.1:${port}`;
  await goto(`${base}/`);

  // Resolve the design tokens exactly as the browser does (sentinel element).
  const tokens = await evaluate(`(() => {
    const host = document.createElement("div");
    host.style.cssText = "position:absolute;visibility:hidden;background-color:var(--p-inv-bg);color:var(--p-inv-ink);border-top:1px solid var(--p-inv-accent);display:inline-block;";
    host.textContent = "x";
    document.body.appendChild(host);
    const ink = getComputedStyle(host).color;
    const bg = getComputedStyle(host).backgroundColor;
    const accent = getComputedStyle(host).borderTopColor;
    const mutedEl = document.createElement("span");
    mutedEl.style.cssText = "visibility:hidden;color:var(--p-inv-muted);";
    host.appendChild(mutedEl);
    const muted = getComputedStyle(mutedEl).color;
    host.remove();
    return { ink, bg, accent, muted };
  })()`);

  const r = await evaluate(`(() => {
    const q = (s) => document.querySelector(s);
    const g = (el) => (el ? getComputedStyle(el) : null);
    const footer = q("footer.closing");
    return {
      footerExists: Boolean(footer),
      footerBg: g(footer)?.backgroundColor,
      colColor: g(q(".footer__col ul a"))?.color,
      colItalic: g(q(".footer__col ul a"))?.fontStyle,
      linksColor: g(q(".footer__links a"))?.color,
      linksItalic: g(q(".footer__links a"))?.fontStyle,
      linksGap: g(q(".footer__links"))?.display,
      legalBorderStyle: g(q(".footer__legal"))?.borderTopStyle,
      legalBorderWidth: g(q(".footer__legal"))?.borderTopWidth,
      socialsColor: g(q(".socials a"))?.color,
    };
  })()`);

  check("footer band renders", r.footerExists);
  check("footer band dark background (computed) == --p-inv-bg",
    r.footerBg === tokens.bg, `footer bg is ${r.footerBg}, expected ${tokens.bg}`);
  check("footer column links base color == --p-inv-ink",
    r.colColor === tokens.ink, `got ${r.colColor}, expected ${tokens.ink}`);
  check("footer column links render italic",
    r.colItalic === "italic", `got font-style ${r.colItalic}`);
  check("footer links row renders italic + muted",
    r.linksItalic === "italic" && r.linksColor === tokens.muted,
    `got style ${r.linksItalic}, color ${r.linksColor} (expected muted ${tokens.muted})`);
  check("footer links row is a flex row above the legal row",
    r.linksGap === "flex", `got display ${r.linksGap}`);
  check("legal row keeps its 1px separator line",
    r.legalBorderStyle === "solid" && r.legalBorderWidth === "1px",
    `got border ${r.legalBorderWidth} ${r.legalBorderStyle}`);
  check("footer socials render in ivory",
    r.socialsColor === tokens.ink, `got ${r.socialsColor}, expected ${tokens.ink}`);

  // ---- mobile: no horizontal overflow at 390px ----
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await goto(`${base}/`);
  const overflow = await evaluate(`Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) <= window.innerWidth + 1`);
  const maxW = await evaluate(`Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)`);
  check("no horizontal overflow at 390px", overflow, `scrollWidth ${maxW} (viewport 390)`);
  await send("Emulation.clearDeviceMetricsOverride");

  // ---- screenshot (artifact for the reviewer) ----
  try {
    const shotDir = join(tmpdir(), "visual-smoke-artifacts");
    mkdirSync(shotDir, { recursive: true });
    const shot = await send("Page.captureScreenshot", { format: "png" }, 30000);
    const shotPath = join(shotDir, "home.png");
    writeFileSync(shotPath, Buffer.from(shot.data, "base64"));
    gate.ok(`screenshot saved: ${shotPath}`);
  } catch (e) {
    // a screenshot is a nicety, not a gate — never fail the check on it
    gate.ok(`screenshot skipped (${e.message || String(e)})`);
  }
} catch (err) {
  gate.fail(err.message || String(err));
} finally {
  try { if (server && server.exitCode === null) server.kill("SIGKILL"); } catch {}
  if (chrome) chrome.stop();
}

if (failures.length) {
  for (const f of failures) gate.fail(f);
}
gate.finish(failures.length === 0 ? "visual-smoke: footer band rendered as expected" : undefined);
