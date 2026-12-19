// Lint sensor fixture: must keep triggering ESLint core `no-useless-escape`.
// Mirrors the 1.0.19 warning that escaped to Community Review (fixed in 1.0.24
// by removing the unnecessary backslash).
export const BRACKET_ESCAPE = /[\[]/;

export function stripBracket(value: string): string {
    return value.replace(BRACKET_ESCAPE, '');
}
