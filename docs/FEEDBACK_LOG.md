# Feedback Log — Verification Ratchet

This is the **ratchet log** for verification-sensor changes in this repository.
Every time a defect class *escapes* past the local gates to an external review
(Official Obsidian Community Review, a security advisory, or a user-reported
regression), the fix must also add a **sensor** — a lint rule, a regression
fixture, or a test — so that the same failure class can never silently pass
again.

A ratchet only turns one way: sensors are added or tightened, never removed
without a documented exception below.

## Log

| Date | Escape / finding | Root cause | Sensor / guide added | Repro fixture | Rerun / result |
|---|---|---|---|---|---|
| 2026-12-20 | Official Community Review warnings escaped in 1.0.22/1.0.23: `no-control-regex` and `no-useless-escape` in `src/services/image-importer.ts` | No official lint gate existed locally — only a hand-written regex test in `tests/unit/review-warnings.test.ts`, which did not run ESLint core rules. The control-character range and a redundant `\[` escape shipped unnoticed. | Added official `eslint-plugin-obsidianmd@0.6.0` recommended config (`eslint.config.mjs`), the `review:gate` gate (`eslint . --max-warnings=0`), real source fixes (`sanitizePathSegment` alternative for the control range, unnecessary escape removed), and `review:sensors` regression fixtures under `tests/fixtures/lint-regressions/` (`no-control-regex.ts`, `no-useless-escape.ts`) plus `scripts/check-lint-sensors.mjs`. | `tests/fixtures/lint-regressions/no-control-regex.ts`, `tests/fixtures/lint-regressions/no-useless-escape.ts` | `npm run verify` passed locally; v1.0.24 Community Review reported **0 Error / 0 Warning / 0 Recommendation**. |
| 2026-12-20 | Image download failures on self-hosted Confluence Server (no top-level `version` on `/child/attachment`) | Assumed only Cloud response shape. | Behaviour test `tests/unit/confluence-client.test.ts` (expand=version + `_links.download` fallback) | `tests/unit/confluence-client.test.ts` | `npm test` green; live page downloaded 5/5 images. |

## Runbook — adding a new sensor

1. **Identify the rule.** Note the exact rule ID reported by ESLint / the review
   (e.g. `no-control-regex`, `@typescript-eslint/no-unnecessary-type-assertion`,
   `obsidianmd/hardcoded-config-path`).
2. **Add a fixture.** Create a deliberately-bad BUT syntactically valid source
   snippet under `tests/fixtures/lint-regressions/<rule>.ts` that should trigger
   that rule. Keep it minimal and add a comment naming the rule.
3. **Register the sensor.** Add `{ fixture, rule, note }` to the `SENSORS` array
   in `scripts/check-lint-sensors.mjs`. If the fixture is outside the
   `allowDefaultProject` patterns, extend that list in `eslint.config.mjs` (the
   fixture must never be added to the production lint set — `tests/**` stays
   ignored).
4. **Ensure the rule is enabled.** Confirm the official recommended config still
   enables the rule; do not add a local `off` override.
5. **Run the sensor.** `npm run review:sensors` must print PASS for the new
   rule. Then run `npm run review:gate` (which includes it).
6. **Update this log.** Add a row to the table above with the date, the
   escape/finding, root cause, the sensor added, the repro fixture, and the
   rerun result.
7. **Rerun the affected release case.** Re-run `npm run verify`, and if the
   escape came from a shipped release, confirm the next release/Community
   Review is clean.

### Sanity check (sensor actually catches a regression)

Temporarily replace a fixture's body with something that no longer triggers the
rule and run `npm run review:sensors` — it must exit 1 naming the missing rule.
Restore the fixture afterwards.

## Exceptions

If a sensor must be removed or a rule disabled, record it here with the date,
the rule, why it cannot be enforced, and who approved it. No silent removals.
