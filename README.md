# Cleo Board integrations

Apps that let Zapier, Make and n8n start automations from Cleo Board's webhook events and change tickets through the
public API.

| Folder | Platform | Built with | Test |
|---|---|---|---|
| `zapier/` | Zapier | Zapier Platform CLI (`zapier-platform-core`) | `cd zapier && npm test` |
| `make/` | Make | Custom app definitions (IML JSON) | `cd make && npm test` |
| `n8n/` | n8n | Community node package (`n8n-nodes-cleoboard`) | `cd n8n && npm test` |
| `marketplace/` | Two sample marketplace apps to copy from | Node alone, no packages | `cd marketplace && npm test` |

What each app offers, and why, is in [docs/design.md](docs/design.md). `contract/` holds the public API document and the
webhook event catalog the apps are checked against, fetched signed out from the Cleo Board server named in
`contract/source.json` (`node scripts/refresh-contract.mjs`, and `--check` to compare).

People connect with Sign in with Cleo Board (OAuth), or on Make and n8n also with a personal access token made on
Connected AI apps in Cleo Board, holding the Read, Write and Webhooks scopes. Both ask for the public API address, which
is not the address people open Cleo Board at. The OAuth clients are built into every Cleo Board server
(`cleoboard-zapier`, `cleoboard-make`, `cleoboard-n8n`), so nothing is registered.

Ready-made flows for each platform are in [docs/templates.md](docs/templates.md) and `n8n/templates/`.

## Checks

`.github/workflows/checks.yml` runs on every push to `main`, every pull request and once a day at 06:23 UTC:

| Job | What it runs |
|---|---|
| Zapier | `npm ci`, the contract copy check, `npm test`, `npm run validate` |
| Make | `npm ci`, `npm run generate:check`, `npm test` |
| n8n | `npm ci`, `npm run events:check`, `npm run lint`, `npm test`, `npm run build` |
| Contract matches the public API | `node scripts/refresh-contract.mjs --check` against the server in `contract/source.json`, or the address given when it is run by hand |

The contract job is what notices a deploy that changed the public API or the webhook events, so it fails until somebody
runs `node scripts/refresh-contract.mjs` here, updates the apps and pushes. It reads
`/api/public/v1/openapi.json` and `/api/public/v1/webhook-events.json` signed out, as any tool does, so it needs no
secret and never reads the Cleoboard App repo.

`.github/workflows/publish-n8n.yml` publishes the n8n package to npm. It starts when `npm run release` in `n8n/` pushes a
tag such as `n8n-0.2.0`, and runs in the GitHub environment `npm`. Each app's README says how its platform is published.

### Which server the contract comes from

`contract/source.json` names it:

```json
{
  "publicApiAddress": "https://api.staging.cleoboard.com"
}
```

It is staging until production is up. Then change it to production's public API address, run
`node scripts/refresh-contract.mjs`, and push both. To check against another server once without changing the file,
run `node scripts/refresh-contract.mjs --check --from <address>`, or run the Checks workflow by hand from the Actions tab
with its public API address filled in. A local API in memory mode works too, such as `--from http://localhost:8081` (`Api.Local.Memory`'s plain http address).

## Setup guides

Setup guides for the people who connect each app: [Zapier](docs/zapier-setup.html), [Make](docs/make-setup.html) and
[n8n](docs/n8n-setup.html). Each page is one standalone HTML file with no scripts.

## Licence

The n8n package in `n8n/` is under the [MIT licence](n8n/LICENSE), which n8n asks of a community node. Make's editor
schemas in `make/test/schemas/` are Make's, under [their own MIT licence](make/test/schemas/LICENSE.md). Everything else
here is public to read, with all rights reserved by Cleo Board: no licence is given to copy, change or share it beyond
what GitHub's terms allow.
