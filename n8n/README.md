# Cleo Board for n8n

The `n8n-nodes-cleoboard` community node package. It starts n8n workflows from Cleo Board webhook events, and creates,
changes, moves and finds Cleo Board tickets. It calls only the Cleo Board public API, at
`{public API address}/api/public/v1`, as `docs/design.md` in this repo sets out.

The setup page for customers is `docs/n8n-setup.html` in this repo. How to start with the public API, make a personal
access token and pick its scopes is in Cleo Board's Information Center, under Public API, such as
<https://staging.cleoboard.com/information-center?topic=public-api-quick-start>.

## What it offers

### Credentials

Both nodes start with **Authentication**, which picks one of two credentials. Each asks for the public API address
first.

- **Public API Address**: where Cleo Board's public API answers, such as `https://api.staging.cleoboard.com`. It is not
  the address you open Cleo Board at. A dedicated environment has its own. It must start `https://`. A trailing slash
  and a trailing `/api/public/v1` are dropped, so the address the Information Center shows under Public API can be
  pasted as it is. The hint says where to find it.

**OAuth2** (the default) uses the **Cleo Board OAuth2 API** credential: Connect my account opens Cleo Board's consent
page, where the person picks the company and may untick scopes. Nothing else is asked for. Under the address the
credential fixes:

| n8n field | Value |
|---|---|
| Grant Type | PKCE (n8n sends an S256 challenge with a 43 character verifier) |
| Authorization URL | `{address}/oauth/authorize` |
| Access Token URL | `{address}/oauth/token` |
| Client ID | `cleoboard-n8n`, the public client built into every Cleo Board server, hidden so it cannot be mistyped |
| Client Secret | Empty: the client has none |
| Scope | `pmt.read pmt.write pmt.webhooks` |
| Auth URI Query Parameters | `resource={address}/api/public` |
| Authentication | Body, so the token call sends `client_id` in the form and no Basic header |

n8n keeps the access token and refresh token encrypted in the credential. When a call is refused with a 401, n8n
refreshes the token and sends the call once more, and it keeps whatever new refresh token Cleo Board answers with, so
the newest is always the one used. A refresh token unused for 30 days expires, and a refused refresh reads "Cleo Board
ended this connection. Connect again." Webhooks the trigger makes through this connection belong to it: revoking the
app on Connected AI apps in Cleo Board deletes them.

The redirect address n8n sends is the one it shows as OAuth Redirect URL on the credential. Cleo Board's built-in
client `cleoboard-n8n` (`OAuthBuiltInClients` in the Cleoboard App repo) takes these:

- n8n Cloud: `https://oauth.n8n.cloud/oauth2/callback`.
- Self-hosted over https: any address whose path ends `/oauth2-credential/callback`, so a path in front of n8n and a
  REST path renamed with `N8N_ENDPOINT_REST` both work, such as
  `https://n8n.example.com/api/oauth2-credential/callback`.
- Self-hosted on your own machine, over plain http: the same ending on `localhost`, `127.0.0.1` or `::1`, on any
  port, such as `http://localhost:5678/rest/oauth2-credential/callback`.

This is a limit: plain http on any other host is refused, such as
`http://192.168.1.20:5678/rest/oauth2-credential/callback`. A self-hosted n8n reached that way uses a personal access
token, or goes behind https.

**Personal Access Token** uses the **Cleo Board API** credential:

- **Personal Access Token**: made on Connected AI apps in Cleo Board, starting `pmt_pat_`. Give it the Read, Write and
  Webhooks scopes. It is sent as `Authorization: Bearer {token}` and n8n keeps it encrypted.

Testing either credential calls `GET /me`. A 401 reads "Cleo Board did not accept the connection. It may have been
revoked or expired." for OAuth2, and "Cleo Board did not accept the token. It may be wrong, revoked or expired." for a
personal access token. A 403 says the company may have switched the public API off on its Public API page under
Connected apps.

### Cleo Board Trigger

One trigger node. **Trigger On** picks what starts the workflow:

| Trigger On | Webhook events |
|---|---|
| New Ticket | `ticket.created` |
| Ticket Workflow Status Changed | `ticket.status_changed` |
| New Comment | `comment.created` |
| Ticket, Comment, Project, Portfolio, Release, Decision, Approval, Work Exchange, Dependency or Product Webhook Event | The webhook events of that family you pick, all of them by default |

