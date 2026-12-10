/*
  Panel-section seam — load → render → onError. No DOM, no fetch, no Worker.
  Served to the browser as a plain script (window.AdminSection); also importable
  from node tests via module.exports. One small contract — not a framework:
  each feature gets a view module that wires this contract to its own DOM.
*/
(function (global) {
  // House copy, decided in one place — a new section inherits it instead of
  // inventing its own voice. Views may override the failure message per-case.
  var LOADING_LABEL = "Loading…";
  var RETRY_LABEL = "Retry";
  var FAILURE_MESSAGE = "Could not load — the Worker could not be reached.";

  function defaultIsFailure(res) {
    return !res || res.unreachable || !res.ok;
  }

  // config:
  //   load          () => Promise<res>   — the fetch (usually window.AdminApi.api)
  //   render        (res) => void        — success path (required)
  //   isFailure     (res) => boolean     — default: unreachable or !ok
  //   failureMessage(res) => string      — default: FAILURE_MESSAGE
  //   onBusy        (busy: boolean) => void  — spinner + window-button disable
  //   onError       (fail) => void       — fail: { message, retry, res }
  function createPanelSection(config) {
    var load = config.load;
    var render = config.render;
    var isFailure = config.isFailure || defaultIsFailure;
    var failureMessage = config.failureMessage || function () { return FAILURE_MESSAGE; };
    var onBusy = config.onBusy || function () {};
    var onError = config.onError || function () {};

    var state = "idle";
    var inflight = null;

    function retry() {
      return refresh();
    }

    async function refresh() {
      if (inflight) return inflight; // never race a previous request
      state = "loading";
      onBusy(true);
      var run = (async function () {
        try {
          var res = await load();
          if (isFailure(res)) {
            state = "error";
            onError({ message: failureMessage(res), retry: retry, res: res });
            return res;
          }
          state = "success";
          render(res);
          return res;
        } catch (err) {
          state = "error";
          onError({ message: failureMessage(null), retry: retry, res: null });
          return null;
        } finally {
          onBusy(false);
          inflight = null;
        }
      })();
      inflight = run;
      return run;
    }

    return {
      refresh: refresh,
      retry: retry,
      getState: function () { return state; },
    };
  }

  var api = {
    createPanelSection: createPanelSection,
    LOADING_LABEL: LOADING_LABEL,
    RETRY_LABEL: RETRY_LABEL,
    FAILURE_MESSAGE: FAILURE_MESSAGE,
  };
  global.AdminSection = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
