# Integrations

The Cleo Board apps for outside automation tools: Zapier (`zapier/`), Make (`make/`) and n8n (`n8n/`). Each one is a
client of the public API in the Cleoboard App repo beside this one, and nothing else: no app reaches the app's own API,
the MCP server or a database.

- `docs/design.md` is what every app offers and how. An app that differs from it changes the design first.
- `contract/` holds copies of the public API's OpenAPI document and the webhook event catalog. Refresh them with
  `node scripts/refresh-contract.mjs` after the public API or the webhook events change, and check them with
  `--check`. Every app's tests use `scripts/contract.mjs`, so a call or webhook event the public API does not publish
  fails them.
- Words: every label, hint, help text, error and comment uses the terms in
  `../Business/Writing style guide/GLOSSARY.md`: ticket, ticket key, team, workflow status, custom status, ticket type,
  sub-type, assignee, discussion section, personal access token, webhook event, scope. Sentence case, no long dashes,
  no semicolons in visible text. Each platform's own words (Zap, scenario, workflow, trigger, action, module, node) stay
  as the platform uses them.
- `.github/workflows/checks.yml` runs every app's checks and the contract check on each push, each pull request and
  daily. A new check in an app's `package.json` goes into its job there too. The contract job reads Cleoboard-App with
  the `CLEOBOARD_APP_READ_TOKEN` secret (README.md, Checks).
- Files are LF. Each app is its own package with its own `npm test`, and runs on Node 22 or later.
- Publishing needs the Cleo Board accounts on each platform, so it is done by a person: see each app's README.
