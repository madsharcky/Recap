// ── Keep-alive (issue #57) ───────────────────────────────────────────────
// Writes a genuine heartbeat row once a week so the Supabase free-tier
// project never trips the seven-day inactivity pause. Tenant-less by
// design — not customer data, and not RLS-guarded by the secret key
// (there is no user session for a cron heartbeat).

import { supabaseFetch } from "./supabase.js";

export async function keepalivePing(env) {
  const res = await supabaseFetch(env, "/rest/v1/keepalive", {
    method: "POST",
    headers: { "content-type": "application/json", prefer: "return=minimal" },
    body: JSON.stringify({ last_ping_at: new Date().toISOString() }),
  }, { secretKey: true });
  if (!res.ok) throw new Error(`keepalive insert failed: ${res.status}`);
}
