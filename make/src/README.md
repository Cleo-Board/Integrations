# Cleo Board

Start scenarios from Cleo Board webhook events, and create, update, move, comment on and find Cleo Board tickets,
and report repository deployments.

## Connect

Both ways of connecting ask first for the **public API address**: where Cleo Board's public API answers, such as
`https://api.staging.cleoboard.com`. It is not the address you open Cleo Board at. Cleo Board's Information Center
shows it under Public API, and you can paste it as it is shown there, `/api/public/v1` and all.

- **Sign in with Cleo Board** (recommended): Make opens Cleo Board, where you sign in, pick the company and approve
  the Read, Write and Webhooks scopes. Keep Webhooks ticked if you use triggers. You can see and revoke the
  connection on Connected AI apps in Cleo Board, which also deletes the webhooks it made.
- **Personal access token**: make one on Connected AI apps in Cleo Board, with the Read, Write and Webhooks scopes,
  and paste it. It starts `pmt_pat_`.

Either way the scenario acts as you, with your permissions in that one company, and the company's public API must be
switched on. The connection is named after you and your company once Cleo Board accepts it. The Information Center's
Public API section explains connections and scopes.

## Triggers

Each trigger makes a webhook in Cleo Board when you create it in Make, named `Make:` and the trigger's name, and
deletes it when you delete it. Your company's webhook pages show it.

- **Watch new tickets**, **Watch ticket workflow status changes** and **Watch new comments** start on that one webhook
  event.
- **Watch tickets**, **Watch comments**, **Watch projects**, **Watch portfolios**, **Watch releases**, **Watch decision
  logs**, **Watch approval proposals**, **Watch Work Exchange**, **Watch dependencies** and **Watch products** start on
  the webhook events of that family you pick. All of them are picked to begin with.

For every trigger you choose what the webhook belongs to: the whole company, a team, a project or an org unit. A
webhook is sent only the webhook events about what it belongs to. Making one for the company needs Manage webhooks in
Cleo Board, and one for a team, project or org unit needs the right to edit it. Ticket descriptions and comment text
are left out unless you include them.

Each bundle is the webhook event as Cleo Board sent it. Its `id` is the same for every webhook a change goes to, so
filter on it if two of your scenarios must not act on the same change twice.

Make does not check the signature Cleo Board puts on each webhook event, because Make does not give an app the body
exactly as it arrived. Anybody who learns a trigger's webhook address could send it something, so keep the address to
yourself.

## Actions

- **Create a ticket**: a ticket on a team's board, in Triage like every new ticket.
- **Update a ticket**: changes only the fields you fill in. Assignees replace everybody assigned before.
- **Move a ticket**: to another workflow status, with a discard reason when you move it to Discarded.
- **Add a comment**: in a ticket's General discussion section, or the one you name.
- **Add a sub ticket**: on a ticket, with a title and a sub ticket type.
- **Report a repository deployment**: tells Cleo Board that your own system deployed something, by its commit, ticket keys
  or pull requests, so the completed tickets in it go live. Needs you to own the team, or to hold Manage inbound webhooks
  in Cleo Board. The tickets change a few seconds later, and **Problem** says why when none of them will.
- **Search tickets**: tickets whose title, summary or ticket key holds the text, the newest change first.
- **Search people**: the person who signs in with that email. Needs View accounts in Cleo Board.
- **Search teams**: teams whose name or key holds the text.
- **Get a ticket**: by ticket key, such as `eng-142`, or id. When no ticket has that ticket key or id the module stops
  with an error, so add an error handler that ignores it if your scenario should carry on.

**Make an API call** makes any call in the public API that no other module covers. Type the path after your public API
address, such as `/api/public/v1/teams`. The Information Center lists every call under Public API.

Custom fields are a list of custom field and value, each value written as text.

When Cleo Board refuses a call, the module shows Cleo Board's own message. When it is getting too many calls, Make
waits and tries again later.
