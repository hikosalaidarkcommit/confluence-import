# AGENTS.md — Working Rules for This Repository

Rules for any automated agent or human contributor changing this codebase.

## Mandatory closed loop

1. **Before** changing code, run `npm ci` once if `package-lock.json` changed.
2. **After every code change**, run the single gate:

   ```bash
   npm run verify
   ```

   `verify` runs `review:gate` (official Obsidian ESLint **zero warnings**), then
   `package` (full Jest suite + typecheck + production build + deterministic zip +
   release verification), then `sbom`. A non-zero exit means the work is not
   done.
3. **The final verifier must independently re-run `npm run verify`** on the
   committed tree — do not trust a report from the change author.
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
