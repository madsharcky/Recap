/*
  Payment-links section view — the form, the link list and the connection-status
  line. Wires the panel-section seam (load → render → onError) to the links DOM.
  No inline scripts, no Worker fetches of its own beyond the seam.
*/
(function (global) {
  function createLinksView(deps) {
    var document = deps.document;
    var api = deps.api;
    var helpers = deps.helpers;
    var section = deps.section;

    var form = document.getElementById("link-form");
    var errorEl = document.getElementById("link-error");
    var resultEl = document.getElementById("link-result");
    var listEl = document.getElementById("link-list");
    var listErrorEl = document.getElementById("link-list-error");
    var listRetryEl = document.getElementById("link-retry");
    var escapeHtml = helpers.escapeHtml;
    var buildLinkItem = helpers.buildLinkItem;

    // Connection status (issue #56/#73, Paystack #77) — provider and where money
    // settles, so the owner knows which path the panel is on.
    var stripeStatusEl = document.getElementById("stripe-status");
    function renderStripeStatus(res) {
      if (!stripeStatusEl) return;
      var status = helpers.buildStatusLine(res && res.ok && res.body ? res.body : null);
      stripeStatusEl.className = status.className;
      stripeStatusEl.innerHTML = status.html;
    }
    api.api("/api/stripe-status").then(renderStripeStatus).catch(function () { renderStripeStatus(null); });

    function renderList(items) {
      if (!listEl) return;
      if (!items || items.length === 0) {
        listEl.innerHTML = '<li class="empty">No payment links created yet.</li>';
        return;
      }
      listEl.innerHTML = items.map(buildLinkItem).join("");
    }

    function showListError() {
      if (listEl) listEl.innerHTML = "";
      if (listErrorEl) {
        listErrorEl.textContent = section.FAILURE_MESSAGE;
        listErrorEl.hidden = false;
      }
      if (listRetryEl) listRetryEl.hidden = false;
    }

    function clearListError() {
      if (listErrorEl) listErrorEl.hidden = true;
      if (listRetryEl) listRetryEl.hidden = true;
    }

    var view = section.createPanelSection({
      load: function () {
        return api.api("/api/payment-links");
      },
      render: function (res) {
        if (res && Array.isArray(res.body)) renderList(res.body);
        clearListError();
      },
      onError: function () {
        showListError();
      },
      onBusy: function (busy) {
        if (busy) clearListError();
      },
    });

    function showError(msg) {
      errorEl.textContent = msg;
      errorEl.hidden = false;
    }
    function clearError() { errorEl.hidden = true; }

    function refreshList() {
      return view.refresh();
    }

    if (listRetryEl) {
      listRetryEl.textContent = section.RETRY_LABEL;
      listRetryEl.addEventListener("click", function () {
        view.retry();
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
          var res = await api.api("/api/payment-links", {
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
            throw helpers.buildPaymentLinkError(res && res.body ? res.body.error : null);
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

    view.refresh();
    return view;
  }

  var api = { createLinksView: createLinksView };
  global.AdminLinks = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
