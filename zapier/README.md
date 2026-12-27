# Cleo Board for Zapier

The Cleo Board app for Zapier, built with the Zapier Platform CLI (`zapier-platform-core` 19.4.0). It starts Zaps
instantly from Cleo Board's webhook events and changes tickets, through the public API and nothing else.
[docs/design.md](../docs/design.md) sets out what every app offers and why. This file covers what is particular to
Zapier.

## What it offers

**Connection: Sign in with Cleo Board only.** Zapier asks for the public API address, then opens Cleo Board, where the
person signs in, picks the company and approves the scopes. Zapier tests the connection with `GET /me` and labels it
`{name} at {companyName}`. The connection shows on Connected AI apps in Cleo Board, where the person can revoke it.

Zapier allows one way to connect per app, so this app has no personal access token. Somebody who needs one, such as
for a script or a platform that cannot reach Cleo Board's sign-in page, uses the Make or n8n app, or calls the public
API directly.

- **Public API address**: where Cleo Board's public API answers, such as `https://api.staging.cleoboard.com`, and it
  must start `https://`. It is not the address people open Cleo Board at: the app is served from another host, which
  does not pass calls on to the public API and answers them with the app's own page. A trailing slash and a trailing
  `/api/public/v1` are dropped, so the address the Information Center shows under Public API
  (`https://api.staging.cleoboard.com/api/public/v1`) can be pasted as it is. Every call goes to
  `{address}/api/public/v1/...`, and the access token is sent nowhere else.
- When something other than the public API answers (a page that is not JSON, below status 500), the step fails with
  "The public API did not answer at {address}" and says which address to use, rather than connecting to the app's
  page.
- **OAuth 2 with PKCE** (`type: 'oauth2'`, `enablePkce: true`, `autoRefresh: true`), through `cleoboard-zapier`, a
  public client built into every Cleo Board server. There is no client secret. `CLIENT_ID` replaces the client id when
  it is set with `zapier-platform env:set`, and is not needed otherwise.
- **Authorize**: `{address}/oauth/authorize` with `response_type=code`, `client_id`, `redirect_uri`, `state`,
  `scope=pmt.read pmt.write pmt.webhooks` and `resource={address}/api/public`. Zapier adds `code_challenge` and
  `code_challenge_method` itself.
- **Token**: `POST {address}/oauth/token`, form encoded, with `grant_type=authorization_code`, `code`, `code_verifier`,
  `redirect_uri`, `client_id` and `resource`. Cleo Board's own reason shows when it refuses the code.
- **Refresh**: on any 401 from the public API, Zapier's core asks Zapier to refresh (`RefreshAuthError`), which posts
  `grant_type=refresh_token`, `refresh_token`, `client_id` and `resource`, keeps the new access token and the new
  refresh token (the old one stops working), and runs the step again. `invalid_grant`, a refresh token that was revoked
  or went unused for 30 days, raises `ExpiredAuthError` with "Cleo Board ended this connection. Connect again.", so
  Zapier stops the connection's Zaps and emails the person to connect again. Any other refusal of a refresh does the
  same, with "Cleo Board did not accept the connection. It may have been revoked or expired." A 5xx or 429 from the
  token endpoint keeps the connection for Zapier to try again.
- Webhooks made through the connection belong to it, so revoking the app in Cleo Board deletes them.

**Triggers**, all instant (REST hooks):

| Trigger | Webhook events |
|---|---|
| New Ticket | `ticket.created` |
| Ticket Workflow Status Changed | `ticket.status_changed` |
| New Comment | `comment.created` |
| Ticket, Comment, Project, Portfolio, Release, Decision, Approval, Work Exchange, Dependency and Product Webhook Event | The webhook events of that family picked from a list, every one when none is picked |

Each trigger takes an optional team, project (both from lists) or org unit alias, at most one of the three, and two
switches: Include ticket descriptions and Include comment text.

- Switching a Zap on makes a webhook with `POST /webhooks`, named `Zapier: {trigger}` (such as `Zapier: New ticket`),
  so the company's webhook pages say where it came from. Zapier keeps the webhook's id and signing secret as the Zap's
  subscribe data.
- Switching it off deletes the webhook. A 404 counts as done, because Cleo Board deletes these webhooks itself when the
  connection is revoked or its person removed.
- Every webhook event Zapier receives has its Standard Webhooks signature checked against the signing secret, from the
  raw body and headers Zapier passes to a REST hook trigger (`bundle.rawRequest`). A body whose signature matches none,
  or whose timestamp is more than five minutes from now, is halted, which shows in the Zap history and never turns the
  Zap off. A `ping` body (the Send test button) is dropped.
- A webhook event reaches the Zap whole, so every member is there to map. Its `id` (`evt_...`) is the item's id.
- Samples while a Zap is set up come from `GET /webhooks/samples` for the first webhook event picked.

