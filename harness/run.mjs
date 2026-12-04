// Panel harness (issue #84) — hermetic real-Postgres integration run.
//
// Boots a scratch Supabase-shaped stack (postgres:17-alpine + the auth-schema
// shim in harness/auth-shim.sql, gotrue + postgrest in
// harness/docker-compose.yml), applies the production migration chain, seeds a
// fixture tenant + owner row, then runs the repo's actual Worker code against
// it and asserts: login 200 -> tenant id echoed; session check 200 ->
// same tenant; a direct tenant-scoped PostgREST read returns a real row.
//
// Usage: npm run harness
// Teardown always runs (docker compose down -v) unless HARNESS_KEEP=1.

import { spawn } from "node:child_process";
import http from "node:http";
import { connect as netConnect } from "node:net";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const COMPOSE_FILE = path.join(ROOT, "harness", "docker-compose.yml");
const PROJECT = "panel-harness";
const REST_PORT = 54340;
const AUTH_PORT = 54344;
const PROXY_PORT = 54321;
const WORKER_PORT = 8788;

const FIXTURE_TENANT = "b77a4fe1-b429-4a03-b76a-bc2e9f502a5b";
const FIXTURE_EMAIL = "harness@example.com";
// Scratch stack only — never a real client credential.
const FIXTURE_PASSWORD = "harness-password-123!";
const PROXY_BASE = `http://127.0.0.1:${PROXY_PORT}`;

const failures = [];
const timeline = [];
function check(label, cond, detail = "") {
  if (cond) {
    timeline.push(`  ok ${label}`);
  } else {
    timeline.push(`  FAILED ${label}${detail ? ` — ${detail}` : ""}`);
    failures.push(label);
  }
}

function composeArgs(...args) {
  return ["compose", "-p", PROJECT, "--project-directory", path.join(ROOT, "harness"), "-f", COMPOSE_FILE, ...args];
}

async function runCompose(args, { stdin } = {}) {
  const child = spawn("docker", composeArgs(...args), {
    stdio: stdin !== undefined ? ["pipe", "inherit", "inherit"] : "inherit",
  });
  if (stdin !== undefined && child.stdin) {
    child.stdin.write(stdin);
    child.stdin.end();
  }
  return new Promise((resolve) => child.on("exit", (code) => resolve(code ?? 1)));
}

