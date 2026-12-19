# Cleo Board integrations

Apps that let Zapier, Make and n8n start automations from Cleo Board's webhook events and change tickets through the
public API.

| Folder | Platform | Built with | Test |
|---|---|---|---|
| `zapier/` | Zapier | Zapier Platform CLI (`zapier-platform-core`) | `cd zapier && npm test` |
| `make/` | Make | Custom app definitions (IML JSON) | `cd make && npm test` |
| `n8n/` | n8n | Community node package (`n8n-nodes-cleoboard`) | `cd n8n && npm test` |

What each app offers, and why, is in [docs/design.md](docs/design.md). `contract/` holds the copies of the public API
document and the webhook event catalog the apps are checked against (`node scripts/refresh-contract.mjs --check`).

People connect with Sign in with Cleo Board (OAuth), or on Make and n8n also with a personal access token made on
Connected AI apps in Cleo Board, holding the Read, Write and Webhooks scopes. Both ask for the public API address, which
is not the address people open Cleo Board at. The OAuth clients are built into every Cleo Board server
(`cleoboard-zapier`, `cleoboard-make`, `cleoboard-n8n`), so nothing is registered.

Setup guides for the people who connect each app: [Zapier](docs/zapier-setup.html), [Make](docs/make-setup.html) and
[n8n](docs/n8n-setup.html). Each page is one standalone HTML file with no scripts.
