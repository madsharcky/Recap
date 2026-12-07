// JSON responses + CORS (issue #65) — one seam for the panel routes.

export const JSON_HEADERS = { "content-type": "application/json" };

// CORS allow-list (issue #65) — credentialed CORS is opt-in, never reflected.
// Production: the Pages origin served by the site. Local dev: the Next.js SPA
// on :3000, which points at the Worker by absolute URL. Requests whose URL host
// is localhost/127.0.0.1 (wrangler dev) get the dev list; anything else gets
// the production list — a localhost origin on a production request never works.
const PRODUCTION_ORIGINS = ["https://judithskenya.pages.dev"];
const DEV_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"];

function allowedOriginsFor(request) {
  const host = new URL(request.url).hostname;
  return host === "localhost" || host === "127.0.0.1" ? DEV_ORIGINS : PRODUCTION_ORIGINS;
}

export function corsHeaders(request) {
  const origin = request.headers.get("origin");
  if (!origin) return {};
  if (!allowedOriginsFor(request).includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    vary: "origin",
  };
}

export function jsonResponse(request, status, body, extraHeaders = {}) {
  const headers = new Headers({ ...JSON_HEADERS, ...corsHeaders(request) });
  for (const [key, value] of Object.entries(extraHeaders)) {
    if (value === undefined || value === null) continue;
    // An array value carries multiple Set-Cookie headers (the current session
    // cookie plus the legacy clear is exactly this shape).
    if (Array.isArray(value)) {
      for (const v of value) if (v != null) headers.append(key, v);
    } else {
      headers.set(key, value);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}
