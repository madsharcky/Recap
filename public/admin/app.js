/*
  Admin SPA shared client — vanilla JS, no dependencies, no public-bundle imports.
  Every request goes through the Worker (the one HTTP seam); the SPA never
  talks to Supabase or the database directly.
*/
(function () {
  const apiUrl = window.ADMIN_CONFIG?.apiUrl ?? "";

  // Returns a discriminated result the caller can act on:
  //   { ok, status: 0, unreachable: true, body: null } — network/timeout failure
  //   { ok, status: 401, redirecting: true, body: null } — on a non-login page,
  //     the login redirect is in flight and the caller must not render anything
  //   { ok, status, body } — an HTTP response (any status; 401 on the login
  //     page is one of these so the form can distinguish wrong credentials).
  async function api(path, options = {}) {
    let res;
    try {
      res = await fetch(`${apiUrl}${path}`, {
        credentials: "include",
        ...options,
        headers: {
          ...(options.body ? { "content-type": "application/json" } : {}),
          ...(options.headers || {}),
        },
      });
    } catch {
      return { ok: false, status: 0, unreachable: true, body: null };
    }
    if (res.status === 401) {
      // Stale or absent session — back to the login page. On the login page
      // itself this would reload forever, so fall through and let the caller
      // see the 401 (wrong credentials, not a redirect). Pages serves the
      // login as /login (clean URL) or /login.html, with or without a trailing
      // slash — see AdminHelpers.isLoginPath.
      const onLogin = window.AdminHelpers.isLoginPath(window.location.pathname);
      if (!onLogin) {
        window.location.assign("login.html");
        return { ok: false, status: 401, redirecting: true, body: null };
      }
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      // Non-JSON response — treated as failure by the caller.
    }
    return { ok: res.ok, status: res.status, body };
  }

  window.AdminApi = { api, apiUrl };
})();
