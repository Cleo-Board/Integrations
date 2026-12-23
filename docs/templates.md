# Zap, scenario and workflow templates

Three ready-made flows, offered on every platform in that platform's own kind of template:

| Flow | Starts on | Ends with |
|---|---|---|
| Form response to ticket | A form response | A ticket in a team's Triage |
| Completed ticket to sheet | A ticket moving to Completed | A row in Google Sheets |
| Shipped release to email | A release becoming Released | An email from Gmail |

n8n takes a template as a file, so those are in `n8n/templates/`. Zapier and Make have no file to submit: a person builds
each one in the platform's own editor from the settings below, once the app is public there. `npm test` in each app
checks the names and mapped fields here against the app, so change this file when an app changes.

Two rules hold on every platform:

- **Filter on what changed, not on what is.** Use `data.changes.status.new`. Shipping a release can send two webhook
  events, Releasing then Released, and `data.release.status` already says `Released` in both, so filtering on it can send
  the email twice.
- **The sample webhook event is not the one to filter on.** Cleo Board's sample release and ticket show other statuses, so
  a test run stops at the filter. Make a real change to see the whole flow run.

## Zapier

Only a public or Beta app can be used in a Zap template, so these wait for Zapier's approval. Build each in the
[Zap template creator](https://zapier.com/webintent/create-template), choose **Save Draft**, make a Zap from it, switch it on
and run it, then choose **Submit for Review**. Leave every setting that is not listed empty: each person fills in their own.
The editor has no account connected, so a list such as Team, a form's questions and a sheet's columns are never there to
fill in.

### Form response to ticket

- **Title:** Create Cleo Board tickets from new Google Forms responses
- **Description:** Requests that arrive through a form are easy to lose in a spreadsheet nobody opens. This automation creates a ticket in Cleo Board for every new Google Forms response, so each one lands in a team's Triage and gets looked at. *Note: Choose the team, the ticket type and which question becomes the title during setup.*

| Step | App | Event | Setting | Set to |
|---|---|---|---|---|
| 1 | Google Forms | New Form Response | | |
| 2 | Cleo Board | Create Ticket | Summary | From a Google Forms response. |

### Completed ticket to sheet

- **Title:** Add newly completed Cleo Board tickets to Google Sheets as rows
- **Description:** Reporting on finished work means copying it into a spreadsheet by hand. This automation adds a row to Google Sheets each time a ticket moves to Completed in Cleo Board, with the details you choose, such as its ticket key, title and link. *Note: Add a heading for each detail to the first row of the sheet before setup. A ticket completed twice adds two rows.*

| Step | App | Event | Setting | Set to |
|---|---|---|---|---|
| 1 | Cleo Board | Ticket Workflow Status Changed | | |
| 2 | Filter by Zapier | Only continue if... | Field | `{{1__data__changes__status__new}}` |
| 2 | Filter by Zapier | Only continue if... | Condition | (Text) Exactly matches |
| 2 | Filter by Zapier | Only continue if... | Value | Completed |
| 3 | Google Sheets | Create Spreadsheet Row | | |

A person maps the columns once they have picked a sheet. The useful ones are `{{1__data__ticket__key}}`,
`{{1__data__ticket__title}}`, `{{1__data__ticket__ticketType}}`, `{{1__data__ticket__team__name}}`,
`{{1__timestamp}}` and `{{1__data__ticket__url}}`.

### Shipped release to email

- **Title:** Send Gmail emails for newly shipped Cleo Board releases
- **Description:** Support, sales and customers want to know the moment something ships. This automation sends an email from Gmail each time a release becomes Released in Cleo Board, with its name, its owner team and where to open it. *Note: Choose who to email during setup.*

| Step | App | Event | Setting | Set to |
|---|---|---|---|---|
| 1 | Cleo Board | Release Webhook Event | Webhook events | Status changed |
| 2 | Filter by Zapier | Only continue if... | Field | `{{1__data__changes__status__new}}` |
| 2 | Filter by Zapier | Only continue if... | Condition | (Text) Exactly matches |
| 2 | Filter by Zapier | Only continue if... | Value | Released |
| 3 | Gmail | Send Email | Subject | `{{1__data__release__name}}` has shipped |
| 3 | Gmail | Send Email | Body | `{{1__data__release__name}}` shipped. Owner team: `{{1__data__release__ownerTeam__name}}`. Open it in Cleo Board: `{{1__data__release__url}}` |

The trigger's sample is a release being created, so the editor does not list the filter's field. Type it in as it is
written here, which Zapier calls a custom pill.

## Make

In Make, choose **Templates**, **New template**, and build each one. Tick **Use in Wizard** for the settings marked so,
and **Use as a default value** too for those with a value. Save it, make a scenario from it and run it, then choose
**Publish**. **Request approval** puts it in Make's public library, which needs the app to be public first. The template
description goes under **Set up a template**.

### Form response to ticket

- **Title:** Create Cleo Board tickets from Google Forms responses
- **Description:** Creates a ticket in Cleo Board for every new Google Forms response, so each request lands in a team's Triage. Choose the form, the team and the ticket type, then map the question that becomes the title.

| Module | App | Module name | Setting | Set to | Use in Wizard |
|---|---|---|---|---|---|
| 1 | Google Forms | Watch Responses | Form ID | | Yes |
| 2 | Cleo Board | Create a ticket | Team | | Yes |
| 2 | Cleo Board | Create a ticket | Title | | Yes |
| 2 | Cleo Board | Create a ticket | Ticket type | | Yes |
| 2 | Cleo Board | Create a ticket | Summary | From a Google Forms response. | No |

### Completed ticket to sheet

- **Title:** Add completed Cleo Board tickets to Google Sheets
- **Description:** Adds a row to Google Sheets each time a ticket moves to Completed in Cleo Board, with its ticket key, title, ticket type, team, when it was completed and a link. Give the sheet those six headings in that order first. A ticket completed twice adds two rows.

| Module | App | Module name | Setting | Set to | Use in Wizard |
|---|---|---|---|---|---|
| 1 | Cleo Board | Watch ticket workflow status changes | Belongs to | | Yes |
| Filter | | Only Completed | Condition | `{{1.data.changes.status.new}}` Equal to Completed | No |
| 2 | Google Sheets | Add a Row | Spreadsheet ID | | Yes |
| 2 | Google Sheets | Add a Row | Sheet Name | | Yes |
| 2 | Google Sheets | Add a Row | Values | `{{1.data.ticket.key}}`, `{{1.data.ticket.title}}`, `{{1.data.ticket.ticketType}}`, `{{1.data.ticket.team.name}}`, `{{1.timestamp}}`, `{{1.data.ticket.url}}` | No |
| 2 | Google Sheets | Add a Row | Value input option | Raw | No |

Raw matters: with User entered, Google Sheets runs a ticket title that starts with an equals sign as a formula.

### Shipped release to email

- **Title:** Email people when a Cleo Board release ships
- **Description:** Sends an email from Gmail each time a release becomes Released in Cleo Board, with its name, its owner team and a link. Choose who to email, and which team, project or org unit the releases belong to.

| Module | App | Module name | Setting | Set to | Use in Wizard |
|---|---|---|---|---|---|
| 1 | Cleo Board | Watch releases | Webhook events | Status changed | No |
| 1 | Cleo Board | Watch releases | Belongs to | | Yes |
| Filter | | Only Released | Condition | `{{1.data.changes.status.new}}` Equal to Released | No |
| 2 | Gmail | Send an email | To | | Yes |
| 2 | Gmail | Send an email | Subject | `{{1.data.release.name}}` has shipped | No |
| 2 | Gmail | Send an email | Content | `{{1.data.release.name}}` shipped. Owner team: `{{1.data.release.ownerTeam.name}}`. Open it in Cleo Board: `{{1.data.release.url}}` | No |

## n8n

Each file is a whole workflow with its own setup instructions on the canvas. Import one with **Import from file** in the
workflow's menu.

| File | What it adds to the flow |
|---|---|
| `n8n/templates/form-to-ticket.json` | Uses n8n's own form. A request with the same title as an open ticket becomes a comment on it |
| `n8n/templates/completed-ticket-to-sheet.json` | Keeps one row for each ticket, however often it is completed |
| `n8n/templates/shipped-release-to-email.json` | Drops a webhook event that arrives twice |

n8n's library refuses a trigger joined to a single action, so each does more than its Zapier and Make versions. All three
were run in n8n 3.7.4 with this package, against stand-ins for Cleo Board, Google Sheets and Gmail.

To submit one, sign in to the [Creator portal](https://creators.n8n.io/login) and send the JSON with a picture of the
workflow, which n8n asks for when a template uses a community node. A new creator can have one template in review at a
time, so send `form-to-ticket.json` first. The package has to be on npm by then.
