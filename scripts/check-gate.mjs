/*
  The shared pass/fail contract for every check script (issue #150).

  One fail/exit strategy lives here — count, print, exit non-zero — so a
  change to that contract is a one-file edit instead of a lockstep change
  across every check script. The gate owns nothing else: it does not walk
  files, parse, lint, or run content checks (those stay in the check bodies),
  and it does not touch the filesystem, cwd or process state — the scripts
  pass their own ROOT and paths.

  Usage:
    import { checkGate } from "./check-gate.mjs";
    const gate = checkGate("check:name");
    gate.ok("informational line");        // stdout, informational
    gate.fail("violation");               // stderr + collected
    gate.violations(listOfViolations);    // convenience: fail each
    gate.finish();                        // prints summary, exits non-zero on failure

  The reporter is injectable for tests:
    const gate = checkGate("test:gate", { log, error, exit });
*/
export function checkGate(name, deps = {}) {
  const {
    log = console.log,
    error = console.error,
    exit = (code) => process.exit(code),
  } = deps;

  const failures = [];

  const gate = {
    name,
    ok(msg) {
      log(`✓ ${msg}`);
    },
    fail(msg) {
      failures.push(msg);
      error(`✗ ${msg}`);
    },
    violations(list) {
      for (const item of list) gate.fail(item);
    },
    get failures() {
      return [...failures];
    },
    get exitCode() {
      return failures.length === 0 ? 0 : 1;
    },
    summary() {
      return failures.length === 0
        ? `${name}: OK`
        : `${name}: ${failures.length} check(s) failed`;
    },
    finish(successLine) {
      if (failures.length === 0) {
        if (successLine) log(successLine);
      } else {
        error(`\n${gate.summary()}`);
      }
      exit(gate.exitCode);
    },
  };
  return gate;
}
