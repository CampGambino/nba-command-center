# Lint (0.195.0)

The audit of 11/29 linted every script and page for names that aren't defined, values never used, duplicate keys and
unreachable code. ESLint isn't a dependency of the site (the build doesn't need it), so it runs from a folder of its own,
with these two configs copied in beside it (ES modules find `globals` and the html plugin only next to the config):

    mkdir -p /tmp/lint && cd /tmp/lint && npm init -y && npm i eslint@9 globals@15 eslint-plugin-html@8
    cp <repo>/tools/lint/*.mjs /tmp/lint/
    cd <repo>
    /tmp/lint/node_modules/.bin/eslint -c /tmp/lint/eslint.config.mjs --no-config-lookup src scripts cloudflare docs/lib
    /tmp/lint/node_modules/.bin/eslint -c /tmp/lint/eslint.html.mjs --no-config-lookup docs/*.html

Both came back clean on 11/29. docs/bridge/cc-bridge.js is left out: it runs inside NBA Live and uses NBA Live's own
functions (GAMES, fmtAlertStatLine, ALERT_STORIES …), which a linter sees as undefined.
