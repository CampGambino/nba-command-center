import globals from "globals"; import html from "eslint-plugin-html";
export default [{ files: ["**/*.html"], plugins: { html }, languageOptions: { ecmaVersion: 2024, sourceType: "module", globals: { ...globals.browser } },
  rules: { "no-undef": "error", "no-unused-vars": ["warn", { args: "none", caughtErrors: "none", varsIgnorePattern: "^_" }], "no-dupe-keys": "error", "no-unreachable": "error", "no-redeclare": "error", "no-self-compare": "error", "no-dupe-else-if": "error", "no-duplicate-case": "error", "use-isnan": "error", "no-cond-assign": ["error", "except-parens"] } }];
