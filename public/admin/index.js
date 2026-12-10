// ── Admin panel entry point ─────────────────────────────────────────────────
// Session check + logout stay here. The three sections are wired by the view
// modules (links, settings, analytics) — each owns its DOM and its seam wiring;
// this file only wires them together.
(function () {
  if (!window.AdminApi) return;

  var meta = document.getElementById("panel-meta");

  function renderAuthed(email) {
    meta.textContent = "Signed in as " + email;
  }

  function renderNotAuthed() {
    meta.textContent = "";
    meta.innerHTML = '<a href="login.html">Back to sign in</a>';
  }

  function renderUnreachable() {
    meta.textContent = "";
    var label = document.createElement("span");
    label.className = "meta-unreachable";
    label.textContent = "Service unreachable.";
    var retry = document.createElement("button");
    retry.type = "button";
    retry.className = "retry-session";
    retry.textContent = "Retry";
    retry.addEventListener("click", checkSession);
    meta.appendChild(label);
    meta.appendChild(retry);
  }

  function checkSession() {
    meta.textContent = "Checking your session…";
    window.AdminApi.api("/api/auth/session").then(function (res) {
      if (res && res.redirecting) return; // 401 — login redirect in flight.
      if (res && res.ok && res.body && res.body.user) {
        renderAuthed(res.body.user.email || "owner");
        return;
      }
      if (res && res.unreachable) {
        renderUnreachable();
        return;
      }
      renderNotAuthed();
    });
  }

  checkSession();
  var logout = document.getElementById("logout-button");
  if (logout) {
    logout.addEventListener("click", async function () {
      logout.disabled = true;
      await window.AdminApi.api("/api/auth/logout", { method: "POST" });
      window.location.assign("login.html");
    });
  }

  var wiring = { document: window.document, api: window.AdminApi, helpers: window.AdminHelpers, section: window.AdminSection };
  if (window.AdminLinks && window.AdminSection) window.AdminLinks.createLinksView(wiring);
  if (window.AdminSettings && window.AdminSection) window.AdminSettings.createSettingsView(wiring);
  if (window.AdminAnalytics && window.AdminSection) window.AdminAnalytics.createAnalyticsView(wiring);
})();
