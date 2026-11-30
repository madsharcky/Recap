#!/usr/bin/env node
/**
 * Static file server for the static export — serves the `out/` directory with the same
 * resolution rules Cloudflare Pages uses (path → path.html → path/index.html → 404).
 * No dependencies; node stdlib only.
 *
 * Run with: node scripts/serve-static.mjs [-p PORT]   (default 3000)
 *
 * Exists because `next start` does not work with `output: "export"` (the export is plain
 * files; the deploy serves them from Cloudflare Pages). It exists so the smoke suite and
 * the design gate can exercise the exact same bytes the Pages project serves.
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, resolve, normalize } from "node:path";

const argv = process.argv.slice(2);
let port = 3000;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "-p" || argv[i] === "--port") port = Number(argv[++i]);
}
const root = resolve("out");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
  ".webmanifest": "application/manifest+json",
};

async function resolveFile(urlPath) {
  const clean = normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, "");
  const candidate = join(root, clean);
  if (!candidate.startsWith(root)) return null;
  const candidates = candidate.endsWith("/")
    ? [join(candidate, "index.html")]
    : [candidate, candidate + ".html", join(candidate, "index.html")];
  for (const c of candidates) {
    try {
      const s = await stat(c);
      if (s.isFile()) return c;
    } catch {
      /* keep looking */
    }
  }
  return null;
}

const server = createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0].split("#")[0];
  resolveFile(urlPath).then(async (file) => {
    if (!file) {
      const notFound = await resolveFile("/404.html");
      if (notFound) {
        res.writeHead(404, { "content-type": "text/html; charset=utf-8" });
        res.end(await readFile(notFound));
      } else {
        res.writeHead(404, { "content-type": "text/plain" });
        res.end("Not found");
      }
      return;
    }
    res.writeHead(200, {
      "content-type": MIME[extname(file).toLowerCase()] || "application/octet-stream",
    });
    res.end(await readFile(file));
  }).catch((err) => {
    res.writeHead(500, { "content-type": "text/plain" });
    res.end(String(err));
  });
});

server.listen(port, "127.0.0.1", () => {
  console.error(`serving static export from ${root} on http://127.0.0.1:${port}`);
});
