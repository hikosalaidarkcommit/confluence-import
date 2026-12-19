import { defineConfig, globalIgnores } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";

export default defineConfig([
    // Build output, packaged releases, and Node tooling are not plugin code.
    globalIgnores([
        "node_modules",
        "dist",
        "release",
        "coverage",
        "main.js",
        "esbuild.config.mjs",
        "jest.config.js",
        "version-bump.mjs",
        "scripts/**",
        // Tests, mocks, and fixtures are not shipped plugin code; they are
        // covered by the Jest suite instead.
        "tests/**",
    ]),
    ...obsidianmd.configs.recommended,
    {
        languageOptions: {
            parserOptions: {
                projectService: {
                    allowDefaultProject: [
                        "eslint.config.*",
                        "tests/fixtures/lint-regressions/*.ts",
                    ],
                },
            },
        },
    },
]);
