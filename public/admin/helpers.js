/*
  Admin SPA pure helpers — no DOM, no Worker, no fetch.
  Served to the browser as a plain script (window.AdminHelpers); also importable
  from node tests via module.exports. Keep this file free of DOM access so it
  stays testable outside the page.
*/
(function (global) {
  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function formatAmount(n) {
    if (n === null || n === undefined || n === "" || Number.isNaN(Number(n))) return "—";
    return "KES " + Number(n).toLocaleString();
  }

  function formatDate(iso) {
    if (!iso) return "—";
    var d = new Date(iso);
    return isNaN(d) ? "—" : d.toLocaleString();
  }

  // One <li> for a link item. Pure string building — the caller owns the <ul>.
  function buildLinkItem(p) {
    var name = p.customer ? p.customer.name : "(unknown)";
    var contact = p.customer ? (p.customer.email || p.customer.phone || "") : "";
    var note = p.customer ? p.customer.note : "";
    var status = p.status || "pending";
    var statusClass = "status-" + (status === "paid" || status === "failed" || status === "pending" ? status : "pending");
    var linkHtml = "";
    if (p.url && /^https:\/\//.test(p.url)) {
      // Only Stripe-hosted https URLs render as links — never a bare href that
      // a rogue payload could steer (javascript:, data:, etc.).
      linkHtml = '<a class="link-link" href="' + escapeHtml(p.url) + '" target="_blank" rel="noopener noreferrer">Open link</a>';
    }
    var metaLine = p.paid_at
      ? formatDate(p.paid_at)
      : escapeHtml(status === "failed" ? "failed" : "pending");

    var html = '<li class="link-item">'
      + '<div class="link-item-main">'
      + '<strong>' + escapeHtml(name) + '</strong>';
    if (contact) html += '<span class="link-contact">' + escapeHtml(contact) + '</span>';
    if (note) html += '<span class="link-note">' + escapeHtml(note) + '</span>';
    html += '</div>'
      + '<div class="link-item-meta">'
      + '<span>' + formatAmount(p.amount) + '</span>'
      + '<span class="badge ' + statusClass + '">' + escapeHtml(status) + '</span>'
      + '<span class="link-date">' + metaLine + '</span>'
      + linkHtml
      + '</div></li>';
    return html;
  }

  // One <li> per analytics source (referrer host). Pure string building.
  function buildSourcesList(sources) {
    if (!Array.isArray(sources) || sources.length === 0) return "";
    return sources.map(function (s) {
      var name = s && s.name ? String(s.name) : "(direct)";
      var visits = s && typeof s.visits === "number" && Number.isFinite(s.visits) ? s.visits : 0;
      return '<li class="analytics-source"><span class="analytics-source-name">' + escapeHtml(name) + '</span><span class="analytics-source-visits">' + escapeHtml(String(visits)) + '</span></li>';
    }).join("");
  }

  function windowLabel(days) {
    return days === 1 ? "Last 24 hours" : "Last " + days + " days";
  }

  // True for the login page path — /admin/login, /admin/login.html, with or
  // without a trailing slash. Pages serves clean URLs, so the browser sees
  // the extensionless form; the raw filename only exists on disk.
  function isLoginPath(pathname) {
    return /\/login(\.html)?\/?$/.test(String(pathname == null ? "" : pathname));
  }

  var helpers = { escapeHtml: escapeHtml, formatAmount: formatAmount, formatDate: formatDate, buildLinkItem: buildLinkItem, buildSourcesList: buildSourcesList, isLoginPath: isLoginPath, windowLabel: windowLabel };
  global.AdminHelpers = helpers;
  if (typeof module !== "undefined" && module.exports) module.exports = helpers;
})(typeof window !== "undefined" ? window : globalThis);