The family triggers offer every webhook event of their family in `contract/events.json` that a webhook made through
the public API can be sent. `ticket.entered_filter` and `ticket.left_filter` are left out, because they need a ticket
filter, which the public API cannot set.

- **Belongs To**: the company, a team (a list from `GET /teams`), a project (a list from `GET /projects`) or an org unit
  (its alias, typed). The webhook is sent only webhook events about what it belongs to. One for the company needs Manage
  webhooks in Cleo Board. One for a team, project or org unit needs the right to edit it, and the company's webhook
  settings must let the people who run it create webhooks.
- **Options**: Include Comment Text and Include Ticket Descriptions, both off by default.

Publishing the workflow (activating it, on older n8n) makes a webhook in Cleo Board named `n8n: {trigger}`, such as
`n8n: New ticket`, pointing at the node's webhook address, and keeps its id and signing secret in the workflow's static
data. Unpublishing it deletes the webhook. A webhook Cleo Board no longer has counts as deleted. n8n checks the webhook
still exists with `GET /webhooks/{id}` and makes a new one when it does not.

Each webhook event is checked before the workflow starts. The node verifies the Standard Webhooks signature in the
`webhook-signature` header against the raw body, and refuses a body whose signature matches none, or whose
`webhook-timestamp` is more than five minutes from now, with a 401. A `ping` from the Send test button is answered and
dropped. Everything else is passed on whole: `id`, `type`, `schemaVersion`, `timestamp`, `companyId` and `data`.

Cleo Board may send the same webhook event more than once. Its `id` (`evt_...`) is the same every time, so to act on
each only once, follow the trigger with n8n's Remove Duplicates node, set to Remove Items Processed in Previous
Executions, Value Is New, deduped on `{{ $json.id }}`.

### Cleo Board

One action node with the Ticket, Repository Deployment, Person and Team resources. Ticket:

| Operation | Call | Gives back |
|---|---|---|
| Create | `POST /tickets` | The ticket |
| Update | `PATCH /tickets/{ticket}` | The ticket |
| Move | `POST /tickets/{ticket}/move` | The ticket |
| Add Comment | `POST /tickets/{ticket}/comments` | The comment |
| Add Sub Ticket | `POST /tickets/{ticket}/sub-tickets` | The sub ticket |
| Find | `GET /tickets/{ticket}` | The ticket, or no items when no ticket has that ticket key or id |
| Find by Text | `GET /tickets?search=` | The tickets whose title, summary or ticket key holds the text, the newest change first |

Repository Deployment has **Report** (`POST /repository-deployments`), which gives back the repository deployment.

Person has **Find by Email** (`GET /people?email=`), which needs View accounts in Cleo Board, and Team has **Find**
(`GET /teams?search=`), by name or key. Both give no items when nothing matches.

- **Create** takes a team, title, ticket type, sub-type (shown for Product Quality, Feature and Technical), and
  optionally a summary, description (HTML), assignees (a list from `GET /people`) and custom fields.
- **Update** takes a ticket key and any of title, summary, description, ticket type, sub-type, assignees (replaces
  everyone) and custom fields.
- **Move** takes a ticket key, a workflow status (every one but Transferring), a discard reason for Discarded, and
  optionally a custom status and a discard note.
- **Add Comment** takes a ticket key and the comment (HTML), and optionally a discussion section (General when empty)
  and the id of the comment it replies to.
- **Report** takes a team, and what was deployed: a commit with its repository, ticket keys, pull requests, or any of them
  together. Optionally also an environment, status, live percentage, title, web address and when it was deployed, which is
  read in the workflow's time zone when it names none. The person whose credential this is needs to own the team, or to
  hold Manage inbound webhooks. The tickets change a few seconds later, so `ticketKeys` is empty in the answer, and
  `problem` says why when none will.
- **Custom Fields** is a list of custom field and value. The custom field list comes from
  `GET /teams/{team}/custom-fields` for the ticket's team, ticket type and sub-type, marking the required ones and
  naming the field type and the options of each. For Update it reads the ticket first, so type the ticket key before
  opening the list. Values are sent as text.

The node can be used as a tool by n8n's AI agents.

### Errors