async function waitForPort(port, tries = 120) {
  for (let i = 0; i < tries; i++) {
    const ok = await new Promise((resolve) => {
      const sock = netConnect(port, "127.0.0.1");
      sock.setTimeout(300);
      sock.on("connect", () => { sock.destroy(); resolve(true); });
      sock.on("error", () => resolve(false));
      sock.on("timeout", () => { sock.destroy(); resolve(false); });
    });
    if (ok) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

async function teardown(keep) {
  if (keep) {
    timeline.push("stack kept alive (HARNESS_KEEP=1)");
    return;
  }
  await new Promise((resolve) => {
    const child = spawn("docker", composeArgs("down", "-v", "--remove-orphans"), {
      stdio: ["ignore", "ignore", "ignore"],
    });
    child.on("exit", () => resolve());
    setTimeout(() => { child.kill(); resolve(); }, 30_000);
  });
}

async function main() {
  const keep = process.env.HARNESS_KEEP === "1";
  const state = { proxyChild: null, workerServer: null };
  const startedAt = Date.now();
  const watchdog = setTimeout(() => {
    console.error("harness watchdog: exceeded 300s, bailing out");
    process.exit(2);
  }, 300_000);

  try {
    // 1. Boot the stack
    console.log("==> booting scratch Supabase stack");
    const upCode = await runCompose(["up", "-d", "--wait", "--wait-timeout", "180"]);
    check("docker compose up succeeds", upCode === 0, `exit ${upCode}`);
    if (upCode !== 0) return;

    const restUp = await waitForPort(REST_PORT);
    const authUp = await waitForPort(AUTH_PORT);
    check("postgREST is reachable", restUp);
    check("gotrue is reachable", authUp);
    if (!restUp || !authUp) return;

    // 2. Apply the production migration chain, in filename order
    console.log("==> applying migrations");
    const migrationsDir = path.join(ROOT, "supabase", "migrations");
    const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
    check("migration chain is non-empty", files.length > 0, `found ${files.length}`);
    let migCode = 0;
    for (const f of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, f), "utf8");
      const code = await runCompose(
        ["exec", "-T", "db", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-f", "-"],
        { stdin: sql }
      );
      if (code !== 0) { migCode = code; console.error(`migration ${f} failed`); break; }
    }
    check("migrations apply cleanly", migCode === 0, `exit ${migCode}`);
    if (migCode !== 0) return;

    // 3. Origin shim (auth + rest) — separates gotrue/postgrest into one base
    console.log("==> starting origin shim");
    state.proxyChild = spawn("node", [path.join(ROOT, "harness", "proxy.mjs")], { stdio: ["ignore", "inherit", "inherit"] });
    const proxyUp = await waitForPort(PROXY_PORT);
    check("origin shim is reachable", proxyUp);
    if (!proxyUp) return;

    // 4. Run the Worker under test (direct import; standard fetch API)
    console.log("==> starting Worker");
    const workerModule = await import(path.resolve(ROOT, "worker", "src", "index.js"));
    const worker = workerModule.default;
    const workerEnv = {
      SUPABASE_URL: PROXY_BASE,
      SUPABASE_PUBLISHABLE_KEY: "harness-publishable-key",
      SUPABASE_SECRET_KEY: "harness-secret-key",
    };
    const server = http.createServer(async (nodeReq, nodeRes) => {
      try {
        const chunks = [];
        for await (const c of nodeReq) chunks.push(c);
        const rawBody = Buffer.concat(chunks);
        const url = `http://127.0.0.1:${WORKER_PORT}${nodeReq.url}`;
        const headers = {};
        for (const [k, v] of Object.entries(nodeReq.headers)) {
          if (k === "host" || k === "connection" || k === "content-length") continue;
          if (v === undefined) continue;
          headers[k] = Array.isArray(v) ? v.join(", ") : v;
        }
        const request = new Request(url, { method: nodeReq.method, headers, body: rawBody.length ? rawBody : undefined });
        const response = await worker.fetch(request, workerEnv);
        const headersOut = {};
        for (const [k, v] of response.headers.entries()) {
          if (k === "set-cookie") continue;
          headersOut[k] = v;
        }
        const cookies = response.headers.getSetCookie?.() ?? [];
        if (cookies.length) headersOut["set-cookie"] = cookies;
        nodeRes.writeHead(response.status, headersOut);
        nodeRes.end(Buffer.from(await response.arrayBuffer()));
      } catch (err) {
        nodeRes.writeHead(500, { "content-type": "application/json" });
        nodeRes.end(JSON.stringify({ error: "worker_unhandled", detail: String(err?.message || err) }));
      }
    });
    state.workerServer = server;
    await new Promise((resolve) => server.listen(WORKER_PORT, "127.0.0.1", resolve));

    // 5. Sign up a scratch auth user through the real auth endpoint
    console.log("==> signing up scratch auth user");
    const signupRes = await fetch(`${PROXY_BASE}/auth/v1/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: FIXTURE_EMAIL, password: FIXTURE_PASSWORD }),
    });
    const signupBody = await signupRes.json().catch(() => null);
    const authUserId = signupBody?.id ?? signupBody?.user?.id;
    check("auth signup succeeds", signupRes.ok && Boolean(authUserId), `status ${signupRes.status}${authUserId ? "" : ` — body ${JSON.stringify(signupBody)}`}`);
    if (!signupRes.ok || !authUserId) return;

    // 6. Seed the fixture tenant + owner user row (mirrors the manual
    // provisioning path in docs/agents/supabase.md)
    console.log("==> seeding fixture tenant + users row");
    const seedSql = `
insert into public.tenants (id, name, slug)
values ('${FIXTURE_TENANT}', 'RECAP Tours and Travel (harness)', 'recap-tours-and-travel-harness');
insert into public.users (tenant_id, auth_user_id, role)
values ('${FIXTURE_TENANT}', '${authUserId}', 'owner');
`;
    const seedCode = await runCompose(
      ["exec", "-T", "db", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-f", "-"],
      { stdin: seedSql }
    );
    check("fixture tenant + users row seed", seedCode === 0, `exit ${seedCode}`);
    if (seedCode !== 0) return;

    // 7. The scaffolding path: login -> tenant-scoped table read
    console.log("==> exercising login + session");
    const loginRes = await fetch(`http://127.0.0.1:${WORKER_PORT}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: FIXTURE_EMAIL, password: FIXTURE_PASSWORD }),
    });
    const loginBody = await loginRes.json().catch(() => null);
    check("login returns 200", loginRes.status === 200, `status ${loginRes.status}`);
    check("login body.ok === true", loginBody?.ok === true, `body ${JSON.stringify(loginBody)}`);
    check("login body.tenant_id echoes seeded tenant", loginBody?.tenant_id === FIXTURE_TENANT, `got ${loginBody?.tenant_id}`);

    const setCookies = loginRes.headers.getSetCookie ? loginRes.headers.getSetCookie() : [];
    const sessionCookie = setCookies.find((c) => c.startsWith("recap_session=") || c.startsWith("__Host-recap_session="));
    const sessionCookiePair = sessionCookie ? sessionCookie.split(";")[0] : null;
    check("login sets a session cookie", Boolean(sessionCookiePair), `got ${JSON.stringify(setCookies)}`);

    if (sessionCookiePair) {
      const sessionRes = await fetch(`http://127.0.0.1:${WORKER_PORT}/api/auth/session`, {
        headers: { cookie: sessionCookiePair },
      });
      const sessionBody = await sessionRes.json().catch(() => null);
      check("session returns 200", sessionRes.status === 200, `status ${sessionRes.status}`);
      check("session authenticated === true", sessionBody?.authenticated === true, `body ${JSON.stringify(sessionBody)}`);
      check("session tenant_id echoes seeded tenant", sessionBody?.tenant_id === FIXTURE_TENANT, `got ${sessionBody?.tenant_id}`);

      // Direct tenant-scoped table read with the user's access token (same
      // call the Worker's login flow makes under RLS) — must return the row.
      const accessToken = (() => {
        try {
          const match = sessionCookiePair.slice(sessionCookiePair.indexOf("=") + 1);
          const padded = match.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (match.length % 4)) % 4);
          return JSON.parse(Buffer.from(padded, "base64").toString("utf8")).access_token;
        } catch { return null; }
      })();
      check("session cookie carries an access token", Boolean(accessToken));

      if (accessToken) {
        const restRes = await fetch(`${PROXY_BASE}/rest/v1/users?select=tenant_id,role,disabled_at&auth_user_id=eq.${encodeURIComponent(authUserId)}`, {
          headers: { apikey: "harness-publishable-key", authorization: `Bearer ${accessToken}` },
        });
        const restBody = await restRes.json().catch(() => null);
        const row = Array.isArray(restBody) ? restBody[0] : null;
        check("tenant-scoped PostgREST read returns the seeded row", restRes.ok && Boolean(row), `status ${restRes.status}, body ${JSON.stringify(restBody)}`);
        check("read row tenant_id matches fixture", row?.tenant_id === FIXTURE_TENANT, `got ${row?.tenant_id}`);
        check("read row role is owner", row?.role === "owner", `got ${row?.role}`);

        // Negative control: the same read with no JWT must NOT return the seeded row.
        const anonRes = await fetch(`${PROXY_BASE}/rest/v1/users?select=tenant_id,role,disabled_at&auth_user_id=eq.${encodeURIComponent(authUserId)}`, {
          headers: { apikey: "harness-publishable-key" },
        });
        const anonBody = await anonRes.json().catch(() => null);
        const anonRow = Array.isArray(anonBody) ? anonBody[0] : null;
        check("unauthenticated read does not return the seeded row", !anonRes.ok || !anonRow, `status ${anonRes.status}, body ${JSON.stringify(anonBody)}`);
      }
    }

    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.log(`harness done in ${elapsed}s`);
  } finally {
    clearTimeout(watchdog);
    if (state.proxyChild) state.proxyChild.kill();
    if (state.workerServer) state.workerServer.close();
    await teardown(keep);
  }

  console.log("\n" + timeline.join("\n"));
  if (failures.length) {
    console.error(`\nHARNESS FAILED (${failures.length})`);
    process.exit(1);
  }
  console.log("\nHARNESS PASSED");
}

main().catch((err) => {
  console.error("harness crashed:", err);
  process.exit(2);
});
