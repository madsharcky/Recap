// Worker skeleton — one HTTP seam for all admin routes (issue #51).
// Only a health check lives here for now; auth, content-save, Payment Links,
// webhooks and the weekly keep-alive cron land in their slices.

const JSON_HEADERS = { "content-type": "application/json" };

const worker = {
  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return Response.json({ ok: true }, { headers: JSON_HEADERS });
    }

    return Response.json({ error: "not_found" }, { status: 404, headers: JSON_HEADERS });
  },

  // weekly keepalive cron — placeholder until the keep-alive slice.
  async scheduled() {
    // writes a keepalive row (service key) so the Supabase free-tier project
    // never trips the 7-day inactivity pause.
  },
};

export default worker;
