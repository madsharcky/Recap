#!/usr/bin/env node
/**
 * Installs (or repairs) the repo's pre-commit hook — the repo's offline
 * guardrails: eslint, the class contract, the unused-COPY-leaf guard, the brand guard, the override-cascade
 * guard, the migration guard, the kit check, the payment-seam guard, the SEO
 * build-output guard — run before every commit.
 * Fast on purpose; the SEO check reads the built output and fails honestly when
 * no build exists — CI re-runs the full lint + build + test.
 *
 * Run with: npm run setup:hooks   (idempotent; safe to re-run)
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// Hooks live in the common dir (shared across worktrees), not the worktree's
// worktree-specific git dir — resolve relative paths against ROOT.
const gitDir = execSync("git rev-parse --git-common-dir", { cwd: ROOT, encoding: "utf8" }).trim();
const commonDir = isAbsolute(gitDir) ? gitDir : resolve(ROOT, gitDir);
const hooks = join(commonDir, "hooks");
const hook = join(hooks, "pre-commit");

const BODY = `#!/bin/sh
# judithskenya pre-commit: refuse direct commits to main, lint + class contract
# + unused-COPY-leaf guard + brand guard + override-cascade guard + migration guard + kit check + payment-seam guard + SEO check (npm run setup:hooks)
cd "$(git rev-parse --show-toplevel)" || exit 1
branch="$(git symbolic-ref --short HEAD 2>/dev/null)"
if [ "$branch" = "main" ] || [ "$branch" = "master" ]; then
  echo "pre-commit: direct commits to $branch are blocked — create a branch and open a PR" >&2
  exit 1
fi
npm run lint && npm run check:classes && npm run check:content-exports && npm run check:brand && npm run check:overrides && npm run check:migrations && npm run check:kit && npm run check:payment-seam && npm run check:seo
`;

mkdirSync(hooks, { recursive: true });
writeFileSync(hook, BODY, { mode: 0o755 });
console.log(`pre-commit hook installed at ${hook}`);