A refusal shows the `message` Cleo Board sent as the node's error, with the error code beneath it when there is one. A
401 reads "Cleo Board did not accept the connection. It may have been revoked or expired." with OAuth2, once n8n's
refresh has not helped, and "Cleo Board did not accept the token. It may be wrong, revoked or expired." with a personal
access token. A refresh Cleo Board refuses with `invalid_grant` reads "Cleo Board ended this connection. Connect
again." A 429 waits the seconds in `Retry-After` (at most 60) and tries once more, then fails with Cleo Board's message.
For a 503 or other 5xx, switch on the node's Retry On Fail setting.

Every call asks n8n for the full response and to answer every status but 401, which n8n throws. That is what lets n8n
refresh an OAuth2 token: it refreshes only when a call throws a 401.

## How it differs from docs/design.md

- **Labels are title case.** n8n's lint, which n8n's review of a community node requires, refuses sentence case for
  parameter names and option names. So labels read Ticket Key, Product Quality, Won't Do and so on. Descriptions,
  hints, errors and the webhook names Cleo Board shows stay in sentence case. Webhook event options use the labels in
  `contract/events.json` as they are.
- **Trigger descriptions have no final period.** n8n's lint refuses one on a single sentence, so the family triggers
  read "Starts when a webhook event about tickets happens, such as ticket created".
- **Lists are named "Name or ID".** n8n's lint requires a list read from a call to be named so, such as Team Name or ID,
  with n8n's own description, because an expression can give an id instead.
- **Belongs To replaces the three optional inputs.** Team, project and org unit are picked through one Belongs To
  choice, so at most one can be given and nothing is sent when Cleo Board would refuse it. Its descriptions carry the
  design's hint about who may make one.
- **The credential is not labelled `{name} at {companyName}`.** n8n names a credential itself.
- **The second way to connect is named Personal Access Token,** not Access Token, because "access token" alone is not a
  Cleo Board term. OAuth2 is n8n's own name for signing in, as its other nodes use it.
- **The token is refreshed only after a 401.** The design also allows refreshing before `expires_in` runs out. n8n
  refreshes only when a call is refused with a 401, then sends it again, so the first call after an hour is sent twice.
- **The token call sends no `resource`.** n8n's OAuth2 credential can add parameters to the authorization address
  only, which the design allows ("where the platform lets the app send it").
- **The client id cannot be changed.** It is a hidden field set to `cleoboard-n8n`, because Cleo Board's client is
  built in and any other id is refused.
- **A 403 in the credential test shows fixed words.** n8n's credential test can only replace the error with fixed text,
  not show Cleo Board's `message`. The nodes do show it.
- **The https check happens on the first call.** n8n's credential test cannot check the address, so a node refuses an
  address that does not start `https://` before calling. Connect my account sends the browser to the address as
  typed, so a wrong one fails there, before any consent page.
- **No sample data.** n8n has no way for a webhook trigger to fetch samples, so `GET /webhooks/samples` is not used.
  Use Listen for test event and make a real change in Cleo Board: the ping from Send test is dropped.
- **Deduplication is a node of its own.** n8n has no built-in deduplication for webhook triggers. See the Remove
  Duplicates advice above.
- **The signing secret sits in the workflow's static data,** as n8n's own triggers keep theirs, not encrypted like a
  credential. The node refuses every webhook event when it has none.
- **Custom fields are a list of custom field and value,** the design's "otherwise" way, so there is no list, switch or
  date picker per field type. Every value is text, written as the contract says: Number as `12.5`, Checkbox as `true`
  or `false`, Date as `2026-12-15`, DateTime as `2026-12-15T08:00:00Z`, RadioButtons and DropDown as one of the
  options. Each custom field's description in the list says the same.
- **Ticket type defaults to Investigation,** because an n8n list needs a default.

## Workflow templates

`templates/` holds three whole workflows to import: form to ticket, completed ticket to sheet and shipped release to
email. They are not in the npm package. `test/templates.test.ts` checks them against the nodes and n8n's template rules,
and `../docs/templates.md` says how to submit them.

## Build and test

Needs Node 22 or later.

```sh
npm install
npm run build      # copies contract/events.json into the package, then n8n-node build
npm run lint       # n8n-node lint, n8n's own rules for community nodes
npm test           # type check, then vitest
```

