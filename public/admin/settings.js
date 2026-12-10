/*
  Paystack settings section view — the configured/not-configured status line and
  the key save form. Wires the panel-section seam (load → render → onError) to
  the settings DOM. No inline scripts, no Worker fetches of its own beyond the seam.
*/
(function (global) {
  function createSettingsView(deps) {
    var document = deps.document;
    var api = deps.api;
    var helpers = deps.helpers;
    var section = deps.section;

    var settingsStatusEl = document.getElementById("settings-status");
    var settingsForm = document.getElementById("settings-form");
    var settingsErrorEl = document.getElementById("settings-error");
    var settingsRetryEl = document.getElementById("settings-retry");

    function renderSettingsStatus(res) {
      if (!settingsStatusEl) return;
      var body = res && res.ok && res.body ? res.body : null;
      var status = helpers.buildSettingsStatusLine(body);
      settingsStatusEl.className = status.className;
      settingsStatusEl.innerHTML = status.html;
      // The own-account input only applies to a Paystack tenant — hidden for a
      // Stripe tenant (or any unreachable/unknown response).
      if (settingsForm) {
        settingsForm.hidden = !(body && body.provider === "paystack");
      }
    }

    function clearRetry() {
      if (settingsRetryEl) settingsRetryEl.hidden = true;
    }

    var view = section.createPanelSection({
      load: function () {
        return api.api("/api/settings");
      },
      render: function (res) {
        renderSettingsStatus(res);
        clearRetry();
      },
      onError: function () {
        renderSettingsStatus(null);
        if (settingsRetryEl) settingsRetryEl.hidden = false;
      },
      onBusy: function (busy) {
        if (busy) clearRetry();
      },
    });

    if (settingsRetryEl) {
      settingsRetryEl.textContent = section.RETRY_LABEL;
      settingsRetryEl.addEventListener("click", function () {
        view.retry();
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
          var res = await api.api("/api/settings", {
            method: "POST",
            body: JSON.stringify({ paystack_secret_key: key }),
          });
          if (res && res.ok && res.body && res.body.paystack_key_configured) {
            input.value = "";
            await view.refresh();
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
          await view.refresh();
        } finally {
          submit.disabled = false;
        }
      });
    }

    view.refresh();
    return view;
  }

  var api = { createSettingsView: createSettingsView };
  global.AdminSettings = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
