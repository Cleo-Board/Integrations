# Design: the Zapier, Make and n8n apps

Every app offers the same triggers, actions and connection, in each platform's own way. The public API is the only thing
they call, and `contract/` is the version of it they are built against.

## The connection

People choose one of two ways to connect, and both ask for the **public API address** first.

- **Public API address**: where Cleo Board's public API answers, such as `https://api.staging.cleoboard.com`. It is not
  the address people open Cleo Board at: the app is served from another host, which does not pass calls on to the API.
  Required, because a dedicated environment has its own. Must start `https://`. A trailing slash and a trailing
  `/api/public/v1` are dropped, so the address Cleo Board's Information Center shows under Public API can be pasted as
  it is. Every call goes to `{address}/api/public/v1/...`. There is no default until the production address is settled.
  Hint: "Shown in Cleo Board's Information Center under Public API, such as
  https://api.staging.cleoboard.com/api/public/v1."
- **Wrong address**: an answer that is not JSON means the address is the app's rather than the public API's, so the
  step fails with a sentence saying to use the public API address the Information Center shows, never with an empty
  label or "no ticket found".
- **Test**, for both ways: `GET /me`. The connection is labelled `{name} at {companyName}`. A 401 reads "Cleo Board did
  not accept the connection. It may have been revoked or expired." A 403 shows the `message` Cleo Board sent, which
  says when the company switched the public API off.

### Sign in with Cleo Board (OAuth)

The way people are offered first: nothing to copy, and a person can see and revoke the app on Connected AI apps in
Cleo Board. On Zapier it is the only way, because a Zapier app has one authentication type.

- **Client**: a public client built into every Cleo Board server, so nothing is registered and there is no client
  secret. The client ids are `cleoboard-zapier`, `cleoboard-make` and `cleoboard-n8n`. Each takes only its platform's
  redirect addresses, and only a token for the public API.
- **Authorize**: the browser goes to `{address}/oauth/authorize` with `response_type=code`, `client_id`, `redirect_uri`,
  `state`, `scope=pmt.read pmt.write pmt.webhooks`, `resource={address}/api/public`, `code_challenge` and
  `code_challenge_method=S256`. PKCE is required, plain PKCE is refused, and the verifier is 43 to 128 characters. On the consent page the person picks the
  company and may untick scopes: read is always granted, and a trigger needs Webhooks.
- **Token**: `POST {address}/oauth/token`, form encoded, with `grant_type=authorization_code`, `code`, `code_verifier`,
  `redirect_uri` and `client_id`, plus `resource` where the platform lets the app send it. The answer has `access_token` (an hour), `expires_in`, `refresh_token` and
  `scope`. A code lives two minutes and works once.
- **Refresh**: `grant_type=refresh_token`, `refresh_token` and `client_id`, on a 401 or before
  `expires_in` runs out. Every refresh answers a new refresh token and the old one stops working, so the app always
  keeps the newest. A refresh token unused for 30 days expires. `invalid_grant` means the person must connect again:
  "Cleo Board ended this connection. Connect again."
- **Calls**: `Authorization: Bearer {access_token}`, exactly as with a personal access token.
- Webhooks made through the connection belong to it: revoking the app in Cleo Board deletes them.

### Personal access token

For people whose platform cannot reach the consent page, and for scripts.

- **Personal access token**: made on Connected AI apps in Cleo Board, starting `pmt_pat_`, sent as
  `Authorization: Bearer {token}`. A secret field the platform never shows again. Hint: "Make one on Connected AI apps in
  Cleo Board, with the Read, Write and Webhooks scopes."
- A 401 reads "Cleo Board did not accept the token. It may be wrong, revoked or expired."

## Triggers

Each trigger makes a webhook through the public API when it is switched on, and deletes it when it is switched off.

| Trigger | Webhook events |
|---|---|
| New ticket | `ticket.created` |
| Ticket workflow status changed | `ticket.status_changed` |
| New comment | `comment.created` |
| Ticket webhook event | The Tickets family, picked |
| Comment webhook event | The Comments family, picked |
| Project webhook event | The Projects family, picked |
| Portfolio webhook event | The Portfolios family, picked |
| Release webhook event | The Releases family, picked |
| Decision webhook event | The Decisions family, picked |
| Approval webhook event | The Approvals family, picked |
| Work Exchange webhook event | The Work exchange family, picked |
| Dependency webhook event | The Dependencies family, picked |
| Product webhook event | The Products family, picked |

