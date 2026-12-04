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
const FIXTURE_TENANT_B = "c77a4fe1-b429-4a03-b76a-bc2e9f502a6c";
const FIXTURE_EMAIL_B = "harness-b@example.com";
const FIXTURE_PASSWORD_B = "harness-password-456!";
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

async function runComposeCapture(args, { stdin } = {}) {
  const child = spawn("docker", composeArgs(...args), { stdio: ["pipe", "pipe", "pipe"] });
  if (stdin !== undefined && child.stdin) {
    child.stdin.write(stdin);
    child.stdin.end();
  }
  const stdoutChunks = [];
  const stderrChunks = [];
  if (child.stdout) child.stdout.on("data", (c) => stdoutChunks.push(c));
  if (child.stderr) child.stderr.on("data", (c) => stderrChunks.push(c));
  const code = await new Promise((resolve) => child.on("exit", (c) => resolve(c ?? 1)));
  return { code, stdout: Buffer.concat(stdoutChunks).toString("utf8"), stderr: Buffer.concat(stderrChunks).toString("utf8") };
}

async function psqlQuery(sql) {
  const res = await runComposeCapture(
    ["exec", "-T", "db", "psql", "-U", "postgres", "-d", "postgres", "-t", "-A", "-c", sql],
  );
  return res;
}

// Decode the base64url session cookie the Worker sets and pull the access token.
function decodeSessionCookie(sessionCookiePair) {
  try {
    const match = sessionCookiePair.slice(sessionCookiePair.indexOf("=") + 1);
    const padded = match.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (match.length % 4)) % 4);
    return JSON.parse(Buffer.from(padded, "base64").toString("utf8")).access_token;
  } catch { return null; }
}

function restGet(path, token) {
  const headers = { apikey: "harness-publishable-key" };
  if (token) headers.authorization = `Bearer ${token}`;
  return fetch(`${PROXY_BASE}${path}`, { headers });
}

