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

  // Inline SVG line chart for two series over time (visits + page views).
  // Pure string building — the caller owns the container. Both series share a
  // 0..max scale; one .visits polyline (brand orange) and one .pageviews
  // polyline (neutral gray), with a <title> per point for a11y tooltips.
  function buildChartSvg(series) {
    var W = 480, H = 220;
    var PAD = { top: 16, right: 16, bottom: 26, left: 16 };
    var pts = (Array.isArray(series) ? series : [])
      .filter((p) => p && typeof p.t === "string" && p.t.length > 0)
      .map((p) => ({ t: p.t, visits: Number(p.visits) || 0, pageViews: Number(p.pageViews) || 0 }));
    var innerW = W - PAD.left - PAD.right;
    var innerH = H - PAD.top - PAD.bottom;

    if (pts.length === 0) {
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="No data" xmlns="http://www.w3.org/2000/svg">'
        + '<text x="' + (W / 2) + '" y="' + (H / 2) + '" text-anchor="middle" font-family="system-ui, sans-serif" font-size="14" fill="#777">No data</text></svg>';
    }

    var maxV = Math.max(1, Math.max.apply(null, pts.map((p) => Math.max(p.visits, p.pageViews))));
    var n = pts.length;
    function x(i) {
      return n === 1 ? PAD.left + innerW / 2 : PAD.left + (i / (n - 1)) * innerW;
    }
    function y(v) {
      return PAD.top + (1 - v / maxV) * innerH;
    }
    function ptsFor(key) {
      return pts.map((p, i) => x(i).toFixed(2) + "," + y(p[key]).toFixed(2)).join(" ");
    }
    var dots = pts.map((p, i) =>
      '<g><title>' + escapeHtml(p.t) + ' — ' + p.visits + ' visits, ' + p.pageViews + ' page views</title>'
      + '<circle class="chart-dot visits" cx="' + x(i).toFixed(2) + '" cy="' + y(p.visits).toFixed(2) + '" r="2.5"/>'
      + '<circle class="chart-dot pageviews" cx="' + x(i).toFixed(2) + '" cy="' + y(p.pageViews).toFixed(2) + '" r="2.0"/>'
      + '</g>'
    ).join("");

    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Visits and page views over time" xmlns="http://www.w3.org/2000/svg">'
      + '<line class="chart-axis" x1="' + PAD.left + '" y1="' + (H - PAD.bottom) + '" x2="' + (W - PAD.right) + '" y2="' + (H - PAD.bottom) + '" stroke="#e2e2dd" stroke-width="1"/>'
      + '<polyline class="chart-line pageviews" points="' + ptsFor("pageViews") + '" fill="none" stroke="#8a8a85" stroke-width="1.5"/>'
      + '<polyline class="chart-line visits" points="' + ptsFor("visits") + '" fill="none" stroke="#cd6100" stroke-width="2"/>'
      + dots
      + '</svg>';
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

  var helpers = { escapeHtml: escapeHtml, formatAmount: formatAmount, formatDate: formatDate, buildLinkItem: buildLinkItem, buildSourcesList: buildSourcesList, buildChartSvg: buildChartSvg, isLoginPath: isLoginPath, windowLabel: windowLabel };
  global.AdminHelpers = helpers;
  if (typeof module !== "undefined" && module.exports) module.exports = helpers;
})(typeof window !== "undefined" ? window : globalThis);
