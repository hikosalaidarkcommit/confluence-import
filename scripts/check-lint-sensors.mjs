#!/usr/bin/env node
/**
 * Lint sensor regression checker.
 *
 * Each official ESLint rule that once escaped to Community Review gets a
 * deliberately-bad fixture under tests/fixtures/lint-regressions/. This script
 * lints those fixtures with the project's real ESLint config (bypassing the
 * global ignores with --no-ignore) and FAILS unless every expected rule ID is
 * still reported. If an upstream config update ever drops a rule, the sensor
 * turns red instead of the warning silently escaping again.
 *
 * Fixtures are intentionally excluded from `eslint .` (tests/** is ignored), so
 * they never pollute the production lint gate.
 */
import { execFileSync } from "node:child_process";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const eslintBin = path.join(root, "node_modules", "eslint", "bin", "eslint.js");

/** @type {{ fixture: string, rule: string, note: string }[]} */
const SENSORS = [
    {
        fixture: "tests/fixtures/lint-regressions/no-control-regex.ts",
        rule: "no-control-regex",
        note: "control-character regex range must stay rejected",
    },
    {
        fixture: "tests/fixtures/lint-regressions/no-useless-escape.ts",
        rule: "no-useless-escape",
        note: "unnecessary regex escape must stay rejected",
    },
];

/**
 * Lint one fixture and return the rule IDs reported for it.
 * ESLint exits 1 when it reports errors, so a non-zero exit is expected.
 */
function lintFixture(fixture) {
    const args = [
        eslintBin,
        "--no-ignore",
        "--no-warn-ignored",
        "--format",
        "json",
        fixture,
    ];
    let stdout;
    try {
        stdout = execFileSync(process.execPath, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    } catch (err) {
        // Lint findings make ESLint exit 1 but still print the JSON report.
        if (err && typeof err.stdout === "string" && err.stdout.trim().startsWith("[")) {
            stdout = err.stdout;
        } else {
            const detail = err && err.stderr ? String(err.stderr).trim().slice(0, 800) : String(err);
            throw new Error(`ESLint failed to run for ${fixture}: ${detail}`);
        }
    }
    const report = JSON.parse(stdout);
    const ruleIds = new Set();
    for (const file of report) {
        for (const msg of file.messages ?? []) {
            if (msg.ruleId) ruleIds.add(msg.ruleId);
        }
    }
    return ruleIds;
}

let failed = 0;

for (const sensor of SENSORS) {
    let ruleIds;
    try {
        ruleIds = lintFixture(sensor.fixture);
    } catch (err) {
        failed++;
        console.error(`FAIL  ${sensor.fixture}`);
        console.error(`      ${err instanceof Error ? err.message : String(err)}`);
        continue;
    }

    if (ruleIds.has(sensor.rule)) {
        console.log(`PASS  ${sensor.rule} still fires on ${sensor.fixture} (${sensor.note})`);
    } else {
        failed++;
        const seen = ruleIds.size > 0 ? [...ruleIds].join(", ") : "(no rules reported)";
        console.error(`FAIL  ${sensor.rule} did NOT fire on ${sensor.fixture}`);
        console.error(`      reported rules: ${seen}`);
        console.error("      The official config or rule set changed — update the sensor or restore the rule.");
    }
}

if (failed > 0) {
    console.error(`\nLINT SENSOR CHECK FAILED: ${failed} of ${SENSORS.length} sensor(s) did not trigger.`);
    process.exit(1);
}

console.log(`\nLINT SENSOR CHECK OK: ${SENSORS.length}/${SENSORS.length} official rules still fire.`);