function restWrite(path, method, token, body, prefer = "return=representation") {
  const headers = { apikey: "harness-publishable-key", "content-type": "application/json", prefer };
  if (token) headers.authorization = `Bearer ${token}`;
  return fetch(`${PROXY_BASE}${path}`, { method, headers, body: JSON.stringify(body) });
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

    // PostgREST caches the schema at first request — the tables were just
    // created, so nudge it to reload or new-table calls 404/400.
    await runComposeCapture(["exec", "-T", "db", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", "NOTIFY pgrst, 'reload schema'"]);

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

    // Seed the fixture tenant + owner user row (mirrors the manual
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

    // Second fixture tenant + owner (cross-tenant refusal). Signed up and
    // seeded on the same path as the primary fixture.
    console.log("==> signing up + seeding cross-tenant fixture");
    const signupBRes = await fetch(`${PROXY_BASE}/auth/v1/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: FIXTURE_EMAIL_B, password: FIXTURE_PASSWORD_B }),
    });
    const signupBBody = await signupBRes.json().catch(() => null);
    const authUserIdB = signupBBody?.id ?? signupBBody?.user?.id;
    check("cross-tenant signup succeeds", signupBRes.ok && Boolean(authUserIdB), `status ${signupBRes.status}${authUserIdB ? "" : ` — body ${JSON.stringify(signupBBody)}`}`);
    if (!signupBRes.ok || !authUserIdB) return;

    const seedBSql = `
insert into public.tenants (id, name, slug)
values ('${FIXTURE_TENANT_B}', 'Harness Tenant B', 'harness-tenant-b');
insert into public.users (tenant_id, auth_user_id, role)
values ('${FIXTURE_TENANT_B}', '${authUserIdB}', 'owner');
`;
    const seedBCode = await runCompose(
      ["exec", "-T", "db", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-f", "-"],
      { stdin: seedBSql }
    );
    check("cross-tenant fixture seed", seedBCode === 0, `exit ${seedBCode}`);
    if (seedBCode !== 0) return;

    // Regression pins for the two 2026-12-01 production failures:
    // (a) authenticated-role grants on the tenant-scoped tables — the
    // missing-grant failure that produced 42501 "permission denied".
    console.log("==> asserting authenticated-role grants + current_tenant_id SECURITY DEFINER");
    const grantsRes = await psqlQuery(
      `select table_name || ':' || privilege_type from information_schema.role_table_grants
       where grantee = 'authenticated' and table_schema = 'public'
       and table_name in ('tenants','users','content','customers','payments')
       order by table_name, privilege_type`
    );
    const grants = new Map();
    for (const line of grantsRes.stdout.split("\n").map((l) => l.trim()).filter(Boolean)) {
      const [table, priv] = line.split(":");
      if (!grants.has(table)) grants.set(table, new Set());
      grants.get(table).add(priv);
    }
    const selectTables = ["tenants", "users", "content", "customers", "payments"];
    check(
      "authenticated has SELECT on every tenant-scoped table",
      selectTables.every((t) => grants.get(t)?.has("SELECT")),
      JSON.stringify([...grants.entries()].map(([t, p]) => [t, [...p]]))
    );
    check(
      "authenticated has INSERT/UPDATE on customers + payments",
      ["customers", "payments"].every((t) => grants.get(t)?.has("INSERT") && grants.get(t)?.has("UPDATE")),
      JSON.stringify([...grants.entries()].map(([t, p]) => [t, [...p]]))
    );

    // (b) current_tenant_id() is SECURITY DEFINER — the SECURITY DEFINER fix for
    // the infinite-recursion failure (the policy calling current_tenant_id()
    // re-enters the users table policy under SECURITY INVOKER).
    const fnRes = await psqlQuery(
      `select prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = 'current_tenant_id'`
    );
    check(
      "current_tenant_id() is SECURITY DEFINER",
      fnRes.stdout.trim().toLowerCase() === "t",
      `got ${JSON.stringify(fnRes.stdout.trim())}`
    );

    // 7. The scaffolding path: login -> tenant-scoped table read
    console.log("==> exercising login + session");
    let accessToken = null;
    let createdPaymentId = null;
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
      accessToken = decodeSessionCookie(sessionCookiePair);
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

        // Happy path — customer insert -> payment insert -> payment patch,
        // all under the user's JWT (the same writes the Worker issues).
        console.log("==> happy-path writes (customer -> payment -> patch)");
        const custRes = await restWrite("/rest/v1/customers", "POST", accessToken, {
          tenant_id: FIXTURE_TENANT,
          name: "Harness Customer",
          email: "customer@example.com",
          note: "harness",
        });
        const custBody = await custRes.json().catch(() => null);
        const custRow = Array.isArray(custBody) ? custBody[0] : null;
        check("customer insert returns 201", custRes.status === 201, `status ${custRes.status}, body ${JSON.stringify(custBody)}`);
        check("customer insert row tenant matches fixture", custRow?.tenant_id === FIXTURE_TENANT, `got ${custRow?.tenant_id}`);

        if (custRow?.id) {
          const payRes = await restWrite("/rest/v1/payments", "POST", accessToken, {
            tenant_id: FIXTURE_TENANT,
            customer_id: custRow.id,
            amount: 1500,
            currency: "KES",
            status: "pending",
          });
          const payBody = await payRes.json().catch(() => null);
          const payRow = Array.isArray(payBody) ? payBody[0] : null;
          check("payment insert returns 201", payRes.status === 201, `status ${payRes.status}, body ${JSON.stringify(payBody)}`);
          check("payment insert row customer matches seeded customer", payRow?.customer_id === custRow.id, `got ${payRow?.customer_id}`);
          if (payRow?.id) createdPaymentId = payRow.id;

          if (payRow?.id) {
            const paidAt = new Date().toISOString();
            const patchRes = await restWrite(`/rest/v1/payments?id=eq.${encodeURIComponent(payRow.id)}`, "PATCH", accessToken, {
              status: "paid",
              paid_at: paidAt,
            });
            const patchBody = await patchRes.json().catch(() => null);
            const patchedRow = Array.isArray(patchBody) ? patchBody[0] : null;
            check(
              "payment patch returns 200 and status paid",
              patchRes.ok && patchedRow?.status === "paid",
              `status ${patchRes.status}, body ${JSON.stringify(patchBody)}`
            );
          }
        }

        // Payment list — the same PostgREST call the Worker's listPaymentLinks
        // makes before merging Stripe data (tenant filter + embedded customer).
        console.log("==> exercising tenant-scoped payment list");
        const listRes = await restGet(
          `/rest/v1/payments?tenant_id=eq.${FIXTURE_TENANT}&select=*,customers(name,email,phone,note)&order=created_at.desc`,
          accessToken
        );
        const listBody = await listRes.json().catch(() => null);
        const listed = Array.isArray(listBody) ? listBody.find((r) => r?.id === createdPaymentId) : null;
        check("payment list returns the seeded payment", listRes.ok && Boolean(listed), `status ${listRes.status}, body ${JSON.stringify(listBody)}`);
        check("listed payment row embeds the customer", listed?.customers?.name === "Harness Customer", `got ${JSON.stringify(listed?.customers)}`);
      }
    }

    // ── Cross-tenant refusal ─────────────────────────────────────────
    console.log("==> exercising cross-tenant refusal");
    const loginBRes = await fetch(`http://127.0.0.1:${WORKER_PORT}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: FIXTURE_EMAIL_B, password: FIXTURE_PASSWORD_B }),
    });
    const loginBBody = await loginBRes.json().catch(() => null);
    check("tenant B login returns 200", loginBRes.status === 200, `status ${loginBRes.status}, body ${JSON.stringify(loginBBody)}`);
    check("tenant B login tenant matches seeded tenant B", loginBBody?.tenant_id === FIXTURE_TENANT_B, `got ${loginBBody?.tenant_id}`);

    const setCookiesB = loginBRes.headers.getSetCookie ? loginBRes.headers.getSetCookie() : [];
    const sessionCookieB = setCookiesB.find((c) => c.startsWith("recap_session=") || c.startsWith("__Host-recap_session="));
    const sessionCookiePairB = sessionCookieB ? sessionCookieB.split(";")[0] : null;
    const accessTokenB = sessionCookiePairB ? decodeSessionCookie(sessionCookiePairB) : null;
    check("tenant B session cookie carries an access token", Boolean(accessTokenB));

    if (accessTokenB && accessToken) {
      // B reads A's rows → must be empty.
      const bReadCustomers = await restGet(`/rest/v1/customers?tenant_id=eq.${FIXTURE_TENANT}&select=id,name`, accessTokenB);
      const bReadCustomersBody = await bReadCustomers.json().catch(() => null);
      check(
        "tenant B cannot read tenant A customers",
        bReadCustomers.ok && (!Array.isArray(bReadCustomersBody) || bReadCustomersBody.length === 0),
        `status ${bReadCustomers.status}, body ${JSON.stringify(bReadCustomersBody)}`
      );

      const bReadUsers = await restGet(`/rest/v1/users?tenant_id=eq.${FIXTURE_TENANT}&select=id,role`, accessTokenB);
      const bReadUsersBody = await bReadUsers.json().catch(() => null);
      check(
        "tenant B cannot read tenant A users",
        bReadUsers.ok && (!Array.isArray(bReadUsersBody) || bReadUsersBody.length === 0),
        `status ${bReadUsers.status}, body ${JSON.stringify(bReadUsersBody)}`
      );

      // B inserts into A → refused (with-check violation).
      const bInsertRes = await restWrite("/rest/v1/customers", "POST", accessTokenB, {
        tenant_id: FIXTURE_TENANT,
        name: "Cross-tenant insert",
      });
      const bInsertBody = await bInsertRes.json().catch(() => null);
      check("tenant B cannot insert into tenant A customers", !bInsertRes.ok, `status ${bInsertRes.status}, body ${JSON.stringify(bInsertBody)}`);

      // B patches A's payment → refused (row invisible to B; A's row unchanged).
      if (createdPaymentId) {
        const bPatchRes = await restWrite(`/rest/v1/payments?id=eq.${encodeURIComponent(createdPaymentId)}`, "PATCH", accessTokenB, {
          status: "failed",
        });
        const bPatchBody = await bPatchRes.json().catch(() => null);
        const bPatchedRow = Array.isArray(bPatchBody) ? bPatchBody[0] : null;
        check(
          "tenant B cannot patch tenant A payments",
          !bPatchRes.ok || !bPatchedRow,
          `status ${bPatchRes.status}, body ${JSON.stringify(bPatchBody)}`
        );

        const aReadBack = await restGet(`/rest/v1/payments?id=eq.${encodeURIComponent(createdPaymentId)}&select=status`, accessToken);
        const aReadBackBody = await aReadBack.json().catch(() => null);
        const aRow = Array.isArray(aReadBackBody) ? aReadBackBody[0] : null;
        check("tenant A payment unchanged after cross-tenant attempt", aRow?.status === "paid", `got ${JSON.stringify(aReadBackBody)}`);
      }

      // A reads B's rows → must be empty.
      const aReadB = await restGet(`/rest/v1/customers?tenant_id=eq.${FIXTURE_TENANT_B}&select=id,name`, accessToken);
      const aReadBBody = await aReadB.json().catch(() => null);
      check(
        "tenant A cannot read tenant B customers",
        aReadB.ok && (!Array.isArray(aReadBBody) || aReadBBody.length === 0),
        `status ${aReadB.status}, body ${JSON.stringify(aReadBBody)}`
      );

      const aReadBUsers = await restGet(`/rest/v1/users?tenant_id=eq.${FIXTURE_TENANT_B}&select=id,role`, accessToken);
      const aReadBUsersBody = await aReadBUsers.json().catch(() => null);
      check(
        "tenant A cannot read tenant B users",
        aReadBUsers.ok && (!Array.isArray(aReadBUsersBody) || aReadBUsersBody.length === 0),
        `status ${aReadBUsers.status}, body ${JSON.stringify(aReadBUsersBody)}`
      );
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
