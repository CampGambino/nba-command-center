# Lint (0.195.0)

The audit of 11/29 linted every script and page for names that aren't defined, values never used, duplicate keys and
unreachable code. ESLint isn't a dependency of the site (the build doesn't need it), so it runs from a folder of its own,
with these two configs copied in beside it (ES modules find `globals` and the html plugin only next to the config):

    mkdir -p /tmp/lint && cd /tmp/lint && npm init -y && npm i eslint@9 globals@15 eslint-plugin-html@8
    cp <repo>/tools/lint/*.mjs /tmp/lint/
    cd <repo>
    /tmp/lint/node_modules/.bin/eslint -c /tmp/lint/eslint.config.mjs --no-config-lookup src scripts cloudflare docs/lib
    /tmp/lint/node_modules/.bin/eslint -c /tmp/lint/eslint.html.mjs --no-config-lookup docs/*.html

Both came back clean on 11/29. Until 0.370.117 docs/bridge/cc-bridge.js was left out, because it runs inside NBA Live and
uses NBA Live's own functions (GAMES, fmtAlertStatLine, ALERT_STORIES …), which a linter sees as undefined.

**0.370.117 (the code audit of 12/24):** `tools/ship.mjs` lints every code file: `src`, `scripts`, `cloudflare`, `docs/lib`,
`docs/site`, Game Flow, the bridge, `tools` and `tests`, then the pages. NBA Live's fifteen names are declared for the
bridge in `eslint.config.mjs`, so any other undefined name there is an error. Warnings count: `baseline.json` holds the
most each run may have (132 for the code, 0 for the pages on 12/24). Clear some, lower the number; never raise it.
