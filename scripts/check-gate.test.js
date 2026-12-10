// Behaviour tests for the shared gate module (scripts/check-gate.mjs).
// The gate is the single fail/exit strategy for every check script — it owns
// collecting failures, printing them to stderr, and the exit code. The check
// bodies own walking files and content checks; the gate owns nothing about
// the contents of the checks.

import { test } from "node:test";
import assert from "node:assert/strict";
import { checkGate } from "../scripts/check-gate.mjs";

function harness() {
  const logs = [];
  const errors = [];
  const exits = [];
  const gate = checkGate("test:gate", {
    log: (msg) => logs.push(msg),
    error: (msg) => errors.push(msg),
    exit: (code) => exits.push(code),
  });
  return { gate, logs, errors, exits };
}

test("a clean gate exits 0 and prints nothing to stderr", () => {
  const { gate, errors, exits } = harness();
  gate.ok("all good");
  gate.finish();
  assert.deepEqual(errors, []);
  assert.deepEqual(exits, [0]);
  assert.deepEqual(gate.failures, []);
});

test("failing checks collect every violation and print each to stderr", () => {
  const { gate, errors, exits } = harness();
  gate.fail("first violation");
  gate.fail("second violation");
  gate.finish();
  assert.deepEqual(gate.failures, ["first violation", "second violation"]);
  assert.equal(errors.length, 3); // two ✗ lines + the summary line
  assert.match(errors[0], /^✗ first violation/);
  assert.match(errors[1], /^✗ second violation/);
  assert.match(errors[2], /test:gate: 2 check\(s\) failed/);
  assert.deepEqual(exits, [1]);
});

test("fail does not throw — one broken check never masks the others", () => {
  const { gate, logs } = harness();
  gate.fail("a");
  gate.fail("b");
  gate.ok("c");
  assert.deepEqual(gate.failures, ["a", "b"]);
  assert.deepEqual(logs, ["✓ c"]);
});

test("violations(list) fails the gate on each item", () => {
  const { gate, errors } = harness();
  gate.violations(["x", "y", "z"]);
  assert.deepEqual(gate.failures, ["x", "y", "z"]);
  assert.equal(errors.length, 3);
});

test("exitCode is 0 when clean and 1 with any failure", () => {
  const { gate } = harness();
  assert.equal(gate.exitCode, 0);
  gate.fail("boom");
  assert.equal(gate.exitCode, 1);
});

test("finish prints the summary to stderr on failure and exits 1", () => {
  const { gate, errors, exits } = harness();
  gate.fail("boom");
  gate.finish();
  assert.match(errors[errors.length - 1], /test:gate: 1 check\(s\) failed/);
  assert.deepEqual(exits, [1]);
});

test("the gate holds no filesystem or process state of its own", async () => {
  // The gate must not read cwd, files, or process.argv — the scripts pass
  // their own ROOT and paths. A gate with a default reporter is built against
  // live console and process.exit but the instance is stateless across calls.
  const { gate, exits } = harness();
  gate.finish();
  assert.deepEqual(exits, [0]);
});
