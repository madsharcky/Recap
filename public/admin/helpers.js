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
      // Only https URLs render as links — never a bare href that a rogue payload could steer (javascript:, data:, etc.).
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

  // Render the connection-status line for the payment section (issue #56/#73, Paystack #77).
  // Returns { className, html } — html is pre-escaped and safe as innerHTML.
  // body: the Worker response body ({provider, connected, stripe_account, application_fee_percent}).
  function buildStatusLine(body) {
    var b = body && typeof body === "object" ? body : null;
    if (!b) {
      return { className: "stripe-status", html: "Payment connection status unavailable — the Worker could not be reached." };
    }
    if (b.provider === "paystack") {
      return { className: "stripe-status connected", html: "Paystack — international cards + M-PESA (Kenya); settles in KES." };
    }
    if (b.connected) {
      var fee = b.application_fee_percent === null || b.application_fee_percent === undefined
        ? "no platform fee configured"
        : "platform fee " + b.application_fee_percent + "%";
      return {
        className: "stripe-status connected",
        html: "Stripe connected: <code>" + escapeHtml(b.stripe_account) + "</code> — " + escapeHtml(fee),
      };
    }
    return { className: "stripe-status", html: "Stripe not connected — payments settle on the platform account (Connect onboarding pending)." };
  }

  // Settings status line (issue #129) — configured/not-configured only. The
  // body never carries the key — the Worker never returns it. The own-account
  // input only applies to a Paystack tenant: a stripe tenant sees a
  // not-applicable line.
  function buildSettingsStatusLine(body) {
    var b = body && typeof body === "object" ? body : null;
    if (!b) {
      return { className: "stripe-status", html: "Settings unavailable — the Worker could not be reached." };
    }
    if (b.provider === "stripe") {
      return { className: "stripe-status", html: "Not applicable — your provider is Stripe." };
    }
    if (b.paystack_key_configured === true) {
      return { className: "stripe-status connected", html: "Paystack key configured — your own account, stored encrypted." };
    }
    if (b.paystack_key_configured === false) {
      return { className: "stripe-status", html: "Paystack key not set — enter your key below." };
    }
    return { className: "stripe-status", html: "Settings unavailable — the Worker could not be reached." };
  }

  // Error line for a failed link creation, keyed off the Worker's error code.
  // Unknown codes never reach the owner as raw internal strings.
  function buildPaymentLinkError(errorCode) {
    if (errorCode === "stripe_failed") return "Stripe could not create the link (check the Worker secret). The customer is saved with status failed.";
    if (errorCode === "paystack_failed") return "Paystack could not create the charge (check the Worker's Paystack secret). The customer is saved with status failed.";
    if (errorCode === "paystack_key_missing") return "Paystack could not create the charge — your stored Paystack key is missing or invalid. The customer is saved with status failed.";
    if (errorCode === "paystack_email_required") return "Paystack requires an email address for the charge — add one and try again.";
    return "Could not create the link.";
  }

  // Friendly labels for known referrer hosts. Matched against the lowercased
  // host (or exact short host like wa.me); `google.*` covers google.com and
  // every google subdomain/tld. Unknown hosts fall back to the raw host name.
  var SOURCE_LABELS = [
    { match: /^((.+\.)?)instagram\.com$/, label: "Instagram" },
    { match: /^((.+\.)?)whatsapp\.com$/, label: "WhatsApp" },
    { match: /^wa\.me$/, label: "WhatsApp" },
    { match: /^((.+\.)?)google\.([a-z.]{2,})$/, label: "Google" },
    { match: /^((.+\.)?)facebook\.com$/, label: "Facebook" },
    { match: /^((.+\.)?)youtube\.com$/, label: "YouTube" },
    { match: /^((.+\.)?)twitter\.com$/, label: "X" },
    { match: /^((.+\.)?)x\.com$/, label: "X" },
    { match: /^((.+\.)?)tiktok\.com$/, label: "TikTok" },
    { match: /^((.+\.)?)linkedin\.com$/, label: "LinkedIn" },
  ];

  function sourceLabel(host) {
    var h = String(host == null ? "" : host).trim().toLowerCase();
    if (!h) return "(direct)";
    if (h === "(direct)") return "(direct)";
    for (var i = 0; i < SOURCE_LABELS.length; i++) {
      if (SOURCE_LABELS[i].match.test(h)) return SOURCE_LABELS[i].label;
    }
    return h;
  }

  // One <li> per analytics source (referrer host). Pure string building.
  function buildSourcesList(sources) {
    if (!Array.isArray(sources) || sources.length === 0) return "";
    return sources.map(function (s) {
      var raw = s && s.name ? String(s.name) : "(direct)";
      var visits = s && typeof s.visits === "number" && Number.isFinite(s.visits) ? s.visits : 0;
      var label = sourceLabel(raw);
      var hint = label !== raw && label !== "(direct)"
        ? '<span class="analytics-source-hint">' + escapeHtml(raw) + '</span>'
        : "";
      return '<li class="analytics-source"><span class="analytics-source-name">' + escapeHtml(label) + hint + '</span><span class="analytics-source-visits">' + escapeHtml(String(visits)) + '</span></li>';
    }).join("");
  }

  // One <li> per analytics country (RUM countryName dimension). Pure string building.
  function buildCountriesList(countries) {
    if (!Array.isArray(countries) || countries.length === 0) return "";
    return countries.map(function (c) {
      var name = c && c.name ? String(c.name) : "(unknown)";
      var visits = c && typeof c.visits === "number" && Number.isFinite(c.visits) ? c.visits : 0;
      return '<li class="analytics-country"><span class="analytics-country-name">' + escapeHtml(name) + '</span><span class="analytics-country-visits">' + escapeHtml(String(visits)) + '</span></li>';
    }).join("");
  }

  // One <li> per analytics page (RUM requestPath dimension). Pure string building.
  function buildPagesList(pages) {
    if (!Array.isArray(pages) || pages.length === 0) return "";
    return pages.map(function (p) {
      var name = p && p.name ? String(p.name) : "(unknown)";
      var visits = p && typeof p.visits === "number" && Number.isFinite(p.visits) ? p.visits : 0;
      return '<li class="analytics-page"><span class="analytics-page-name">' + escapeHtml(name) + '</span><span class="analytics-page-visits">' + escapeHtml(String(visits)) + '</span></li>';
    }).join("");
  }

  // Short x-axis label: "Dec 4" for daily bins (00:00), "Dec 4 14:00" otherwise.
  function shortTick(t) {
    var d = new Date(t);
    if (isNaN(d)) return String(t);
    var days = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    var label = days[d.getUTCMonth()] + " " + d.getUTCDate();
    var hh = d.getUTCHours();
    if (hh !== 0 || d.getUTCMinutes() !== 0) label += " " + String(hh).padStart(2, "0") + ":00";
    return label;
  }

  // Inline SVG line chart for two series over time (visits + page views).
  // Pure string building — the caller owns the container. Both series share a
  // 0..max scale; one .visits polyline (brand orange) and one .pageviews
  // polyline (neutral gray), with a <title> per point for a11y tooltips.
  // Named axes: y title "Visits / page views", x title "Date", tick labels on both.
  function buildChartSvg(series) {
    var W = 480, H = 240;
    var PAD = { top: 18, right: 16, bottom: 44, left: 56 };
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

    // y-axis: 0 / mid / max ticks, with gridlines and labels.
    var midV = Math.round(maxV / 2);
    var yTicks = [0, midV, maxV].filter((v, i, arr) => arr.indexOf(v) === i);
    var yTickEls = yTicks.map((v) =>
      '<line class="chart-grid" x1="' + PAD.left + '" y1="' + y(v).toFixed(2) + '" x2="' + (W - PAD.right) + '" y2="' + y(v).toFixed(2) + '" stroke="#e8e6df" stroke-width="1"/>'
      + '<text class="chart-tick" x="' + (PAD.left - 6) + '" y="' + (y(v) + 3.5).toFixed(2) + '" text-anchor="end" font-family="system-ui, sans-serif" font-size="10" fill="#777">' + v + '</text>'
    ).join("");

    // x-axis: label every bin for small series, otherwise every Nth bin so
    // ~7 labels fit the width. First and last labels are edge-anchored so the
    // outer labels never clip past the viewBox.
    var labelIdx;
    if (n <= 9) {
      labelIdx = pts.map(function (_, i) { return i; });
    } else {
      var step = Math.ceil(n / 7);
      labelIdx = [];
      for (var i = 0; i < n; i += step) labelIdx.push(i);
      if (labelIdx[labelIdx.length - 1] !== n - 1) labelIdx.push(n - 1);
    }
    var xTickEls = labelIdx.map((i) => {
      var anchor = i === 0 ? "start" : (i === n - 1 ? "end" : "middle");
      var tx = i === 0 ? PAD.left : (i === n - 1 ? W - PAD.right : x(i));
      return '<text class="chart-tick" x="' + tx.toFixed(2) + '" y="' + (H - PAD.bottom + 14) + '" text-anchor="' + anchor + '" font-family="system-ui, sans-serif" font-size="10" fill="#777">' + escapeHtml(shortTick(pts[i].t)) + '</text>';
    }).join("");
    var xAxisTitle = '<text class="chart-axis-title" x="' + (PAD.left + innerW / 2).toFixed(2) + '" y="' + (H - 4) + '" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" font-weight="600" fill="#555">Date</text>';
    var yAxisTitle = '<text class="chart-axis-title" x="-' + (PAD.top + innerH / 2).toFixed(2) + '" y="14" text-anchor="middle" transform="rotate(-90)" font-family="system-ui, sans-serif" font-size="11" font-weight="600" fill="#555">Visits / page views</text>';

    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Visits and page views over time" xmlns="http://www.w3.org/2000/svg">'
      + yTickEls
      + '<line class="chart-axis" x1="' + PAD.left + '" y1="' + (H - PAD.bottom) + '" x2="' + (W - PAD.right) + '" y2="' + (H - PAD.bottom) + '" stroke="#a8a49a" stroke-width="1"/>'
      + '<polyline class="chart-line pageviews" points="' + ptsFor("pageViews") + '" fill="none" stroke="#8a8a85" stroke-width="1.5"/>'
      + '<polyline class="chart-line visits" points="' + ptsFor("visits") + '" fill="none" stroke="#cd6100" stroke-width="2"/>'
      + dots
      + xTickEls
      + xAxisTitle
      + yAxisTitle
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

  var helpers = { escapeHtml: escapeHtml, formatAmount: formatAmount, formatDate: formatDate, buildLinkItem: buildLinkItem, buildStatusLine: buildStatusLine, buildSettingsStatusLine: buildSettingsStatusLine, buildPaymentLinkError: buildPaymentLinkError, buildSourcesList: buildSourcesList, buildCountriesList: buildCountriesList, buildPagesList: buildPagesList, buildChartSvg: buildChartSvg, isLoginPath: isLoginPath, windowLabel: windowLabel };
  global.AdminHelpers = helpers;
  if (typeof module !== "undefined" && module.exports) module.exports = helpers;
})(typeof window !== "undefined" ? window : globalThis);
