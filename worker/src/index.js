// Worker — one HTTP seam for all admin routes (issue #51).
// Auth (#53): login/logout/session. Payment Links (#56, Connect #73); Stripe
// webhooks; Analytics (#54); the weekly keep-alive cron (#57). Content save is a future slice.
//
// Layout: util.js (low-level helpers) · http.js (CORS + JSON responses) ·
// supabase.js (panel-JWT + secret-key data access) · panel-context.js
// (session + tenant + failure policy, issue #148) · auth.js (login/logout/
// session response) · payments.js (Payment Links + Connect status +
// webhook routes — provider logic crosses the payment-provider.js seam) ·
// analytics.js · cron.js

import { corsHeaders, jsonResponse } from "./http.js";
import { login, logout, getSession } from "./auth.js";
import { createPaymentLink, listPaymentLinks, getStripeStatus, webhookStripe, webhookPaystack } from "./payments.js";
import { getAnalytics } from "./analytics.js";
import { keepalivePing } from "./cron.js";
import { getSettings, saveSettings } from "./settings.js";

async function route(request, env) {
  const url = new URL(request.url);

  if (request.method === "OPTIONS") {
    // Allow-listed origin: 204 with the full credentialed CORS set. Anything
    // else: 204 with no Access-Control-* headers at all (fail closed).
    const cors = corsHeaders(request);
    const headers = { ...cors };
    if (cors["access-control-allow-origin"]) {
      headers["access-control-allow-methods"] = "GET, POST, OPTIONS";
      headers["access-control-allow-headers"] = "content-type";
      headers["access-control-max-age"] = "86400";
    }
    return new Response(null, { status: 204, headers });
  }

  if (url.pathname === "/health") {
    return jsonResponse(request, 200, { ok: true });
  }
  if (url.pathname === "/api/auth/login" && request.method === "POST") {
    return login(request, env);
  }
  if (url.pathname === "/api/auth/logout" && request.method === "POST") {
    return logout(request, env);
  }
  if (url.pathname === "/api/auth/session" && request.method === "GET") {
    return getSession(request, env);
  }
  if (url.pathname === "/api/payment-links" && request.method === "POST") {
    return createPaymentLink(request, env);
  }
  if (url.pathname === "/api/payment-links" && request.method === "GET") {
    return listPaymentLinks(request, env);
  }
  if (url.pathname === "/api/stripe-status" && request.method === "GET") {
    return getStripeStatus(request, env);
  }
  if (url.pathname === "/api/settings" && request.method === "GET") {
    return getSettings(request, env);
  }
  if (url.pathname === "/api/settings" && request.method === "POST") {
    return saveSettings(request, env);
  }
  if (url.pathname === "/api/webhooks/stripe" && request.method === "POST") {
    return webhookStripe(request, env);
  }
  if (url.pathname === "/api/webhooks/paystack" && request.method === "POST") {
    return webhookPaystack(request, env);
  }

  if (url.pathname === "/api/analytics" && request.method === "GET") {
    return getAnalytics(request, env);
  }
  return jsonResponse(request, 404, { error: "not_found" });
}

const worker = {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (err) {
      // Client failures (bad creds, 401s) never surface as 500s; a dependency
      // failure must be reported as an availability problem, not an auth error.
      if (err?.name === "DependencyError") {
        console.error("worker dependency failure:", err?.message || err);
        return jsonResponse(request, 503, { error: "service_unavailable" });
      }
      console.error("unhandled worker error:", err);
      return jsonResponse(request, 500, { error: "internal_error" });
    }
  },

  async scheduled(event, env) {
    try {
      await keepalivePing(env);
    } catch (err) {
      // The cron already fired — the failure must not crash the isolate, but
      // it must be loud in the logs.
      console.error("keepalive cron failed:", err?.message || err);
    }
  },
};

export default worker;
