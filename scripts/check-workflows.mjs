#!/usr/bin/env node
/**
 * Workflow check — guards the GitHub Actions workflows against the failure mode
 * that a parse-free edit can introduce silently: an invalid YAML file or a bash
 * run block that dies at runtime instead of at review time.
 *
 * For every workflow file in .github/workflows/*.yml it:
 *   1. parses the file as YAML (a typo in indentation/quoting is a file-level failure),
 *   2. walks every job step's `run:` block (jobs.<id>.steps[].run), and
 *   3. runs `bash -n` (syntax check only — nothing is executed) on each block.
 *
 * Both fail loudly with the file + step named. Fail = non-zero exit.
 */
import { readdir, readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load } from "js-yaml";
import { checkGate } from "./check-gate.mjs";

const gate = checkGate("check-workflows");
const { ok, fail } = gate;

const ROOT = new URL("../", import.meta.url).pathname;
const WORKFLOWS = join(ROOT, ".github", "workflows");

// Collect every run: block from every job step in a parsed workflow file.
function collectRunBlocks(doc, fileLabel) {
  const blocks = [];
  const jobs = doc?.jobs;
  if (!jobs || typeof jobs !== "object") return blocks;
  for (const [jobId, job] of Object.entries(jobs)) {
    if (!job || typeof job !== "object") continue;
    if (!Array.isArray(job.steps)) continue;
    for (const step of job.steps) {
      if (step?.run) {
        blocks.push({
          label: `${fileLabel} / jobs.${jobId}` + (step.name ? ` / ${step.name}` : ""),
          script: step.run,
        });
      }
    }
  }
  return blocks;
}

const files = (await readdir(WORKFLOWS)).filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"));
if (files.length === 0) {
  fail(`no workflow files in .github/workflows/`);
  gate.finish();
}

const tmp = await mkdtemp(join(tmpdir(), "check-workflows-"));
try {
  for (const file of files) {
    const path = join(WORKFLOWS, file);
    const label = `.github/workflows/${file}`;
    let doc;
    try {
      doc = load(await readFile(path, "utf8"));
    } catch (err) {
      fail(`${label}: YAML parse failed — ${err.message}`);
      continue;
    }

    const blocks = collectRunBlocks(doc, label);
    if (blocks.length === 0) {
      ok(`${label}: no run blocks (parses clean)`);
      continue;
    }

    for (const [i, block] of blocks.entries()) {
      const scriptPath = join(tmp, `run-${i}.sh`);
      await writeFile(scriptPath, block.script, "utf8");
      try {
        execFileSync("bash", ["--noprofile", "--norc", "-n", scriptPath], { stdio: ["ignore", "pipe", "pipe"] });
        ok(`${block.label}: bash syntax OK`);
      } catch (err) {
        const stderr = err?.stderr ? err.stderr.toString().trim() : err.message;
        fail(`${block.label}: bash syntax error — ${stderr}`);
      }
    }
  }
} finally {
  await rm(tmp, { recursive: true, force: true }).catch(() => {});
}

gate.finish(`\nAll workflow files parse and their bash blocks are syntactically valid.`);
