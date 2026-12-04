(function () {
  var form = document.getElementById("login-form");
  var error = document.getElementById("login-error");
  var button = document.getElementById("submit-button");
  if (!window.AdminApi) return;

  // Already signed in? Skip the form.
  window.AdminApi.api("/api/auth/session").then(function (session) {
    if (session && session.ok) window.location.assign("./");
  });

  function showFailure(msg) {
    error.textContent = msg;
    error.hidden = false;
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    error.hidden = true;
    button.disabled = true;
    var formData = new FormData(form);
    var res = await window.AdminApi.api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: formData.get("email"), password: formData.get("password") }),
    });
    button.disabled = false;
    if (res && res.ok) {
      window.location.assign("./");
      return;
    }
    if (res && res.unreachable) {
      showFailure("Service unreachable — check your connection and try again.");
      return;
    }
    if (res && res.status === 401) {
      showFailure("Wrong email or password. Try again.");
      return;
    }
    if (res && res.status === 429) {
      showFailure("Too many attempts — wait a few minutes and try again.");
      return;
    }
    if (res && res.status >= 500) {
      showFailure("The service is unavailable right now — try again in a moment.");
      return;
    }
    showFailure("Sign in failed. Check the email and password and try again.");
  });
})();
