import globals from "globals";
const rules = { "no-undef": "error", "no-unused-vars": ["warn", { args: "none", caughtErrors: "none", varsIgnorePattern: "^_" }], "no-dupe-keys": "error", "no-unreachable": "error", "no-redeclare": "error", "no-self-assign": "error", "no-self-compare": "error", "no-constant-condition": ["warn", { checkLoops: false }], "no-dupe-else-if": "error", "no-duplicate-case": "error", "use-isnan": "error", "valid-typeof": "error", "no-cond-assign": ["error", "except-parens"], "no-unsafe-negation": "error", "no-fallthrough": "warn", "no-sparse-arrays": "warn", "no-loss-of-precision": "error", "no-useless-escape": "off", "no-empty": "off" };
const all = { ...globals.node, ...globals.browser, ...globals.serviceworker };
// 0.370.117 (the code audit of 12/24: 47% of the lines were never linted, the bridge among them): the bridge runs inside
// NBA Live and uses NBA Live's own names, which a linter sees as undefined (why 0.195.0 left it out). They are declared
// here instead, so a name that is NOT one of them is caught. Fourteen are named on docs/NBA-LIVE.md; activeDateYMD (the
// bridge reads NBA Live's date through it) is not. The bridge wraps two of them (it assigns runAlertChecks and
// fireStory), so those two are writable.
const NBA_LIVE = { GAMES: "readonly", ALERT_STORIES: "readonly", MILESTONE_LADDERS: "readonly", NBA_COMBO_RECORDS: "readonly", NBA_TEAM_QUARTER_PTS: "readonly", NBA_SITUATIONAL_RECORDS: "readonly",
  activeDateYMD: "readonly", isPlayoffSlate: "readonly", teamOfficialTotal: "readonly", computeOnCourt: "readonly", playToAbsT: "readonly", fmtAlertStatLine: "readonly",
  endStory: "readonly", runAlertChecks: "writable", fireStory: "writable" };
export default [
  { files: ["**/*.js", "**/*.mjs"], languageOptions: { ecmaVersion: 2024, sourceType: "module", globals: all }, rules },
  // plain scripts a page loads with <script src> (site/stretch.js is a module and keeps the block above)
  { files: ["docs/site/*.js"], ignores: ["docs/site/stretch.js"], languageOptions: { ecmaVersion: 2024, sourceType: "script", globals: all } },
  { files: ["docs/bridge/*.js"], languageOptions: { ecmaVersion: 2024, sourceType: "script", globals: { ...globals.browser, ...NBA_LIVE } } },
];
