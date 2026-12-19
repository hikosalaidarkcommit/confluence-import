# Verification Harness

Single source of truth for how this repository is verified. Any change — code,
tests, docs, metadata — is accepted only when the gates below pass on the
committed tree.

## The one command

```bash
npm run verify
```

`verify` chains the whole mandatory harness:

`verify` is `scripts/verify.mjs`. It records every step (command, exit code,
duration) in `artifacts/verify-report.json` — written even on failure — and exits
non-zero if any step fails.

| Step | Command | What it proves |
|---|---|---|
| 1 | `npm run review:gate` → `eslint . --max-warnings=0` + `npm run review:sensors` | Official `eslint-plugin-obsidianmd` recommended config (ESLint core + typescript-eslint type-checked + Obsidian rules) reports **0 errors and 0 warnings**, including `package.json`, `manifest.json`, and `LICENSE`; and every previously-escaped rule still fires on its regression fixture. |
| 2 | `npm run package` | Full Jest suite, `tsc -noEmit` typecheck, esbuild production bundle, deterministic zip of `main.js` + `manifest.json` + `styles.css`, and release verification. |
| 3 | `npm run sbom` | CycloneDX SBOM of the production dependency set; fails closed on local-path leakage. |
| 4 | `npm audit --omit=dev` | Production dependency audit must report 0 vulnerabilities. |

## Command matrix

| Command | Purpose |
|---|---|
| `npm run lint` | ESLint (warnings allowed — developer loop only, never a gate). |
| `npm run lint:fix` | ESLint autofix. |
| `npm run review:gate` | **Required gate**: ESLint with `--max-warnings=0`, then `review:sensors`. |
| `npm run review:sensors` | Lint-sensor regression check: each fixture under `tests/fixtures/lint-regressions/` must still trigger its official rule. |
| `npm test` | Jest unit/integration suite. |
| `npm run build` | `tsc -noEmit` + production esbuild bundle. |
| `npm run test:memory` | Large-page memory check in a cold child process (advisory; machine-calibrated). |
| `npm run package` | Tests + build + deterministic release zip + verification. |
| `npm run verify:release` | Re-verify a produced zip (whitelist, hashes, manifest). |
| `npm run sbom` | Generate CycloneDX SBOM. |
| `npm run verify` | **All mandatory gates in one command** (`scripts/verify.mjs`); writes `artifacts/verify-report.json`. |

## Configuration

- `eslint.config.mjs` loads `eslint-plugin-obsidianmd`'s `recommended` config
  via `defineConfig` + `globalIgnores`. Ignored as non-plugin code:
  `node_modules`, `dist`, `release`, `coverage`, `main.js`,
  `esbuild.config.mjs`, `jest.config.js`, `version-bump.mjs`, `scripts/**`, and
  `tests/**` (covered by Jest, not shipped).
- `parserOptions.projectService.allowDefaultProject: ["eslint.config.*"]` lets
  the config file itself be linted. `src/**` is always linted.
- ESLint must run from the project root so `package.json`, `manifest.json`, and
  `LICENSE` are checked by the plugin's manifest/package rules.
- Toolchain requirements (`eslint-plugin-obsidianmd@0.6.0`): Node
  `^20.19 || ^22.13 || >=24`, ESLint `>=9.19`, `typescript-eslint >=8.35.1`,
  TypeScript `>=4.8.4 <6.1` (this repo uses TypeScript 5.9.3).

## CI and release gates

- `.github/workflows/ci.yml` — `npm ci`, `npm audit --omit=dev`, then
  `npm run verify` on every push and pull request (Node 22). The large-page
  memory job stays separate and advisory.
- `.github/workflows/release.yml` — `npm run review:gate` before tests, and
  `npm run verify` before artifact attestation and `gh release create`. A
  release cannot bypass the lint gate.

## Post-release check (Community Review)

After a release is published:

1. Open the Obsidian Community plugin page for `confluence-import` and read the
   review status/source-code scan results.
2. If the review reports a warning or error, treat it as a defect: reproduce it
   locally as a test in `tests/unit/review-warnings.test.ts` (regex guard) or a
   real behaviour test, then fix the code.
3. Record the outcome (version, date, status) in the workspace notes; do not
   rewrite published `versions.json` mappings.

## Rule-drift response

`eslint-plugin-obsidianmd` and its bundled ESLint/typescript-eslint configs can
change between releases. When a dependency update introduces new findings:

1. Run `npm run review:gate` and read the actual rule output.
2. Fix each finding in source — never suppress. If the rule flags a pattern that
   is genuinely required (e.g. path sanitisation), rewrite it with an explicit
   character-code predicate and add a unit test pinning the behavior.
3. Only pin a previous plugin version if a new rule version is itself broken;
   record the reason in `CHANGELOG.md`.
4. Re-run `npm run verify` and commit the toolchain bump together with the
   source fixes.

## Lint sensors and the feedback ratchet

- `tests/fixtures/lint-regressions/` holds deliberately-bad snippets (one per
  escaped rule) that are **not** linted by `eslint .` (`tests/**` is ignored).
- `scripts/check-lint-sensors.mjs` lints each fixture with the real config using
  `--no-ignore --no-warn-ignored --format json` and **fails** unless the expected
  rule ID (`no-control-regex`, `no-useless-escape`, …) is reported. This turns a
  silent rule/config regression into a red gate.
- If `allowDefaultProject` must cover new fixtures, add only the fixture glob
  pattern in `eslint.config.mjs` — never the fixture to the production lint set.
- The ratchet policy, log, and runbook live in
  [FEEDBACK_LOG.md](FEEDBACK_LOG.md). New escaped failure classes must add a
  sensor and a log row before shipping.

## Machine-readable evidence

`npm run verify` writes `artifacts/verify-report.json` (gitignored, regenerated
each run) with `schemaVersion`, `timestamp`, `git.branch`, `git.commit`, `node`,
`platform`, per-step `{ name, command, exitCode, durationMs, passed }`, and
overall `passed`. The final verifier reads this file after independently
rerunning the gate; CI and the release workflow upload it as a build artifact.
