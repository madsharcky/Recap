// Post-deploy verification (issue #57 / retro item 3).
//
// Usage:
//   node scripts/verify-deploy.mjs <deployment-id> [--url <url>]
//
// Polls a Pages deployment until it is terminal (success/failure), checks the
// build log for the _worker.js hand-off, then hits the deployed endpoints
// (/, /admin/login, /api/auth/session, POST /api/auth/login). Prints PASS/FAIL
// per check and exits non-zero on any failure. Runs against the preview URL
// (or --url override) — safe to rerun.

import { execFileSync } from "node:child_process";

const PROJECT = "judithskenya";
const TIMEOUT_MS = 10 * 60 * 1000; // 10 min
const POLL_MS = 5000;

function parseArgs(argv) {
  const args = argv.slice(2);
  const id = args[0];
  if (!id) {
    console.error("Usage: node scripts/verify-deploy.mjs <deployment-id> [--url <url>]");
    process.exit(2);
  }
  let url = null;
  for (let i = 1; i < args.length; i += 1) {
    if (args[i] === "--url") url = args[i + 1];
  }
  return { id, url };
}

function cfJson(args) {
  const out = execFileSync("cf", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const start = out.indexOf("{");
  return JSON.parse(out.slice(start));
}

async function waitForDeployment(id) {
  const started = Date.now();
  for (;;) {
    const deploy = cfJson(["pages", "deployments", "get", id, "--project-name", PROJECT]);
    const stage = deploy?.latest_stage;
    if (!stage) throw new Error(`deployment ${id} has no latest_stage`);
    const status = stage.status;
    if (status === "success" || status === "failure" || status === "error") {
      return { deploy, status };
    }
    if (Date.now() - started > TIMEOUT_MS) {
      throw new Error(`deployment ${id} did not finish within ${TIMEOUT_MS}ms`);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

function buildLogContains(id, needle) {
  const logs = cfJson([
    "pages", "deployments", "history", "logs", "get", id, "--project-name", PROJECT,
  ]);
  return logs.data.some((entry) => entry.line.includes(needle));
}

async function check(name, fn) {
  try {
    const detail = await fn();
    console.log(`PASS: ${name}${detail ? " — " + detail : ""}`);
    return true;
  } catch (err) {
    console.log(`FAIL: ${name} — ${err.message}`);
    return false;
  }
}

function expectJson401(res) {
  if (res.status !== 401) throw new Error(`expected 401, got ${res.status}`);
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error(`expected JSON response, got content-type "${contentType}"`);
  }
}

async function main() {
  const { id, url: urlOverride } = parseArgs(process.argv);

  const { deploy, status } = await waitForDeployment(id);
  if (status !== "success") {
    console.log(`FAIL: deployment ${id} ended with "${status}" — nothing else to verify.`);
    process.exit(1);
  }
  const url = urlOverride || deploy.url;
  console.log(`Deployment ${id}: ok (${url})`);

  let failures = 0;

  if (!buildLogContains(id, "Found _worker.js in output directory")) {
    console.log("FAIL: build log does not contain 'Found _worker.js in output directory' — /api binding is not live.");
    failures += 1;
  } else {
    console.log("PASS: build log contains 'Found _worker.js in output directory'");
  }

  const checks = [
    ["GET / -> 200", async () => {
      const res = await fetch(`${url}/`, { redirect: "manual" });
      if (res.status !== 200) throw new Error(`expected 200, got ${res.status}`);
      return `${res.status}`;
    }],
    ["GET /admin/login -> 200", async () => {
      const res = await fetch(`${url}/admin/login`, { redirect: "manual" });
      if (res.status !== 200) throw new Error(`expected 200, got ${res.status}`);
      return `${res.status}`;
    }],
    ["GET /api/auth/session -> 401 JSON", async () => {
      const res = await fetch(`${url}/api/auth/session`, { redirect: "manual" });
      expectJson401(res);
      return `${res.status}`;
    }],
    ["POST /api/auth/login (bad credentials) -> 401 JSON", async () => {
      const res = await fetch(`${url}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "verify@example.com", password: "not-a-real-password" }),
        redirect: "manual",
      });
      expectJson401(res);
      return `${res.status}`;
    }],
  ];

  for (const [name, fn] of checks) {
    const ok = await check(name, fn);
    if (!ok) failures += 1;
  }

  if (failures > 0) {
    console.log(`\n${failures} check(s) failed — do NOT treat this deploy as verified.`);
    process.exit(1);
  }
  console.log("\nAll checks passed — deploy verified.");
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(2);
});
