// Advanced-mode _worker.js for the Cloudflare Pages project (issue #57).
// Pages serves the static site; /api/* is forwarded to the recap-worker
// service binding so the admin SPA stays same-origin with the Worker.
// Everything else falls through to static assets.
const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return env.WORKER.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};

export default worker;
