import globals from "globals";
export default [
  { files: ["**/*.js", "**/*.mjs"], languageOptions: { ecmaVersion: 2024, sourceType: "module", globals: { ...globals.node, ...globals.browser, ...globals.serviceworker } },
    rules: { "no-undef": "error", "no-unused-vars": ["warn", { args: "none", caughtErrors: "none", varsIgnorePattern: "^_" }], "no-dupe-keys": "error", "no-unreachable": "error", "no-redeclare": "error", "no-self-assign": "error", "no-self-compare": "error", "no-constant-condition": ["warn", { checkLoops: false }], "no-dupe-else-if": "error", "no-duplicate-case": "error", "use-isnan": "error", "valid-typeof": "error", "no-cond-assign": ["error", "except-parens"], "no-unsafe-negation": "error", "no-fallthrough": "warn", "no-sparse-arrays": "warn", "no-loss-of-precision": "error", "no-useless-escape": "off", "no-empty": "off" } },
];
