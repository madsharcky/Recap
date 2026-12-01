// Admin SPA config — the Worker is the single API seam (issue #53).
// The SPA never talks to Supabase directly; every request goes through the
// Worker, which validates the httpOnly session cookie.
//
// Production: same-origin /api/* — the Pages project serves the SPA and the
// Worker is bound at the /api route, so no absolute URL is needed.
// Local dev: the SPA is served by `next dev` on :3000 and the Worker by
// `wrangler dev` on :8787, so the SPA points at the Worker explicitly.
window.ADMIN_CONFIG = {
  apiUrl:
    window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
      ? "http://127.0.0.1:8787"
      : "",
};
