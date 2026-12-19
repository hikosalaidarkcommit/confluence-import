# AGENTS.md — Working Rules for This Repository

Rules for any automated agent or human contributor changing this codebase.

## Mandatory closed loop

1. **Before** changing code, run `npm ci` once if `package-lock.json` changed.
2. **After every code change**, run the single gate:

   ```bash
   npm run verify
   ```

   `verify` (`scripts/verify.mjs`) runs `review:gate` (official Obsidian ESLint
   **zero warnings** plus the `review:sensors` lint-sensor check), then
   `package` (full Jest suite + typecheck + production build + deterministic zip
   + release verification), then `sbom`, then `npm audit --omit=dev`. A non-zero
   exit means the work is not done. It writes machine-readable evidence to
   `artifacts/verify-report.json` (gitignored, regenerated each run).
3. **The final verifier must independently re-run `npm run verify`** on the
   committed tree — do not trust a report from the change author; read
   `artifacts/verify-report.json` for the recorded exit codes.

## Feedback ratchet

- A defect class that **escaped** past the gates (Community Review warning,
  security advisory, user-reported regression) must get a **sensor** before the
  fix ships: a lint fixture under `tests/fixtures/lint-regressions/` registered
  in `scripts/check-lint-sensors.mjs`, a unit test, or a line in
  `docs/FEEDBACK_LOG.md` with a documented exception.
- Every new sensor is logged in [docs/FEEDBACK_LOG.md](docs/FEEDBACK_LOG.md)
  (date, finding, root cause, sensor, repro fixture, rerun result). No silent
  removals of sensors or rules.
4. If a shell is unavailable, mark the task **BLOCKED** and say which gate could
   not be run. Never claim a gate passed without its output.

## No suppressions

- **No `eslint-disable`** (block or line), no `@ts-ignore`, no `@ts-expect-error`,
  no rule turned `off` in `eslint.config.mjs` to hide a finding — unless a
  reviewer explicitly approves it in the change record.
- No `as any` / `as unknown as` to silence type-aware lint rules.
- Fix the code, not the linter. Prefer character-code predicates over
  control-character regex ranges (see `sanitizePathSegment` in
  `src/services/image-importer.ts`).

## Scope discipline

- The plugin is strictly **pull-only**: GET requests only. Never add a remote
  write path (`PUT`/`POST`/`DELETE`, page update, attachment upload).
- Never commit credentials, vault paths, or private page content.
- Images are written only through the Obsidian Vault API into the folder
  resolved by `getNoteImageFolderPath(notePath, useImageAssetFolder)`.

## Versioning

- Bump `manifest.json`, `package.json`, `package-lock.json`, and append to
  `versions.json` together. Never rewrite a published `versions.json` mapping.
- Update the version-locked tests (`docs-integrity`, `plugin-identity`) and the
  README archive name in the same change.

## Reference

- Verification harness details: [docs/VERIFICATION.md](docs/VERIFICATION.md).
