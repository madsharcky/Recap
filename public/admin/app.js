/*
  Admin SPA shared client — vanilla JS, no dependencies, no public-bundle imports.
  Every request goes through the Worker (the one HTTP seam); the SPA never
  talks to Supabase or the database directly.
*/
(function () {
  const apiUrl = window.ADMIN_CONFIG?.apiUrl ?? "";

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
      // Worker unreachable — the caller treats this as a failure.
      return null;
    }
    if (res.status === 401) {
      // Stale or absent session — back to the login page. On the login page
      // itself this would reload forever, so skip the redirect there. Pages
      // serves the login as /login (clean URL) or /login.html, with or
      // without a trailing slash — see AdminHelpers.isLoginPath.
      const onLogin = window.AdminHelpers.isLoginPath(window.location.pathname);
      if (!onLogin) window.location.assign("login.html");
      return null;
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
