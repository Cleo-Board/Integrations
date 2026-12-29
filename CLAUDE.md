# Integrations

The Cleo Board apps for outside automation tools: Zapier (`zapier/`), Make (`make/`) and n8n (`n8n/`). Each one is a
client of Cleo Board's public API, and nothing else: no app reaches the app's own API,
the MCP server or a database.

- This repo stays apart from Cleoboard-App on purpose: n8n lists a community node only when npm published it with
  provenance from a public repo, and npm makes provenance only from a public repo, so this repo is made public to
  publish and Cleoboard-App never is. Zapier and Make have no such rule but share the contract and the checks here.
- Only an app that runs on somebody else's platform and reaches Cleo Board through the public API alone belongs here.
  The chat app (Slack and Microsoft Teams) stays in Cleoboard-App: it runs inside the API server, acts as every person
  with a linked Slack account or linked Microsoft Teams account, and needs more than the public API publishes.
- `marketplace/` holds two sample marketplace apps for developers to copy: one that works on its own and one with an app
  panel. They are not published anywhere, import nothing outside Node, and are what the help topic *Build a marketplace app*
  in the Cleoboard App git repo shows. `docs/design.md` does not cover them.
- `docs/design.md` is what every app offers and how. An app that differs from it changes the design first.
- `contract/` holds what a Cleo Board server publishes signed out: the OpenAPI document (`openapi-v1.json`) and the
  webhook event catalog (`webhook-events.json`), plus `events.json` written from it. `node scripts/refresh-contract.mjs`
  fetches them from `publicApiAddress` in `contract/source.json` (staging until production is up, then production),
  `--check` says whether they still match, and `--from <address>` reads another server once, such as a local API.
  Nothing here reads the Cleoboard App repo. Every app's tests use `scripts/contract.mjs`, so a call or webhook event
  the public API does not publish fails them. After a refresh, run each app's copy step (`npm run copy-contract` in
  `zapier/`, `npm run generate` in `make/`, `npm run events` in `n8n/`).
- Words: every label, hint, help text, error and comment uses the terms in
  `../Business/Writing style guide/Glossary/` (start at its `INDEX.md`): ticket, ticket key, team, workflow status, custom status, ticket type,
  sub-type, assignee, discussion section, personal access token, webhook event, scope. Sentence case, no long dashes,
  no semicolons in visible text. Each platform's own words (Zap, scenario, workflow, trigger, action, module, node) stay
  as the platform uses them.
- `.github/workflows/checks.yml` runs every app's checks and the contract check on each push, each pull request and
  daily. A new check in an app's `package.json` goes into its job there too. The contract job needs no secret: it reads
  the public API signed out, from `contract/source.json` or the address typed into a run by hand.
- Files are LF. Each app is its own package with its own `npm test`, and runs on Node 22 or later.
- Publishing needs the Cleo Board accounts on each platform, so it is done by a person: see each app's README.
