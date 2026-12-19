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

## Checks

`.github/workflows/checks.yml` runs on every push to `main`, every pull request and once a day at 06:23 UTC:

| Job | What it runs |
|---|---|
| Zapier | `npm ci`, the contract copy check, `npm test`, `npm run validate` |
| Make | `npm ci`, `npm run generate:check`, `npm test` |
| n8n | `npm ci`, `npm run events:check`, `npm run lint`, `npm test`, `npm run build` |
| Contract matches Cleoboard App | `node scripts/refresh-contract.mjs --check` against Cleoboard-App's `main`, or the ref given when it is run by hand |

The contract job is what notices a public API or webhook event change in Cleoboard App, so it fails until somebody runs
`node scripts/refresh-contract.mjs` here, updates the apps and pushes. It reads Cleoboard-App with the
`CLEOBOARD_APP_READ_TOKEN` secret, because the Cleo-Board organisation has deploy keys switched off. When the token
expires the job fails with "Repository not found". To make a new one:

1. Open [new fine-grained token](https://github.com/settings/personal-access-tokens/new). Name it
   `Integrations contract check`, set the resource owner to Cleo-Board and the expiry to a year at most.
2. Under Repository access choose Only select repositories, and pick Cleoboard-App.
3. Under Permissions, Repository permissions, set Contents to Read-only, then generate it. An organisation owner
   approves it if the organisation asks for approval.
4. Paste it into [the CLEOBOARD_APP_READ_TOKEN secret](https://github.com/Cleo-Board/Integrations/settings/secrets/actions),
   or run `gh secret set CLEOBOARD_APP_READ_TOKEN -R Cleo-Board/Integrations` in a terminal and paste it there.
5. Run the Checks workflow by hand from the Actions tab.

## Setup guides

Setup guides for the people who connect each app: [Zapier](docs/zapier-setup.html), [Make](docs/make-setup.html) and
[n8n](docs/n8n-setup.html). Each page is one standalone HTML file with no scripts.
