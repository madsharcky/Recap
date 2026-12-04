// Tiny same-origin routing shim for the panel harness (issue #84).
//
// The Worker treats SUPABASE_URL as one base and hits two services through it:
//   /auth/v1/* -> GoTrue  (auth token grant / user / logout)
//   /rest/v1/* -> PostgREST (tenant-scoped table reads/writes)
// In production Cloudflare's Kong gateway does that routing; here a 25-line
// node proxy does it, so the scratch stack needs no kong service.
// Both prefixes are stripped: GoTrue serves at /token, /user, /logout and
// PostgREST serves at /users — mirroring how the production Kong gateway
// rewrites /auth/v1 and /rest/v1.

import http from "node:http";

const REST = { host: "127.0.0.1", port: 54340 };
const AUTH = { host: "127.0.0.1", port: 54344 };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const isAuth = url.pathname.startsWith("/auth/v1/");
  const isRest = url.pathname.startsWith("/rest/v1/");
  if (!isAuth && !isRest) {
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "not_found" }));
    return;
  }
  const target = isAuth ? AUTH : REST;
  const path = isAuth ? url.pathname.slice("/auth/v1".length) : url.pathname.slice("/rest/v1".length);
  const fullUrl = `http://${target.host}:${target.port}${path}${url.search}`;

  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);

  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (k.startsWith("host") || k === "connection" || k === "content-length") continue;
    if (v === undefined) continue;
    headers[k] = Array.isArray(v) ? v.join(", ") : v;
  }
  try {
    const upstream = await fetch(fullUrl, {
      method: req.method,
      headers,
      body: body.length ? body : undefined,
      redirect: "manual",
    });
    const responseBody = Buffer.from(await upstream.arrayBuffer());
    const outHeaders = {};
    upstream.headers.forEach((value, key) => {
      if (key === "transfer-encoding" || key === "connection") return;
      if (key === "content-length") return; // re-set below
      outHeaders[key] = value;
    });
    outHeaders["content-length"] = String(responseBody.length);
    res.writeHead(upstream.status, outHeaders);
    res.end(responseBody);
  } catch (err) {
    res.writeHead(502, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "upstream_unavailable", detail: String(err?.message || err) }));
  }
});

server.listen(54321, "127.0.0.1", () => {
  console.log("harness proxy listening on 127.0.0.1:54321");
});
