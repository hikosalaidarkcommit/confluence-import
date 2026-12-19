#!/usr/bin/env node
/**
 * Single verification gate with a machine-readable report.
 *
 * Runs the mandatory steps sequentially and writes
 * `artifacts/verify-report.json` describing every step (command, exit code,
 * duration) plus overall `passed`. The report is written even when a step
 * fails, so the final verifier always has evidence of what ran.
 *
 * Steps (fail-fast, but all completed steps are recorded):
 *   1. npm run review:gate  — official Obsidian ESLint (zero warnings) + lint sensors
 *   2. npm run package      — Jest suite + typecheck + production build + zip + release verify
 *   3. npm run sbom         — CycloneDX SBOM of the production dependency set
 *   4. npm audit --omit=dev — production dependency audit (must report 0 vulnerabilities)
 *
 * Exit code 0 only when every step exits 0.
 */
import { execFileSync, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const REPORT_DIR = path.join(root, "artifacts");
const REPORT_PATH = path.join(REPORT_DIR, "verify-report.json");
const SCHEMA_VERSION = 1;

function git(args) {
    try {
        return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
        return undefined;
    }
}

const isWindows = process.platform === "win32";
const npmCmd = isWindows ? "npm.cmd" : "npm";

/** @type {{ name: string, command: string[], label: string }[]} */
const STEPS = [
    { name: "review:gate", label: "Official Obsidian lint gate + lint sensors", command: [npmCmd, "run", "review:gate"] },
    { name: "package", label: "Tests, typecheck, build, deterministic zip, release verify", command: [npmCmd, "run", "package"] },
    { name: "sbom", label: "CycloneDX SBOM generation", command: [npmCmd, "run", "sbom"] },
    { name: "audit:prod", label: "Production dependency audit", command: [npmCmd, "audit", "--omit=dev"] },
];

/** @type {{ name: string, command: string, exitCode: number|null, durationMs: number, passed: boolean }[]} */
const results = [];

let failed = false;

for (const step of STEPS) {
    const startedAt = Date.now();
    console.log(`\n=== verify: ${step.name} — ${step.label} ===`);
    const run = spawnSync(step.command[0], step.command.slice(1), {
        cwd: root,
        stdio: "inherit",
        shell: isWindows,
    });
    const durationMs = Date.now() - startedAt;
    const exitCode = run.status;
    const passed = exitCode === 0 && !run.error;
    results.push({
        name: step.name,
        command: step.command.join(" "),
        exitCode,
        durationMs,
        passed,
    });
    if (run.error) console.error(`verify step error (${step.name}): ${run.error.message}`);
    if (!passed) {
        failed = true;
        console.error(`\nverify: step "${step.name}" failed (exit ${exitCode ?? "null"}).`);
        break;
    }
    console.log(`verify: step "${step.name}" passed in ${durationMs}ms`);
}

const report = {
    schemaVersion: SCHEMA_VERSION,
    tool: "confluence-import verify",
    timestamp: new Date().toISOString(),
    git: {
        branch: git(["rev-parse", "--abbrev-ref", "HEAD"]) ?? null,
        commit: git(["rev-parse", "HEAD"]) ?? null,
    },
    node: process.version,
    platform: process.platform,
    steps: results,
    passed: !failed && results.length === STEPS.length && results.every(step => step.passed),
};

try {
    fs.mkdirSync(REPORT_DIR, { recursive: true });
    fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + "\n", "utf8");
    console.log(`\nverify report written: ${path.relative(root, REPORT_PATH)}`);
} catch (err) {
    console.error(`verify: could not write report: ${err instanceof Error ? err.message : String(err)}`);
    failed = true;
}

if (report.passed) {
    console.log(`\nVERIFY PASSED (${results.length}/${STEPS.length} steps)`);
    process.exit(0);
}

console.error("\nVERIFY FAILED — see the step output above and artifacts/verify-report.json.");
process.exit(1);
