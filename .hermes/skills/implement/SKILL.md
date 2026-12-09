---
name: implement
description: "Implement a piece of work based on a spec or set of tickets."
disable-model-invocation: true
---

Implement the work described by the user in the spec or tickets.

If the user passes a ticket reference, fetch it from the issue tracker and state its title before starting. If the reference is ambiguous, ask.

Call the Skill tool with "tdd" before writing any test, and follow it at the pre-agreed seams. The seams are the surfaces the issue touches, agreed before the first failing test: for admin-SPA/static-file changes (public/admin/, public/_headers, scripts/admin-export.mjs, scripts/smoke.mjs) the seam is the check:admin/smoke assertion; for worker/API changes the seam is the test in worker/test/. Do not write an assertion until the seam is named and the tdd loop (red before green, one slice at a time) is in force. A hybrid (worker + SPA) names both seams up front.

Run typechecking regularly, single test files regularly, and the full test suite once at the end.

When an issue offers both a substantive fix and an escape hatch (e.g. an eslint-disable with a reason), take the substantive fix — or ask the user which they want. Suppression is for when the fix is genuinely impossible (e.g. a rule that forbids a pattern the site needs), never as the easier path.

When a guard fails (lint, a check, a hook, a CI step), diagnose the root cause before adjusting the guard: read the thing the guard points at (a package.json script it names, the test target, the artifact under check) before editing it. Dropping or weakening the guard is only valid when the target genuinely doesn't exist — and it is a decision to surface to the user with the diagnosis attached, not a workaround. The substantive fix is usually in the repo, not in the hook.

Close an issue only after verifying every acceptance criterion end-to-end, not on a single green check. If the issue contains multiple acceptable paths and the user hasn't chosen, ask before committing or closing.

If the task wires a check into CI or a workflow, load the `ci-check-verification` skill first — break what the check guards, run the full check locally, confirm it fails non-zero, restore, confirm green, then document where it runs, what it needs, and how to re-run locally. Never read a command's exit code through a pipe (`cmd | tail` reports tail's code); capture without the pipe or read `${PIPESTATUS[0]}`.

Edit through the edit tools — patch for a targeted change, write_file for a full rewrite or new file. Never transform a file through a shell heredoc — it silently corrupts intermediate files and forces a second pass to clean up. Never reshape a multi-line file via execute_code string manipulation (join/replace/collapse) either — escape sequences silently collapse newlines and nothing fails until a later read or test. Re-read the file (or the current page of it) before patching, and never build an old_string from redacted read output (`***`) — check the real bytes first. After any patch that reports a non-exact match (block_anchor), read the landed diff before continuing — a fuzzy match can rewrite an assertion; treat one mangling a test/auth/crypto file as a hard stop, and never weaken or widen a security assertion.

Before committing, run the linter and clear its warnings too — unused vars shipped in the first commit once (2026-12-01) and only surfaced via the pre-commit hook's output, not a failure.

Once done, call the Skill tool with "code-review" to review the work.

Commit your work to the current branch.