**Actions:** Create Ticket (with the team's custom fields as fields of their own, and assignees from a list), Update
Ticket, Move Ticket, Add Comment, Add Sub Ticket and Report Repository Deployment. **Searches:** Find Ticket, by ticket key or id, Find Ticket By Text,
Find Person By Email (which needs View accounts in Cleo Board) and Find Team. A search finds nothing, rather than failing,
when there is no match. Zapier takes the first result, so Find Ticket By Text puts the newest change first.

Refusals show Cleo Board's own message. A 401 asks Zapier to refresh the connection. A 429 asks Zapier to try again
after the seconds in `Retry-After`.

### Where it differs from design.md

- **Titles and trigger descriptions.** Trigger, action and search titles are in title case (New Ticket, Create Ticket),
  and trigger descriptions start "Triggers when", because Zapier's checks D018 and D021 block publishing otherwise:
  with sentence case and "Starts when" the integration checks report 31 publishing tasks. Every field label, help text
  and error is in sentence case.
- **Webhook events picked by default.** Zapier cannot default a list field to several values, so a family trigger's
  Webhook events field is optional and empty means every webhook event of the family.
- **Custom fields on Update Ticket.** Cleo Board lists custom fields by team and ticket type, so Update Ticket reads
  them from the ticket once its ticket key is typed (refresh the fields after typing it). When the key is mapped from an
  earlier step, as it usually is, Update Ticket and Create Ticket take custom field ids and values instead.
- **Dates.** Zapier has no date-only field, so Date and DateTime custom fields both use its date and time field, and
  a Date value is sent as its day.
- **One way to connect.** Zapier allows one authentication type per app, so the app offers Sign in with Cleo Board and
  no personal access token.
- **The 401 sentence.** With `autoRefresh`, Zapier's core turns every 401 from the public API into a refresh before
  the app sees it, so "Cleo Board did not accept the connection. It may have been revoked or expired." shows only when
  the token endpoint refuses the connection or a refresh. A person whose connection is revoked reads "Cleo Board ended
  this connection. Connect again." from the refresh.

## Test

```sh
npm install
npm test                  # node --test, with Cleo Board mocked by nock
npm run validate          # zapier-platform validate --without-style: the schema only
npx zapier-platform validate   # also runs Zapier's integration checks
```

`npm test` runs every trigger's switch on, switch off, receive (with signed bodies) and samples, every action and the
search, the connection, signing in, refreshing and the error mapping, against a mocked Cleo Board. It checks that every
call the app makes is in `contract/openapi-v1.json` (with `scripts/contract.mjs`), that the OAuth addresses and scopes
are the ones its `oauth` security scheme publishes, that every webhook event it offers is sent to webhooks made through
the public API, and that its copies of the contract are current.

To run it against a real Cleo Board as well:

```sh
CLEOBOARD_ADDRESS=https://api.staging.cleoboard.com CLEOBOARD_TOKEN=... npm test
```

`CLEOBOARD_ADDRESS` is the public API address. `CLEOBOARD_TOKEN` goes as the connection's access token, and the public
API takes a personal access token the same way, so one with the Read, Write and Webhooks scopes is the easy choice
here. Signing in needs a browser, so only a real Zap tests it. That only reads. Add `CLEOBOARD_LIVE_WEBHOOK=1` to also
make a webhook for the company and delete it again, which needs Manage webhooks.

### The contract copies

A pushed app cannot read outside its folder, so `lib/contract/` holds a copy of `contract/events.json` and the sample
body of each webhook event from `contract/webhook-events.json`. After `node scripts/refresh-contract.mjs` changes the
contract, run `npm run copy-contract`, then `npm test`. `zapier-platform push` and `validate` refuse to go on while the
copies are out of date (the `_zapier-build` script).

## Publish

Done by a person signed in to Zapier with the Cleo Board developer account. The CLI's commands are `zapier-platform`
now. The older `zapier login`, `zapier register` and `zapier push` still work but are deprecated.

1. `npx zapier-platform login` (add `--sso` when the account signs in with single sign-on).
2. `npx zapier-platform register "Cleo Board"` once, from this folder. It writes `.zapierapprc`, which git ignores.
3. `npx zapier-platform push` to upload this version (the `version` in `package.json`).
4. `npx zapier-platform describe` shows the redirect URI Zapier gave the app. Check Cleo Board takes it for
   `cleoboard-zapier`: Cleo Board takes `https://zapier.com/dashboard/auth/oauth/return/App{digits}CLIAPI/`. Zapier's
   docs do not set out that shape, so check it here, and again after the app is made public, because people report the
   redirect URI changing to one named after the app when it is published.
5. On [developer.zapier.com](https://developer.zapier.com), upload `assets/cleo-board-icon-256x256.png` as the logo, and
   set the description, category and homepage. Branding is set there, not in the CLI.
6. Connect with Sign in with Cleo Board, and build a Zap with each trigger and action against a real Cleo Board.
   Connecting proves what the tests cannot: that Zapier sends `code_challenge_method=S256` (Cleo Board refuses plain
   PKCE) and does not add a second `redirect_uri` or `state` to the authorize address. Check a webhook event arrives
   and passes the signature check: the tests prove the check against Zapier's documented `bundle.rawRequest`, but only
   a live Zap proves Zapier passes the body byte for byte. Revoke the connection on Connected AI apps and check the Zap
   asks to connect again.
7. To share it privately: `npx zapier-platform users:add {email} 1.0.0`. To go public: `npx zapier-platform validate`
   must show no publishing tasks, then `npx zapier-platform promote 1.0.0`, which gives the form for Zapier's review.
8. Once it is in the directory, build the three Zap templates in `../docs/templates.md` and submit each for review.

## Still to decide

- **The production public API address.** There is no default, so everybody types theirs. Once it is settled, the help
  text can name it.
- **The listing's link.** The listing should link to the public API section of the Information Center, which waits on
  the production address.
- **A refresh before the hour runs out.** The access token lasts an hour, and the app refreshes it on the first 401
  after that, which costs one refused call. Refreshing earlier would mean the app keeping `expires_in` itself and
  asking for a refresh before a call.
- **Reply to comment id** is typed. Zapier suggests a list (check D004), which would need a hidden trigger over a
  ticket's comments.
- **Repeated deliveries.** Zapier documents deduplication by `id` for polling triggers only, so whether it drops a
  second delivery of the same webhook event to a REST hook is not documented. If Cleo Board retries a delivery Zapier
  already took, the Zap may run twice.
- **The signing secret** lives in the Zap's subscribe data, which Zapier stores with the Zap and does not show, but
  which is not an encrypted secret field. The app keeps it out of every error message.