`npm test` runs every trigger's activation, deactivation, existence check and receive, every ticket operation, the
lists, both credentials and the error handling against a fake Cleo Board answering as `contract/openapi-v1.json`
describes. Every operation, list and the trigger's activation, existence check and deactivation run once with each
credential, and the fake plays n8n's part for OAuth2: it throws a 401, refreshes and sends the call again, or refuses
the refresh with `invalid_grant`. The OAuth2 credential's authorization and token addresses, `resource` and scopes are
checked against `components.securitySchemes.oauth` in the contract, resolved by n8n's own expression engine. It checks
every call with `hasCall` from `scripts/contract.mjs`, that every webhook event offered is in `contract/events.json`
with `publicApi: true`, and that the bundled copy of the catalog equals it.

The bundled copy is `nodes/CleoBoardTrigger/events.json`. After `node scripts/refresh-contract.mjs` changes the
contract, run `npm run events`, or `npm run build`, which does it first. `npm run events:check` says whether the copy
is current.

### Against a real Cleo Board

The live tests run only when both are set, with a personal access token, because signing in needs a browser. They
read, then make and delete one webhook at a placeholder address.

```sh
CLEOBOARD_ADDRESS=https://api.staging.cleoboard.com CLEOBOARD_TOKEN=pmt_pat_... npm test
```

With `CLEOBOARD_TEAM` set to a team's key as well, they also create a ticket on that team, change it, comment on it,
find it and discard it as Won't do.

## Try it in n8n

`npm run dev` builds the package, starts n8n in Docker at <http://localhost:5678> with the package installed, and
reloads it on every change. That is enough for the Cleo Board node and both credentials: n8n's redirect address there
is `http://localhost:5678/rest/oauth2-credential/callback`, which Cleo Board takes.

The trigger needs Cleo Board to reach n8n over HTTPS, and n8n in that container gives `http://localhost` webhook
addresses, which Cleo Board refuses. To try the trigger, run n8n yourself behind an HTTPS tunnel:

1. Start a tunnel to port 5678, such as `ngrok http 5678`, and note its `https://` address.
2. Run `npx n8n-node dev --external-n8n --custom-user-folder {folder}`, with a folder of your own. It links the
   package into that folder and rebuilds it on every change.
3. Start n8n with `N8N_USER_FOLDER` set to the same folder, `N8N_DEV_RELOAD=true`, and `N8N_WEBHOOK_URL` set to the
   tunnel's address (`WEBHOOK_URL` on n8n before 2.30.0).
4. Add the Cleo Board Trigger, select Listen for test event, and make a change in Cleo Board.

## Publishing

A person does this, with the Cleo Board accounts on npm and GitHub. Nothing here has been published.

1. Settle what is still open below. `package.json` names the repository `Cleo-Board/Integrations`, with
   `repository.directory` set to `n8n`, and `support@cleoboard.com` as the author's email. The credentials'
   `documentationUrl` and the two `*.node.json` files link to this README in that repository.
2. n8n verifies only packages published from GitHub Actions with npm provenance, from a public repository whose
   address matches the package's `repository`. `.github/workflows/publish-n8n.yml` in the repo's root does that, in the
   GitHub environment `npm`, when a tag such as `n8n-0.2.0` is pushed. On npmjs.com the package names it as a trusted
   publisher: owner `Cleo-Board`, repository `Integrations`, workflow `publish-n8n.yml`, environment `npm`, with direct
   `npm publish` allowed. npm sets that on a package that exists, so the first publish uses an `NPM_TOKEN` secret on the
   environment instead. Delete the token once the trusted publisher is added, then publish again within two days, or
   the trusted publisher expires.
3. Run `npm test`, then `npm run release` on `main`, clean and pushed, with a `GITHUB_TOKEN` that can make a GitHub
   release. It lints, builds, asks for the version, writes `CHANGELOG.md`, then commits, tags and pushes, and the tag
   starts the workflow, which publishes with provenance. A plain `npm publish` is refused by `prepublishOnly`.
4. Submit the package for verification on the n8n Creator Portal (<https://creators.n8n.io/nodes>). The listing links
   to the public API section of the Information Center and asks for the Read, Write and Webhooks scopes. n8n's review
   can take some weeks.
5. Submit the workflow templates, one at a time, as `../docs/templates.md` sets out.

## Still to decide

- **The production public API address.** Both credentials have no default and their placeholder is the staging
  address. Once settled, the placeholder, the hint and the Information Center link above can name it.
