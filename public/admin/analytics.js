/*
  Analytics section view — wires the panel-section seam to the analytics DOM.
  No inline scripts, no Worker fetches of its own — the seam owns load → render →
  onError and the house copy; this file owns the DOM wiring: spinner, window
  buttons, failure note and retry affordance. No helpers imports beyond the
  pure AdminHelpers and AdminSection globals.
*/
(function (global) {
  function createAnalyticsView(deps) {
    var document = deps.document;
    var api = deps.api;
    var helpers = deps.helpers;
    var section = deps.section;

    var analyticsVisits = document.getElementById("analytics-visits");
    var analyticsPageviews = document.getElementById("analytics-pageviews");
    var analyticsSources = document.getElementById("analytics-sources");
    var analyticsCountries = document.getElementById("analytics-countries");
    var analyticsPages = document.getElementById("analytics-pages");
    var analyticsNote = document.getElementById("analytics-note");
    var analyticsWindow = document.getElementById("analytics-window");
    var analyticsChart = document.getElementById("analytics-chart");
    var analyticsRetry = document.getElementById("analytics-retry");
    var analyticsWindowButtons = Array.prototype.slice.call(document.querySelectorAll("#analytics-window-selector button"));
    var selectedWindow = "7d";

    function setButtonsDisabled(disabled) {
      analyticsWindowButtons.forEach(function (btn) { btn.disabled = disabled; });
    }

    function showLoading() {
      if (analyticsChart) {
        analyticsChart.innerHTML = '<div class="analytics-chart-loading" role="status"><span class="analytics-chart-spinner" aria-hidden="true"></span><span class="analytics-chart-loading-label">' + section.LOADING_LABEL + '</span></div>';
        analyticsChart.setAttribute("aria-busy", "true");
      }
      if (analyticsVisits) analyticsVisits.textContent = "—";
      if (analyticsPageviews) analyticsPageviews.textContent = "—";
      if (analyticsSources) analyticsSources.innerHTML = "";
      if (analyticsCountries) analyticsCountries.innerHTML = "";
      if (analyticsPages) analyticsPages.innerHTML = "";
      if (analyticsNote) analyticsNote.hidden = true;
      if (analyticsRetry) analyticsRetry.hidden = true;
      setButtonsDisabled(true);
    }

    function hideLoading() {
      if (analyticsChart) analyticsChart.removeAttribute("aria-busy");
      setButtonsDisabled(false);
    }

    function setWindow(key) {
      selectedWindow = key;
      analyticsWindowButtons.forEach(function (btn) {
        var pressed = btn.getAttribute("data-window") === key;
        btn.classList.toggle("active", pressed);
        btn.setAttribute("aria-pressed", pressed ? "true" : "false");
      });
    }

    function renderFailure(note) {
      if (analyticsVisits) analyticsVisits.textContent = "—";
      if (analyticsPageviews) analyticsPageviews.textContent = "—";
      if (analyticsSources) analyticsSources.innerHTML = "";
      if (analyticsCountries) analyticsCountries.innerHTML = "";
      if (analyticsPages) analyticsPages.innerHTML = "";
      if (analyticsChart) analyticsChart.innerHTML = helpers.buildChartSvg([]);
      if (analyticsNote) {
        analyticsNote.textContent = note;
        analyticsNote.hidden = false;
      }
      if (analyticsRetry) analyticsRetry.hidden = false;
    }

    function renderSuccess(res) {
      var data = res && res.body ? res.body : {};
      if (analyticsWindow && data.windowDays) analyticsWindow.textContent = helpers.windowLabel(data.windowDays);
      if (analyticsVisits) analyticsVisits.textContent = String(data.visits ?? "—");
      if (analyticsPageviews) analyticsPageviews.textContent = String(data.pageViews ?? "—");
      var sources = Array.isArray(data.sources) ? data.sources : [];
      if (analyticsSources) {
        analyticsSources.innerHTML = sources.length ? helpers.buildSourcesList(sources) : '<li class="empty">No sources yet.</li>';
      }
      var countries = Array.isArray(data.countries) ? data.countries : [];
      if (analyticsCountries) {
        analyticsCountries.innerHTML = countries.length ? helpers.buildCountriesList(countries) : '<li class="empty">No countries yet.</li>';
      }
      var pages = Array.isArray(data.pages) ? data.pages : [];
      if (analyticsPages) {
        analyticsPages.innerHTML = pages.length ? helpers.buildPagesList(pages) : '<li class="empty">No pages yet.</li>';
      }
      if (analyticsChart) analyticsChart.innerHTML = helpers.buildChartSvg(Array.isArray(data.series) ? data.series : []);
      if (analyticsNote) analyticsNote.hidden = true;
      if (analyticsRetry) analyticsRetry.hidden = true;
    }

    function failureMessage(res) {
      if (res && res.unreachable) return "Could not load analytics — the Worker is unreachable.";
      if (res && res.status === 503) return "Analytics is not configured yet — the Worker needs CF_API_TOKEN, CF_ACCOUNT_ID and CF_SITE_TAG.";
      return "Could not load analytics.";
    }

    var view = section.createPanelSection({
      load: function () {
        return api.api("/api/analytics?window=" + encodeURIComponent(selectedWindow));
      },
      render: renderSuccess,
      failureMessage: failureMessage,
      onBusy: function (busy) {
        if (busy) showLoading();
        else hideLoading();
      },
      onError: function (fail) {
        renderFailure(fail.message);
      },
    });

    analyticsWindowButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var key = btn.getAttribute("data-window");
        if (!key || key === selectedWindow) return;
        setWindow(key);
        view.refresh();
      });
    });

    if (analyticsRetry) {
      analyticsRetry.textContent = section.RETRY_LABEL;
      analyticsRetry.addEventListener("click", function () {
        view.retry();
      });
    }

    view.refresh();
    return view;
  }

  var api = { createAnalyticsView: createAnalyticsView };
  global.AdminAnalytics = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
