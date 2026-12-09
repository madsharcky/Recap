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

  // ── Payment Links ────────────────────────────────────────────────────────
  var form = document.getElementById("link-form");
  var errorEl = document.getElementById("link-error");
  var resultEl = document.getElementById("link-result");
  var listEl = document.getElementById("link-list");

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = false;
  }
  function clearError() { errorEl.hidden = true; }

  var escapeHtml = window.AdminHelpers.escapeHtml;
  var buildLinkItem = window.AdminHelpers.buildLinkItem;

  // Connection status (issue #56/#73, Paystack #77) — provider and where money
  // settles, so the owner knows which path the panel is on.
  var stripeStatusEl = document.getElementById("stripe-status");
  function renderStripeStatus(res) {
    if (!stripeStatusEl) return;
    var status = window.AdminHelpers.buildStatusLine(res && res.ok && res.body ? res.body : null);
    stripeStatusEl.className = status.className;
    stripeStatusEl.innerHTML = status.html;
  }
  window.AdminApi.api("/api/stripe-status").then(renderStripeStatus).catch(function () { renderStripeStatus(null); });

  function renderList(items) {
    if (!items || items.length === 0) {
      listEl.innerHTML = '<li class="empty">No payment links created yet.</li>';
      return;
    }
    listEl.innerHTML = items.map(buildLinkItem).join("");
  }

  function refreshList() {
    return window.AdminApi.api("/api/payment-links").then(function (res) {
      if (res && res.ok && Array.isArray(res.body)) renderList(res.body);
    });
  }

  if (form) {
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      clearError();
      resultEl.hidden = true;
      var submit = document.getElementById("link-submit");
      submit.disabled = true;
      var fd = new FormData(form);
      var body = {
        name: (fd.get("name") || "").trim(),
        email: (fd.get("email") || "").trim(),
        phone: (fd.get("phone") || "").trim(),
        note: (fd.get("note") || "").trim(),
        amount: Number(fd.get("amount")),
      };
      try {
        if (!body.name) throw "Please enter the customer name.";
        if (!body.email && !body.phone) throw "Enter an email or a phone number.";
        if (!Number.isFinite(body.amount) || body.amount <= 0) throw "Enter an amount greater than zero.";
        var res = await window.AdminApi.api("/api/payment-links", {
          method: "POST",
          body: JSON.stringify(body),
        });
        if (res && res.ok && res.body && res.body.url) {
          resultEl.innerHTML = 'Payment link created: <a href="' + escapeHtml(res.body.url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(res.body.url) + '</a>'
            + ' <button type="button" class="copy-btn" id="copy-btn">Copy</button>';
          resultEl.hidden = false;
          var copyBtn = document.getElementById("copy-btn");
          copyBtn.addEventListener("click", function () {
            navigator.clipboard.writeText(res.body.url).then(function () {
              copyBtn.textContent = "Copied";
            }).catch(function () {});
          });
          form.reset();
          refreshList();
        } else {
          throw window.AdminHelpers.buildPaymentLinkError(res && res.body ? res.body.error : null);
        }
      } catch (msg) {
        if (typeof msg === "string") showError(msg);
        else showError("Something went wrong.");
        refreshList();
      } finally {
        submit.disabled = false;
      }
    });
  }

  // ── Paystack settings (issue #129) ────────────────────────────────────────
  var settingsStatusEl = document.getElementById("settings-status");
  var settingsForm = document.getElementById("settings-form");
  var settingsErrorEl = document.getElementById("settings-error");

  function renderSettingsStatus(res) {
    if (!settingsStatusEl) return;
    var body = res && res.ok && res.body ? res.body : null;
    var status = window.AdminHelpers.buildSettingsStatusLine(body);
    settingsStatusEl.className = status.className;
    settingsStatusEl.innerHTML = status.html;
    // The own-account input only applies to a Paystack tenant — hidden for a
    // Stripe tenant (or any unreachable/unknown response).
    if (settingsForm) {
      settingsForm.hidden = !(body && body.provider === "paystack");
    }
  }

  function refreshSettings() {
    return window.AdminApi.api("/api/settings").then(function (res) {
      renderSettingsStatus(res);
    }).catch(function () {
      renderSettingsStatus(null);
    });
  }

  if (settingsForm) {
    settingsForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      settingsErrorEl.hidden = true;
      var submit = document.getElementById("settings-submit");
      submit.disabled = true;
      var input = settingsForm.querySelector('input[name="paystack_secret_key"]');
      var key = (input.value || "").trim();
      try {
        if (!key) throw "Enter your Paystack secret key.";
        var res = await window.AdminApi.api("/api/settings", {
          method: "POST",
          body: JSON.stringify({ paystack_secret_key: key }),
        });
        if (res && res.ok && res.body && res.body.paystack_key_configured) {
          input.value = "";
          await refreshSettings();
          return;
        }
        var msg = "Could not save the key.";
        if (res && res.body && typeof res.body.error === "string") {
          if (res.body.error === "invalid_key") msg = "Enter a valid Paystack secret key.";
          else if (res.body.error === "key_unavailable") msg = "The Worker could not encrypt the key — check the master key.";
          else if (res.body.error === "storage_unavailable") msg = "The key could not be stored — try again.";
        }
        throw msg;
      } catch (msg) {
        if (typeof msg === "string") {
          settingsErrorEl.textContent = msg;
          settingsErrorEl.hidden = false;
        }
        await refreshSettings();
      } finally {
        submit.disabled = false;
      }
    });
  }

  refreshSettings();

  // ── Analytics (issue #54, window selector issue #89) ───────────────────
  var analyticsVisits = document.getElementById("analytics-visits");
  var analyticsPageviews = document.getElementById("analytics-pageviews");
  var analyticsSources = document.getElementById("analytics-sources");
  var analyticsCountries = document.getElementById("analytics-countries");
  var analyticsPages = document.getElementById("analytics-pages");
  var analyticsNote = document.getElementById("analytics-note");
  var analyticsWindow = document.getElementById("analytics-window");
  var analyticsChart = document.getElementById("analytics-chart");
  var analyticsWindowButtons = Array.prototype.slice.call(document.querySelectorAll("#analytics-window-selector button"));
  var selectedWindow = "7d";

  function renderAnalyticsNote(msg) {
    if (analyticsNote) {
      analyticsNote.textContent = msg;
      analyticsNote.hidden = false;
    }
  }

  function renderAnalyticsFailure(msg) {
    if (analyticsVisits) analyticsVisits.textContent = "—";
    if (analyticsPageviews) analyticsPageviews.textContent = "—";
    if (analyticsSources) analyticsSources.innerHTML = "";
    if (analyticsCountries) analyticsCountries.innerHTML = "";
    if (analyticsPages) analyticsPages.innerHTML = "";
    if (analyticsChart) analyticsChart.innerHTML = window.AdminHelpers.buildChartSvg([]);
    renderAnalyticsNote(msg);
  }

  // Show a spinner placeholder in the chart while a refresh is in flight —
  // from the button press until the data is rendered (and on first load).
  // Window buttons are disabled for the duration so clicks can't race.
  function showAnalyticsLoading() {
    if (analyticsChart) {
      analyticsChart.innerHTML = '<div class="analytics-chart-loading" role="status"><span class="analytics-chart-spinner" aria-hidden="true"></span><span class="analytics-chart-loading-label">Loading…</span></div>';
      analyticsChart.setAttribute("aria-busy", "true");
    }
    if (analyticsVisits) analyticsVisits.textContent = "—";
    if (analyticsPageviews) analyticsPageviews.textContent = "—";
    if (analyticsSources) analyticsSources.innerHTML = "";
    if (analyticsCountries) analyticsCountries.innerHTML = "";
    if (analyticsPages) analyticsPages.innerHTML = "";
    if (analyticsNote) analyticsNote.hidden = true;
    analyticsWindowButtons.forEach(function (btn) { btn.disabled = true; });
  }

  function hideAnalyticsLoading() {
    if (analyticsChart) analyticsChart.removeAttribute("aria-busy");
    analyticsWindowButtons.forEach(function (btn) { btn.disabled = false; });
  }

  function setWindow(key) {
    selectedWindow = key;
    analyticsWindowButtons.forEach(function (btn) {
      var pressed = btn.getAttribute("data-window") === key;
      btn.classList.toggle("active", pressed);
      btn.setAttribute("aria-pressed", pressed ? "true" : "false");
    });
  }

  function refreshAnalytics() {
    showAnalyticsLoading();
    return window.AdminApi.api("/api/analytics?window=" + encodeURIComponent(selectedWindow)).then(function (res) {
      hideAnalyticsLoading();
      if (res && res.unreachable) {
        renderAnalyticsFailure("Could not load analytics — the Worker is unreachable.");
        return;
      }
      if (res.status === 503) {
        renderAnalyticsFailure("Analytics is not configured yet — the Worker needs CF_API_TOKEN, CF_ACCOUNT_ID and CF_SITE_TAG.");
        return;
      }
      if (!res.ok || !res.body) {
        renderAnalyticsFailure("Could not load analytics.");
        return;
      }
      var data = res.body;
      if (analyticsWindow && data.windowDays) analyticsWindow.textContent = window.AdminHelpers.windowLabel(data.windowDays);
      if (analyticsVisits) analyticsVisits.textContent = String(data.visits ?? "—");
      if (analyticsPageviews) analyticsPageviews.textContent = String(data.pageViews ?? "—");
      var sources = Array.isArray(data.sources) ? data.sources : [];
      if (analyticsSources) {
        analyticsSources.innerHTML = sources.length
          ? window.AdminHelpers.buildSourcesList(sources)
          : '<li class="empty">No sources yet.</li>';
      }
      var countries = Array.isArray(data.countries) ? data.countries : [];
      if (analyticsCountries) {
        analyticsCountries.innerHTML = countries.length
          ? window.AdminHelpers.buildCountriesList(countries)
          : '<li class="empty">No countries yet.</li>';
      }
      var pages = Array.isArray(data.pages) ? data.pages : [];
      if (analyticsPages) {
        analyticsPages.innerHTML = pages.length
          ? window.AdminHelpers.buildPagesList(pages)
          : '<li class="empty">No pages yet.</li>';
      }
      if (analyticsChart) analyticsChart.innerHTML = window.AdminHelpers.buildChartSvg(Array.isArray(data.series) ? data.series : []);
      if (analyticsNote) { analyticsNote.hidden = true; }
    }).catch(function () {
      hideAnalyticsLoading();
      renderAnalyticsFailure("Could not load analytics.");
    });
  }

  analyticsWindowButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var key = btn.getAttribute("data-window");
      if (!key || key === selectedWindow) return;
      setWindow(key);
      refreshAnalytics();
    });
  });

  refreshAnalytics();

  refreshList();
})();
