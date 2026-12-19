// Lint sensor fixture: must keep triggering ESLint core `no-control-regex`.
// Mirrors the 1.0.19 warning that escaped to Community Review (fixed in 1.0.24
// by replacing the regex with a character-code predicate).
export const CONTROL_RANGE = /[\u0000-\u001f]/;

export function hasControlChar(value: string): boolean {
    return CONTROL_RANGE.test(value);
}
