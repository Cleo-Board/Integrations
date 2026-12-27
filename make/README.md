# Cleo Board for Make

The Cleo Board custom app for [Make](https://www.make.com): instant triggers on Cleo Board webhook events, and modules
that create, update, move, comment on and find tickets, add sub tickets, report repository
deployments, and find people and teams. It calls the public API and nothing else, as `../docs/design.md` sets out.
`src/README.md` is the readme Make shows people who use the app.

## What it offers

- **Two connections**, and every module, webhook and RPC takes either: **Sign in with Cleo Board** (OAuth 2.0 with
  S256 PKCE, the connection offered first) and **Personal access token** (the alternative connection). Both ask first
  for the public API address, such as `https://api.staging.cleoboard.com`, and drop a trailing slash and a trailing
  `/api/public/v1`, so the address the Information Center shows can be pasted as it is. Both are tested with
  `GET /me` and named `{name} at {companyName}`.
- **Instant triggers**, each with its own webhook: Watch new tickets, Watch ticket workflow status changes, Watch new
  comments, and one for each event family (Watch tickets, comments, projects, portfolios, releases, decision logs,
  approval proposals, Work Exchange, dependencies and products). Switching one on calls `POST /webhooks` and keeps the
  webhook's id. Switching it off calls `DELETE /webhooks/{id}`. Every bundle is the webhook event whole, and `ping` is
  dropped.
- **Actions**: Get a ticket, Create a ticket, Update a ticket, Move a ticket, Add a comment, Add a sub ticket and
  Report a repository deployment.
  **Searches**: Search tickets, Search people (by email, which needs View accounts in Cleo Board) and Search teams.
- **Make an API call**, the universal module: any call in the public API, typed as a path such as `/api/public/v1/teams`.
  The path always follows the public API address, so the connection's token goes to no other server.
- **RPCs** behind the lists: teams, projects and people, a new ticket's custom fields, a ticket's custom fields, and
  the sample of a webhook event.

## The files

```
make/
  scripts/generate.mjs   writes the generated half of src/ from contract/
  src/                   the app, in the layout of Make's VS Code extension (Make Apps Editor)
    makecomapp.json      every component and code file, and the origin it deploys to
    general/             base: address, bearer header (access token or personal access token), errors
    connections/         sign-in: Sign in with Cleo Board, personal-access-token: the alternative connection
    webhooks/            one per trigger: parameters, attach, detach, receiver
    modules/             the triggers, actions and searches, and groups.json
    rpcs/                the lists and the sample
    README.md            the readme shown in Make
  test/                  npm test, with the editor's JSON schemas in test/schemas
```

The generator writes `makecomapp.json`, `modules/groups.json`, every webhook, every trigger module, and each action's
interface and samples. The connections, base, RPCs and the actions' parameters and communication are written by hand.
`scripts/generate.mjs` holds the trigger and action lists, the event families from `contract/events.json` (leaving out
`publicApi: false`), and the trigger interfaces, built from the catalog's samples and schema.

```
npm install
npm run generate          # after contract/ changes, or after changing the lists in scripts/generate.mjs
npm test
```

`npm test` checks, without Make:

- Every file parses as JSON with comments, is LF with no byte order mark, and is named in `makecomapp.json`.
- The generated files are what the generator writes now.
- `makecomapp.json` and every code file against the JSON schemas the Make Apps Editor uses, copied into
  `test/schemas` from the extension's repository (MIT).
- Every call is in `contract/openapi-v1.json` (`hasCall`), with only the query parameters it takes, and every body
  field is in the call's request schema with every required one sent.
- Every webhook event offered is in `contract/events.json` with `publicApi: true`, and every trigger and action in
  `docs/design.md` is here with its webhook events, choices and labels.
- The words: no issue, task, state, stage, sprint or user, no long dashes or semicolons, labels in sentence case.
- Every trigger's switch on, switch off (twice), sample and receive, every RPC and every action, run once with each
  connection against a stand-in Cleo Board (`test/harness/mock-cleo-board.mjs`) that refuses any call, query or body
  the contract does not describe and checks every answer it gives against the contract. A small interpreter
  (`test/harness`) runs the IML the definitions use the way Make's documentation describes.
- Sign in with Cleo Board (`test/oauth.test.mjs`): every authorize parameter, S256 with a 43 to 128 character
  verifier and its base64url SHA-256 challenge, the token and refresh bodies, the newest refresh token kept, and the
  `invalid_grant` message. The stand-in's OAuth addresses take their paths from the contract's `oauth` security
  scheme, take only `cleoboard-make` and its two redirect addresses, and stop each refresh token once it is used.

With `CLEOBOARD_ADDRESS` (the public API address) and `CLEOBOARD_TOKEN` (a personal access token) set,
`test/live.test.mjs` also runs the connection test, the team list, a sample, and one trigger's switch on and off against
that Cleo Board. Otherwise it is skipped. Sign in with Cleo Board needs a person at a browser, so it is not run live.

## Where it differs from the design

Make cannot do these as `docs/design.md` asks, so the app does the nearest thing:

- **No signature check.** A Make webhook gives the app the parsed body, never the raw one, so the Standard Webhooks
  signature cannot be verified. The signing secret is not kept, and it is hidden in Make's logs. `src/README.md` tells
  people to keep each trigger's address to themselves.
- **Switching off when the webhook is gone.** Make treats every HTTP error as an error, so a 404 from `DELETE` cannot
  count as success. Detach first lists the token's own webhooks (`GET /webhooks`, at most 25), and deletes only when
  the id is still there. A token already revoked still fails with 401.
- **Names.** Make's review sets the formats of module labels and descriptions, such as Watch new tickets, Get a ticket
  and Search teams, so they are not the names in the design. `scripts/generate.mjs` holds both, and
  `test/contract.test.mjs` checks the formats.
- **Find ticket on a 404.** Get a ticket cannot turn an HTTP error into no result, so a 404 stops the module with
  "No ticket found: nothing in the company has that ticket key or id." The readme tells people to add an error handler
  that ignores it.
- **Team, project or org unit.** One select, Belongs to (Company, Team, Project, Org unit), with the matching field
  nested under each choice. It allows at most one without a call, so the hint says "Choose Company" instead of "Leave
  all three empty".
- **Custom fields** are a list of custom field (picked from the team's custom fields) and value, as text. A field for
  each custom field would need custom IML functions, which Make turns on only on request.
- **Sub-type and discard reason** are their own selects, with help saying when each is needed, instead of appearing
  only under the ticket type or Discarded, so they still work when the ticket type or workflow status is mapped.
- **429.** Make retries a `RateLimitError` on its own schedule and does not read `Retry-After`.
- **Refresh on a 401.** Make refreshes an access token only when the refresh condition holds before a module runs,
  here in its last five minutes. A 401 deactivates the scenario with "Cleo Board did not accept the connection. It may
  have been revoked or expired." instead of refreshing.
- **state.** Make adds `state` to the authorize address and checks it itself, so the app does not set it.
- **Deduplication.** Make has no deduplication for instant triggers, so `id` is in every bundle for a filter.

## What only Make can show

These follow Make's documentation, or an app Make exported, but were not run in Make:

- `rpc://listTeams` and `rpc://listProjects` inside a webhook's parameters. Make's documentation names RPCs this way.
  Exported apps write `rpc://app%23{appId}@{version}/listTeams`: switch `WEBHOOK_RPC_PREFIX` in the generator if the
  short form does not load.
- The dynamic sample `rpc://listWebhookSamples?eventType=...`: whether Make passes the query to the RPC, and whether the
  RPC sees `webhook.events` (it falls back to the query). The editor's own schema expects samples to be an object, so it
  may underline the string.
- The receiver's `condition` dropping `ping`, `replace` with a regular expression to drop the trailing slash, the
  nested select under Belongs to, the grouped sub-type select, the RPC options inside a custom field list, and the
  connection's name from `metadata`.
- Detach reading `webhook.externalHookId` from attach's `data`, and listing then deleting in one detach.
- Make's own review, and what it asks for beyond its published rules.
- `{{...}}` with `toCollection` in Make an API call, and `type` `text` sending the body as typed. Both are copied from
  Make's own example of a universal module.
- Sign in with Cleo Board, which needs a person at a browser:
  - The redirect address. The app sends `oauth.localRedirectUri`, which Make documents as
    `https://www.make.com/oauth/cb/app` on its own servers, in every zone. That is one of the two addresses
    `cleoboard-make` takes. On a private instance of Make it is that instance's own address, which `cleoboard-make`
    refuses.
  - `base64url(sha256(verifier, 'base64'))`, copied from Make's own PKCE example. Make documents `base64url` only by
    that example, so the tests read it as turning base64 into base64url with no padding.
  - `{{uuid}}{{uuid}}` as the verifier: 72 characters whether Make reads `uuid` once or twice.
  - Whether a module's `connection` holds the address as typed or as the token request kept it in `data`. Both are
    there, and the base drops the same endings from either.
  - Two scenarios refreshing the same connection at once. Each refresh stops the refresh token it used, so if Make ever
    sent the same one twice, the second would end the connection.
  - The consent page, where a person may untick Webhooks. Make does not know, and a trigger then fails with the
    message that the connection lacks the Webhooks scope.
  - The connection's empty install spec and install directives, written as the extension writes them for a new OAuth
    connection.
- Choosing between the two connections when a module asks for one, and the lists of an RPC under either.

## Publishing

A person with the Cleo Board account on Make does this. Nothing here logs in to Make.

1. In Make, open your profile, then API access, and add a token with the `sdk-apps:read` and `sdk-apps:write` scopes.
   Save it as `make/.secrets/apikey`, which git ignores.
2. Install the Make Apps Editor extension in VS Code and add an SDK environment for the zone, such as `eu1.make.com/api`.
3. Create the app (New app): label Cleo Board, app id `cleo-board` or the one Make gives, version 1, and a theme colour.
   Put its zone and app id in the origin in `src/makecomapp.json`. The generator keeps the origins it finds there.
4. Right-click `src/makecomapp.json` and choose Deploy to Make, then Deploy as new remote for each component. The
   extension writes the pairing into the origin's `idMapping`: keep it.
5. Set the icon with Edit icon, from `../assets/cleo-board-icon-512x512.png`.
6. Try every module in a scenario with each connection, starting with the list under What only Make can show.
7. Ask Make to review and publish the app, linking to the public API section of the Information Center.
8. Once it is public, build the three scenario templates in `../docs/templates.md` and ask Make to approve each.

`../docs/make-setup.html` is the setup page for people at a company connecting Cleo Board to Make. The source is in
[Cleo-Board/Integrations](https://github.com/Cleo-Board/Integrations), and support is at support@cleoboard.com.

Still to decide:

- **Production address.** There is no default address until the production address is settled, so people type it.
- **Zone and app id**, set in step 3.