The family triggers read the family's events from `contract/events.json`, leaving out those with `publicApi: false`
(`ticket.entered_filter` and `ticket.left_filter` need a ticket filter, which the public API cannot set). The trigger's
description is "Starts when a webhook event about {family} happens, such as {first event's label}."

### Trigger inputs

| Input | Required | Becomes |
|---|---|---|
| Webhook events (family triggers only) | Yes, all of the family picked by default | `events` |
| Team (a list from `GET /teams`, showing name and key) | No | `team` (the team's key, or its id when it has none) |
| Project (a list from `GET /projects`) | No | `project` (the project's id) |
| Org unit (its alias, typed) | No | `orgUnit` |
| Include ticket descriptions | No, off | `includeDescription` |
| Include comment text | No, off | `includeCommentText` |

At most one of team, project and org unit: what the webhook belongs to, so it is sent only what is about it. None means
the company. Cleo Board answers 400 when more than one is given, and the app says so before calling where the platform
lets it. Hint for the three: "Leave all three empty for webhook events about the whole company. Making one for the
company needs Manage webhooks in Cleo Board, and one for a team, project or org unit needs the right to edit it."

### Switching on (subscribe)

`POST /webhooks` with `url` (the platform's address for this trigger), `events`, the belongs-to field, the two
switches, and `name`: `{Platform}: {trigger}`, such as `Zapier: New ticket`, so the company's webhook pages say which
tool made it. Keep the returned `id`, and the `signingSecret` where the platform can keep it secretly and verify with it.

Refusals to show as they come, with Cleo Board's `message`:

- 400: a field is wrong, such as an unknown event or a team key that does not exist, or the token or company is at its
  limit of webhooks made through the public API (25 per token or app, 200 per company).
- 403: the token lacks the Webhooks scope, the person may not make webhooks for what it belongs to, or the company
  switched the public API off.
- 503: Cleo Board cannot check the token right now. The platform's ordinary retry.

### Switching off (unsubscribe)

`DELETE /webhooks/{id}`. A 404 is success: Cleo Board deletes these webhooks itself when the token is revoked or its
person removed, or when the platform answered a webhook event with 410 Gone.

### Receiving a webhook event

- The body is the webhook event as Cleo Board sent it (`id`, `type`, `schemaVersion`, `timestamp`, `companyId`, `data`),
  passed on whole so every member is there to map.
- `type` `ping` is dropped: it is the Send test button, not a webhook event.
- Where the platform gives the raw body and headers, verify the Standard Webhooks signature: `webhook-signature` holds
  one or more `v1,{base64}`, each an HMAC-SHA256 with the base64-decoded secret (the part after `whsec_`) over
  `{webhook-id}.{webhook-timestamp}.{raw body}`. Refuse a body whose signature matches none, or whose timestamp is more
  than five minutes from now. Where the platform cannot, say so in the app's README.
- `id` (`evt_...`) is the same for every webhook a change goes to, so it is the platform's deduplication key.

### Sample data

`GET /webhooks/samples?eventType={event}` for the first picked event: up to three bodies the token's own webhooks were
sent, newest first, else one invented body marked `sample: true`. A 403 here means the token lacks the Webhooks scope,
and the app says so.

## Actions

Each uses a call the public API already has, so it needs the Write scope (the four that find something need Read).

| Action | Call | Inputs |
|---|---|---|
| Create ticket | `POST /tickets` | Team (list), title, ticket type, sub-type (when the ticket type has them), summary, description (HTML), assignees (list from `GET /people`), custom fields |
| Update ticket | `PATCH /tickets/{ticket}` | Ticket key, then any of: title, summary, description, ticket type, sub-type, assignees (replaces everyone), custom fields |
| Move ticket | `POST /tickets/{ticket}/move` | Ticket key, workflow status, custom status (a column label, optional), discard reason (required for Discarded), discard note |
| Add comment | `POST /tickets/{ticket}/comments` | Ticket key, comment (HTML), discussion section (General when empty), reply to comment id |
| Add sub ticket | `POST /tickets/{ticket}/sub-tickets` | Ticket key, title, sub ticket type, description (HTML), assignees |
| Report repository deployment | `POST /repository-deployments` | Team (list), repository, commit, tickets (a list of ticket keys), pull requests (a list of web addresses or numbers), environment, status, live percentage, title, web address, deployed at |
| Find ticket | `GET /tickets/{ticket}` | Ticket key or id. A 404 is "no ticket found", not an error |
| Find ticket by text | `GET /tickets?search=` | Text in the title, summary or ticket key, and a team if the search is for one team. The newest change comes first |
| Find person by email | `GET /people?email=` | The email the person signs in with. Needs View accounts in Cleo Board, and the answer never holds the email |
| Find team | `GET /teams?search=` | Text in the team's name or key |

- **Ticket types** are shown as Investigation, Product quality, Feature, Technical, Action item and Support, and sent as
  `Investigation`, `ProductQuality`, `Feature`, `Technical`, `ActionItem`, `Support`.
- **Sub-types**: Product quality takes Defect or Change request (`Defect`, `ChangeRequest`). Feature takes POC, MVP or
  Improvement (`POC`, `MVP`, `Improvement`). Technical takes Tech other, Tech foundations, Tech debt or Tech investment
  (`TechOther`, `TechFoundations`, `TechDebt`, `TechInvestment`). The others take none.
- **Workflow statuses** for Move ticket: Cold Storage, Triage, Backlog, Selected, In Progress, Completed and Discarded
  (`ColdStorage`, `Triage`, `Backlog`, `Selected`, `InProgress`, `Completed`, `Discarded`). Transferring is never offered.
- **Discard reasons**: Won't do and Duplicate (`WontDo`, `Duplicate`).
- **Report repository deployment** tells Cleo Board that a company's own system deployed something, so the completed
  tickets in it go live. Every input is optional on the form, because which are needed depends on the others: the team
  unless the person holds Manage inbound webhooks, the repository for a commit or a pull request number, and at least one
  commit, ticket or pull request. Cleo Board refuses the rest with a message that says what is missing. An empty input is
  left out, so Cleo Board uses production, Success, 100 and now. A live percentage of 0 is sent. Statuses are Success,
  Failure and Rolled back (`Success`, `Failure`, `RolledBack`). A time with no time zone is read in the platform's own.
- **Custom fields**: `GET /teams/{team}/custom-fields?ticketType=&subType=` lists a new ticket's custom fields, with
  `isRequired`, `fieldType` and `options`. Where the platform builds fields from a call, offer each as its own field
  (a list for DropDown and RadioButtons, a switch for Checkbox, a date for Date and DateTime). Otherwise take a list of
  custom field id and value. Values are sent as `customFields: [{ fieldId, value }]`, always as text.
- **Output**: what Cleo Board answered, whole: the ticket for create, update, move and find, the comment for Add comment,
  the sub ticket for Add sub ticket, the repository deployment for Report repository deployment, and the person or team for
  the other two. A search that finds nothing is not an error. A repository deployment's `ticketKeys` is empty in the answer,
  because Cleo Board works through it a few seconds later, and its `problem` says why it moves no ticket.
  The ticket's `url` opens it in Cleo Board.

## Templates

Three flows are ready made on every platform: form response to ticket, completed ticket to sheet, and shipped release to
email. `templates.md` holds what a person builds in Zapier's and Make's editors, and `n8n/templates/` the n8n
workflows. All of them filter on `data.changes.status.new`, because shipping a release can send two webhook events that
both carry the release as it is by then.

## Errors and limits

- Every refusal carries `message`, a sentence written for a person. Show it as the step's error.
- 429: wait the seconds in `Retry-After`, then try again, using the platform's own retry where it has one.
- 503 and other 5xx: the platform's ordinary retry.

## Words

Labels, hints and errors use Cleo Board's glossary: ticket, ticket key (such as `eng-142`), team, workflow status, custom
status, ticket type, sub-type, assignee, discussion section, personal access token, webhook event, Webhooks scope. A
ticket is never an issue or a task, and a workflow status is never a state or a stage. Sentence case, no long dashes.

## Tests

Each app's `npm test`:

- runs every trigger's switch on, switch off, sample and receive, and every action, against a mocked Cleo Board, from
  the calls and bodies `contract/openapi-v1.json` describes;
- checks every call the app makes exists in the contract (`hasCall`), and every webhook event it offers is in
  `contract/events.json` with `publicApi: true`;
- checks the signature verification with a body signed the Standard Webhooks way, where the app verifies;
- runs against a real Cleo Board only when `CLEOBOARD_ADDRESS` and `CLEOBOARD_TOKEN` are set, and skips otherwise.

## Publishing

Done by a person with the Cleo Board account on each platform, as each app's README sets out. The n8n package is
published by `.github/workflows/publish-n8n.yml`, started by a tag such as `n8n-0.2.0`. Every app's listing links
to the public API section of the Information Center, and asks for the Read, Write and Webhooks scopes.

## Where each platform differs

What each platform cannot do the way this design says, and what the app does instead. Each app's README has the
detail.

| Design | Zapier | Make | n8n |
|---|---|---|---|
| Both ways to connect | OAuth only: a Zapier app has one authentication type. Someone who needs a personal access token uses Make, n8n or the public API | OAuth is the primary connection and the token connection is the alternative on every module, webhook and list | An Authentication choice on both nodes, OAuth2 by default, each with its own credential |
| The 401 sentence for a connection | Rarely shown: Zapier turns every 401 into a refresh first, so a revoked connection reads "Cleo Board ended this connection. Connect again." from the refresh | As designed | As designed |
| Refresh on a 401 or before `expires_in` runs out | On a 401 | Only before the token runs out, in its last five minutes. A 401 stops the scenario | Only on a 401, so the first call after an hour is sent twice |
| `resource` on the token request | As designed | As designed | Not sent, which the design allows |
| Names of triggers, actions and searches | As designed | Make's own formats, which its review requires: Watch new tickets, Create a ticket, Get a ticket (Find ticket), Search tickets (Find ticket by text), Report a repository deployment, Search people and Search teams. The webhook takes the module's name, such as `Make: Watch new tickets` | As designed |
| Sentence case labels | Trigger, action and search titles in title case, because Zapier's publishing checks require it. Fields, help and errors stay sentence case | As designed | Parameter and option names in title case, because n8n's strict lint, which its review requires, refuses sentence case |
| Team, project and org unit as three inputs | As designed | One Belongs to choice (Company, Team, Project, Org unit) | One Belongs to choice (Company, Team, Project, Org unit) |
| Webhook events all picked by default | Optional, and empty means every event of the family | As designed | As designed |
| Signature check | Verified, a bad one halts the run | Not possible: Make gives the app the parsed body only. The trigger's address must stay private | Verified, a bad one is refused with 401 |
| Switching off treats 404 as success | As designed | Lists the token's own webhooks first, and deletes only one still there | As designed |
| Sample data | As designed | As designed | None: n8n has no way for a webhook trigger to fetch samples |
| Deduplication on `id` | Not confirmed for REST hooks, so a retried delivery may run the Zap twice | None. `id` is in every bundle to filter on | None. The README adds n8n's Remove Duplicates node on `id` |
| Custom fields offered as fields | On Create ticket. Update ticket only when the ticket key is typed rather than mapped | A list of custom field and value | A list of custom field and value |
| Find ticket returns nothing on 404 | As designed | Get a ticket stops with "No ticket found", so the scenario needs an error handler to ignore it | As designed |
| A call no action covers | Not offered | **Make an API call**, the universal module Make asks of every app it reviews. The path is always under the public API address, so the token cannot be sent anywhere else | n8n's own HTTP Request node, with the Cleo Board credential |
| 429 waits Retry-After | As designed | Make retries on its own schedule | Waits at most 60 seconds, once |
| Connection labelled `{name} at {companyName}` | As designed | As designed | n8n names credentials itself |
