# Webhook event catalog

Generated from code by `WebhookCatalog.ToMarkdown` and checked by `WebhookEventFamilyTests`. Do not edit by hand: change the event definitions (`WebhookEvents`), the payload types (`WebhookPayloadModels`) or the samples (`WebhookSamples`), then run the tests with `UPDATE_WEBHOOK_CATALOG=1` to rewrite this file. The same catalog, with the JSON schema of every event, is on each webhook's **Events** tab.

## Versioning

Every body carries `schemaVersion`. The current version is 3.

- Adding a field, or a new event, is never breaking and never changes the version. Receivers must ignore fields they do not know.
- Removing or renaming a field, or changing what one means, ships as a new version.
- Every webhook stays on the version it was made with until an admin moves it.
- An older version keeps being sent for 12 months after the version that replaces it ships.

| Version | Status | Released | Sent until |
|---|---|---|---|
| 2 | Supported | 2026-11-04 | 2027-11-28 |
| 3 | Current | 2026-11-28 | No end date |

What each version changed:

- Version 3: Renames the ticket's `category` to `ticketType`, and the `changes` fields `category`, `qualityCategory` and `subCategory` to `ticketType`, `qualitySubType` and `subType`. Version 2 still sends the old names.

## The envelope

Every event is posted as one JSON object, signed the Standard Webhooks way (`webhook-id`, `webhook-timestamp`, `webhook-signature`):

- `id`: `evt_` and the change's id, the same for every webhook the change goes to.
- `type`: the event, one of the names below. Switch on it.
- `schemaVersion`, `timestamp` (when the change happened, UTC) and `companyId`.
- `sample`: present and `true` only on a body sent by the Send sample button.
- `data.actor`: who made the change (`person`, `agent` or `system`), and `via` when a person used an AI app.
- `data.subject`: what the event is about, whatever its kind (`type`, `id`, `key`, `name`, `url`). A comment's subject is what it sits on.
- `data.changes`: each changed field with its `old` and `new` value. Empty when the event changes no field.
- One or more members describing the subject in full (`ticket`, `project`, `release` and so on), listed per event below.

A ticket's `description` travels only when the webhook includes ticket descriptions. A comment's `body`, an approver's `note` and the `notes` on a Work Exchange request travel only when it includes comment text.

## Filters

A webhook can be limited to some teams, projects, portfolios, products and releases; an empty list means every one. Each event is narrowed by what it is about: a ticket event by the ticket's team, a project event by the project, a release event by the release. A comment follows what it sits on, a decision passes when anything it is attached to passes, and an approval follows the team, project or portfolio it was proposed in. An event that names none of these passes every webhook.

A webhook can also have a ticket filter: Find conditions on tickets, such as a project, a tag or a custom field value, that a ticket must all pass. Every event narrowed by `tickets` below is then sent only while its ticket passes them, and the change that takes a ticket out of the filter is sent as its last event. The filter is judged when the change happens, by the ticket as it is then, and again every hour for every ticket: a ticket that joined or left it with no change that is an event, such as by a relative date passing, is sent `ticket.entered_filter` or `ticket.left_filter` when the webhook subscribes to them. Each of those has its own `id`, for one webhook.

A webhook sent `ticket.updated` can be limited to some of its fields, named as they are in `data.changes`: `title`, `summary`, `description`, `ticketType`, `qualitySubType`, `subType`, `effortEstimateEngDays`, `idleTimeEstimateCalendarDays`, `parallelEngineers`, `targetStartDate`, `requestedEndDate`, `strictness`, `project`, `tags`, `productComponents`, `customField`, `agentRank`, `rank`, `board`. Every other ticket change is an event of its own.

## Tickets

Work items on a team's board.

| Event | Name | When | Narrowed by | Carries |
|---|---|---|---|---|
| `ticket.created` | Ticket created | A ticket was raised on a team's board. | teams, tickets | `ticket` |
| `ticket.status_changed` | Status changed | A ticket moved to another workflow status. | teams, tickets | `ticket` |
| `ticket.assignees_changed` | Assignees changed | Someone was added to or removed from a ticket. | teams, tickets | `ticket` |
| `ticket.updated` | Ticket edited | A ticket's title, summary, description, ticket type, plan, dates, strictness, projects, tags, product components or custom fields changed, an agent gave it an agent rank, or agent ranks moved it in the backlog. | teams, tickets | `ticket` |
| `ticket.blocked` | Ticket blocked | A ticket started waiting on something unresolved. | teams, tickets | `ticket` |
| `ticket.unblocked` | Ticket unblocked | Everything a ticket waited on was resolved. | teams, tickets | `ticket` |
| `ticket.transferred` | Ticket transferred | A ticket moved to another team. Sent to webhooks on either team. | teams, tickets | `ticket` |
| `ticket.rag_posted` | Rag status posted | Someone posted a red, amber or green status on a ticket. | teams, tickets | `ticket` |
| `ticket.pull_request_linked` | Pull request linked | A connected repository attached a pull request to a ticket. | teams, tickets | `ticket` |
| `ticket.deleted` | Ticket deleted | A ticket was deleted. | teams, tickets | `ticket` |
| `ticket.entered_filter` | Entered ticket filter | A ticket started matching the webhook's ticket filter with no change that sent a webhook event, such as a relative date passing or a plan run moving its projected date. Found by the hourly re-check, and sent only to a webhook with a ticket filter. | teams, tickets | `ticket` |
| `ticket.left_filter` | Left ticket filter | A ticket stopped matching the webhook's ticket filter with no change that sent a webhook event, such as a relative date passing or a plan run moving its projected date. Found by the hourly re-check, and sent only to a webhook with a ticket filter. Its last webhook event until it matches again. | teams, tickets | `ticket` |

<details>
<summary><code>ticket.created</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "ticket.created",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "changes": {
      "title": {
        "old": null,
        "new": "Ship the checkout"
      }
    }
  }
}
```

</details>

<details>
<summary><code>ticket.status_changed</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "ticket.status_changed",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "changes": {
      "status": {
        "old": "Backlog",
        "new": "InProgress"
      }
    }
  }
}
```

</details>

<details>
<summary><code>ticket.assignees_changed</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "ticket.assignees_changed",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "changes": {
      "assignees": {
        "added": [
          {
            "id": "0199a000-0000-7000-8000-000000000003",
            "name": "Ben Builder"
          }
        ],
        "removed": []
      }
    }
  }
}
```

</details>

<details>
<summary><code>ticket.updated</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "ticket.updated",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "changes": {
      "ticketType": {
        "old": "Technical",
        "new": "Feature"
      }
    }
  }
}
```

</details>

<details>
<summary><code>ticket.blocked</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "ticket.blocked",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "changes": {
      "blockedBy": {
        "old": null,
        "new": "Dependency"
      }
    }
  }
}
```

</details>

<details>
<summary><code>ticket.unblocked</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "ticket.unblocked",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "changes": {
      "blockedBy": {
        "old": null,
        "new": "Dependency"
      }
    }
  }
}
```

</details>

<details>
<summary><code>ticket.transferred</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "ticket.transferred",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "changes": {
      "team": {
        "old": {
          "id": "0199a000-0000-7000-8000-000000000004",
          "name": "Checkout"
        },
        "new": {
          "id": "0199a000-0000-7000-8000-000000000005",
          "name": "Platform"
        }
      }
    }
  }
}
```

</details>

<details>
<summary><code>ticket.rag_posted</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "ticket.rag_posted",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "changes": {
      "rag": {
        "old": null,
        "new": "Amber"
      }
    }
  }
}
```

</details>

<details>
<summary><code>ticket.pull_request_linked</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "ticket.pull_request_linked",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "changes": {
      "pullRequest": {
        "old": "CHK-42",
        "new": "https://github.com/example/shop/pull/7"
      }
    }
  }
}
```

</details>

<details>
<summary><code>ticket.deleted</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "ticket.deleted",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": null,
      "title": "Ship the checkout",
      "summary": null,
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": null,
      "deleted": true
    },
    "changes": {
      "title": {
        "old": "Ship checkout",
        "new": null
      }
    }
  }
}
```

</details>

<details>
<summary><code>ticket.entered_filter</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "ticket.entered_filter",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "system",
      "id": null,
      "name": null,
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "changes": {}
  }
}
```

</details>

<details>
<summary><code>ticket.left_filter</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "ticket.left_filter",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "system",
      "id": null,
      "name": null,
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "changes": {}
  }
}
```

</details>

## Comments

Discussion on tickets, projects and decisions. The text travels only when the webhook includes comment text.

| Event | Name | When | Narrowed by | Carries |
|---|---|---|---|---|
| `comment.created` | Comment added | Someone commented on a ticket, project or decision. | teams, projects, portfolios, products, releases, tickets | `comment`, `ticket` (sometimes), `project` (sometimes), `decision` (sometimes) |
| `comment.edited` | Comment edited | A comment on a ticket, project or decision was edited. | teams, projects, portfolios, products, releases, tickets | `comment`, `ticket` (sometimes), `project` (sometimes), `decision` (sometimes) |
| `comment.deleted` | Comment deleted | A comment on a ticket, project or decision was deleted. | teams, projects, portfolios, products, releases, tickets | `comment`, `ticket` (sometimes), `project` (sometimes), `decision` (sometimes) |

<details>
<summary><code>comment.created</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "comment.created",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "comment": {
      "id": "0199a000-0000-7000-8000-00000000000e",
      "topic": "General",
      "replyToCommentId": null,
      "body": "<p>Can we ship this before the freeze?</p>",
      "parent": {
        "type": "ticket",
        "id": "0199a000-0000-7000-8000-000000000006",
        "key": "CHK-42",
        "name": "Ship the checkout",
        "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
      },
      "deleted": false
    },
    "changes": {}
  }
}
```

</details>

<details>
<summary><code>comment.edited</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "comment.edited",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "comment": {
      "id": "0199a000-0000-7000-8000-00000000000e",
      "topic": "General",
      "replyToCommentId": null,
      "body": "<p>Can we ship this before the freeze?</p>",
      "parent": {
        "type": "ticket",
        "id": "0199a000-0000-7000-8000-000000000006",
        "key": "CHK-42",
        "name": "Ship the checkout",
        "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
      },
      "deleted": false
    },
    "changes": {}
  }
}
```

</details>

<details>
<summary><code>comment.deleted</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "comment.deleted",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "comment": {
      "id": "0199a000-0000-7000-8000-00000000000e",
      "topic": "General",
      "replyToCommentId": null,
      "parent": {
        "type": "ticket",
        "id": "0199a000-0000-7000-8000-000000000006",
        "key": "CHK-42",
        "name": "Ship the checkout",
        "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
      },
      "deleted": true
    },
    "changes": {}
  }
}
```

</details>

## Projects

Projects, their phases, dates and health calls.

| Event | Name | When | Narrowed by | Carries |
|---|---|---|---|---|
| `project.created` | Project created | A project was created. | projects | `project` |
| `project.updated` | Project edited | A project's name or details changed. | projects | `project` |
| `project.dates_changed` | Project dates changed | A project's or a phase's dates moved. | projects | `project` |
| `project.phase_added` | Phase added | A phase was added to a project. | projects | `project` |
| `project.phase_removed` | Phase removed | A phase was removed from a project. | projects | `project` |
| `project.portfolio_changed` | Portfolio changed | A project joined or left a portfolio. | projects | `project` |
| `project.rag_posted` | Rag status posted | Someone posted a red, amber or green status on a project or phase. | projects | `project` |

<details>
<summary><code>project.created</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "project.created",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "project",
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008"
    },
    "project": {
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "summary": "A checkout customers finish.",
      "portfolio": {
        "id": "0199a000-0000-7000-8000-00000000000a",
        "name": "Growth"
      },
      "phase": null,
      "start": "2026-10-05",
      "end": "2026-12-18",
      "rag": "Green",
      "archived": false,
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008",
      "deleted": false
    },
    "changes": {
      "name": {
        "old": null,
        "new": "Checkout rebuild"
      }
    }
  }
}
```

</details>

<details>
<summary><code>project.updated</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "project.updated",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "project",
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008"
    },
    "project": {
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "summary": "A checkout customers finish.",
      "portfolio": {
        "id": "0199a000-0000-7000-8000-00000000000a",
        "name": "Growth"
      },
      "phase": null,
      "start": "2026-10-05",
      "end": "2026-12-18",
      "rag": "Green",
      "archived": false,
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008",
      "deleted": false
    },
    "changes": {}
  }
}
```

</details>

<details>
<summary><code>project.dates_changed</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "project.dates_changed",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "project",
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008"
    },
    "project": {
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "summary": "A checkout customers finish.",
      "portfolio": {
        "id": "0199a000-0000-7000-8000-00000000000a",
        "name": "Growth"
      },
      "phase": {
        "id": "0199a000-0000-7000-8000-000000000009",
        "name": "Build"
      },
      "start": "2026-10-05",
      "end": "2026-12-18",
      "rag": "Green",
      "archived": false,
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008",
      "deleted": false
    },
    "changes": {
      "dates": {
        "old": "Build: 2026-11-02 to 2026-11-27",
        "new": "Build: 2026-11-02 to 2026-12-04"
      }
    }
  }
}
```

</details>

<details>
<summary><code>project.phase_added</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "project.phase_added",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "project",
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008"
    },
    "project": {
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "summary": "A checkout customers finish.",
      "portfolio": {
        "id": "0199a000-0000-7000-8000-00000000000a",
        "name": "Growth"
      },
      "phase": {
        "id": "0199a000-0000-7000-8000-000000000009",
        "name": "Build"
      },
      "start": "2026-10-05",
      "end": "2026-12-18",
      "rag": "Green",
      "archived": false,
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008",
      "deleted": false
    },
    "changes": {
      "phase": {
        "old": null,
        "new": "Build"
      }
    }
  }
}
```

</details>

<details>
<summary><code>project.phase_removed</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "project.phase_removed",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "project",
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008"
    },
    "project": {
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "summary": "A checkout customers finish.",
      "portfolio": {
        "id": "0199a000-0000-7000-8000-00000000000a",
        "name": "Growth"
      },
      "phase": {
        "id": "0199a000-0000-7000-8000-000000000009",
        "name": "Build"
      },
      "start": "2026-10-05",
      "end": "2026-12-18",
      "rag": "Green",
      "archived": false,
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008",
      "deleted": false
    },
    "changes": {
      "phase": {
        "old": "Build",
        "new": null
      }
    }
  }
}
```

</details>

<details>
<summary><code>project.portfolio_changed</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "project.portfolio_changed",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "project",
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008"
    },
    "project": {
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "summary": "A checkout customers finish.",
      "portfolio": {
        "id": "0199a000-0000-7000-8000-00000000000a",
        "name": "Growth"
      },
      "phase": null,
      "start": "2026-10-05",
      "end": "2026-12-18",
      "rag": "Green",
      "archived": false,
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008",
      "deleted": false
    },
    "changes": {
      "portfolio": {
        "old": null,
        "new": {
          "id": "0199a000-0000-7000-8000-00000000000a",
          "name": "Growth"
        }
      }
    }
  }
}
```

</details>

<details>
<summary><code>project.rag_posted</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "project.rag_posted",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "project",
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008"
    },
    "project": {
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "summary": "A checkout customers finish.",
      "portfolio": {
        "id": "0199a000-0000-7000-8000-00000000000a",
        "name": "Growth"
      },
      "phase": null,
      "start": "2026-10-05",
      "end": "2026-12-18",
      "rag": "Green",
      "archived": false,
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008",
      "deleted": false
    },
    "changes": {
      "rag": {
        "old": null,
        "new": "Amber"
      }
    }
  }
}
```

</details>

## Portfolios

Groups of projects.

| Event | Name | When | Narrowed by | Carries |
|---|---|---|---|---|
| `portfolio.created` | Portfolio created | A portfolio was created. | portfolios | `portfolio` |
| `portfolio.updated` | Portfolio edited | A portfolio's details or owners changed. | portfolios | `portfolio` |

<details>
<summary><code>portfolio.created</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "portfolio.created",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "portfolio",
      "id": "0199a000-0000-7000-8000-00000000000a",
      "key": "growth",
      "name": "Growth",
      "url": "https://app.example.com/portfolios/0199a000-0000-7000-8000-00000000000a"
    },
    "portfolio": {
      "id": "0199a000-0000-7000-8000-00000000000a",
      "key": "growth",
      "name": "Growth",
      "archived": false,
      "url": "https://app.example.com/portfolios/0199a000-0000-7000-8000-00000000000a"
    },
    "changes": {
      "name": {
        "old": null,
        "new": "Checkout rebuild"
      }
    }
  }
}
```

</details>

<details>
<summary><code>portfolio.updated</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "portfolio.updated",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "portfolio",
      "id": "0199a000-0000-7000-8000-00000000000a",
      "key": "growth",
      "name": "Growth",
      "url": "https://app.example.com/portfolios/0199a000-0000-7000-8000-00000000000a"
    },
    "portfolio": {
      "id": "0199a000-0000-7000-8000-00000000000a",
      "key": "growth",
      "name": "Growth",
      "archived": false,
      "url": "https://app.example.com/portfolios/0199a000-0000-7000-8000-00000000000a"
    },
    "changes": {
      "name": {
        "old": null,
        "new": "Checkout rebuild"
      }
    }
  }
}
```

</details>

## Releases

Work that ships together: status, milestones, go/no-go calls, deployments, notes and scope.

| Event | Name | When | Narrowed by | Carries |
|---|---|---|---|---|
| `release.created` | Release created | A release was created. | releases | `release` |
| `release.status_changed` | Status changed | A release moved to another status. | releases | `release` |
| `release.milestone_reached` | Milestone reached | A release milestone's date arrived. | releases | `release`, `milestone` |
| `release.go_no_go_recorded` | Go/no-go recorded | Someone recorded a go or no-go call on a release. | releases | `release` |
| `release.deployment_recorded` | Deployment recorded | A deployment of a release was recorded. | releases | `release` |
| `release.notes_published` | Notes published | A release's notes went out to the teams' notice boards. | releases | `release` |
| `release.scope_added` | Ticket added to scope | A ticket joined a release. | releases, tickets | `release`, `ticket` |
| `release.scope_removed` | Ticket removed from scope | A ticket left a release, or was carried over to another. | releases, tickets | `release`, `ticket` |
| `release.deployment_planned` | Deployment planned | A deployment was added to a release's deployment plan. | releases | `release` |
| `release.deployment_plan_changed` | Deployment plan changed | A planned deployment was changed or taken out of the plan. | releases | `release` |
| `release.waves_moved` | Waves moved | Rollout waves were moved later, usually after a no-go. | releases | `release` |
| `release.wave_call_opened` | Wave call opened | A go/no-go call was opened on a rollout wave. | releases | `release` |
| `release.wave_call_due` | Wave call due | A rollout wave's required go/no-go call is due tomorrow, or its day arrived without one. | releases | `release` |

<details>
<summary><code>release.created</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "release.created",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "release",
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "release": {
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "status": "Planned",
      "targetDate": "2026-11-20",
      "ownerTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "changes": {
      "name": {
        "old": null,
        "new": "Checkout rebuild"
      }
    }
  }
}
```

</details>

<details>
<summary><code>release.status_changed</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "release.status_changed",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "release",
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "release": {
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "status": "Planned",
      "targetDate": "2026-11-20",
      "ownerTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "changes": {
      "status": {
        "old": "Backlog",
        "new": "InProgress"
      }
    }
  }
}
```

</details>

<details>
<summary><code>release.milestone_reached</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "release.milestone_reached",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "release",
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "release": {
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "status": "Planned",
      "targetDate": "2026-11-20",
      "ownerTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "milestone": {
      "id": "0199a000-0000-7000-8000-00000000000c",
      "name": "Code freeze",
      "date": "2026-11-13"
    },
    "changes": {
      "milestone": {
        "old": null,
        "new": "Code freeze · 2026-11-13"
      }
    }
  }
}
```

</details>

<details>
<summary><code>release.go_no_go_recorded</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "release.go_no_go_recorded",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "release",
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "release": {
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "status": "Planned",
      "targetDate": "2026-11-20",
      "ownerTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "changes": {
      "goNoGo": {
        "old": "Ready",
        "new": "Go"
      }
    }
  }
}
```

</details>

<details>
<summary><code>release.deployment_recorded</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "release.deployment_recorded",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "release",
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "release": {
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "status": "Planned",
      "targetDate": "2026-11-20",
      "ownerTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "changes": {
      "deployment": {
        "old": null,
        "new": "production: Success"
      }
    }
  }
}
```

</details>

<details>
<summary><code>release.notes_published</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "release.notes_published",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "release",
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "release": {
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "status": "Planned",
      "targetDate": "2026-11-20",
      "ownerTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "changes": {
      "notes": {
        "old": null,
        "new": "Checkout 3.2 release notes"
      }
    }
  }
}
```

</details>

<details>
<summary><code>release.scope_added</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "release.scope_added",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "release",
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "release": {
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "status": "Planned",
      "targetDate": "2026-11-20",
      "ownerTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "changes": {
      "scope": {
        "old": null,
        "new": "Committed"
      }
    }
  }
}
```

</details>

<details>
<summary><code>release.scope_removed</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "release.scope_removed",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "release",
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "release": {
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "status": "Planned",
      "targetDate": "2026-11-20",
      "ownerTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "changes": {
      "scope": {
        "old": "Committed",
        "new": null
      }
    }
  }
}
```

</details>

<details>
<summary><code>release.deployment_planned</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "release.deployment_planned",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "release",
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "release": {
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "status": "Planned",
      "targetDate": "2026-11-20",
      "ownerTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "changes": {
      "plannedDeployment": {
        "old": null,
        "new": "Payments API to Production (1, 5, 10, 50, 100%)"
      }
    }
  }
}
```

</details>

<details>
<summary><code>release.deployment_plan_changed</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "release.deployment_plan_changed",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "release",
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "release": {
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "status": "Planned",
      "targetDate": "2026-11-20",
      "ownerTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "changes": {
      "plannedDeployment": {
        "old": "Payments API to Production (1, 10, 100%)",
        "new": "Payments API to Production (1, 5, 10, 50, 100%)"
      }
    }
  }
}
```

</details>

<details>
<summary><code>release.waves_moved</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "release.waves_moved",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "release",
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "release": {
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "status": "Planned",
      "targetDate": "2026-11-20",
      "ownerTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "changes": {
      "waves": {
        "old": null,
        "new": "3 waves 1 working day later: Fraud scoring flags too much"
      }
    }
  }
}
```

</details>

<details>
<summary><code>release.wave_call_opened</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "release.wave_call_opened",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "release",
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "release": {
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "status": "Planned",
      "targetDate": "2026-11-20",
      "ownerTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "changes": {
      "waveCall": {
        "old": null,
        "new": "the 1% wave of Payments API to Production"
      }
    }
  }
}
```

</details>

<details>
<summary><code>release.wave_call_due</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "release.wave_call_due",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "release",
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "release": {
      "id": "0199a000-0000-7000-8000-00000000000b",
      "key": "checkout-3-2",
      "name": "Checkout 3.2",
      "status": "Planned",
      "targetDate": "2026-11-20",
      "ownerTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "url": "https://app.example.com/releases/0199a000-0000-7000-8000-00000000000b"
    },
    "changes": {
      "waveCall": {
        "old": null,
        "new": "Due tomorrow: the 1% wave of Payments API to Production"
      }
    }
  }
}
```

</details>

## Decisions

Decision logs: replies and conclusions.

| Event | Name | When | Narrowed by | Carries |
|---|---|---|---|---|
| `decision.reply_added` | Reply added | Someone replied to a decision, or changed their reply. | teams, projects, portfolios, products, releases | `decision` |
| `decision.concluded` | Decision concluded | A decision was concluded. | teams, projects, portfolios, products, releases | `decision` |

<details>
<summary><code>decision.reply_added</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "decision.reply_added",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "decision",
      "id": "0199a000-0000-7000-8000-00000000000d",
      "key": null,
      "name": "Which payment provider",
      "url": "https://app.example.com/decisions/0199a000-0000-7000-8000-00000000000d"
    },
    "decision": {
      "id": "0199a000-0000-7000-8000-00000000000d",
      "title": "Which payment provider",
      "result": "Pending",
      "concludedAt": null,
      "url": "https://app.example.com/decisions/0199a000-0000-7000-8000-00000000000d"
    },
    "changes": {
      "reply": {
        "old": null,
        "new": "Agree"
      }
    }
  }
}
```

</details>

<details>
<summary><code>decision.concluded</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "decision.concluded",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "decision",
      "id": "0199a000-0000-7000-8000-00000000000d",
      "key": null,
      "name": "Which payment provider",
      "url": "https://app.example.com/decisions/0199a000-0000-7000-8000-00000000000d"
    },
    "decision": {
      "id": "0199a000-0000-7000-8000-00000000000d",
      "title": "Which payment provider",
      "result": "Decided",
      "concludedAt": "2026-10-30T09:00:00Z",
      "url": "https://app.example.com/decisions/0199a000-0000-7000-8000-00000000000d"
    },
    "changes": {
      "result": {
        "old": "Pending",
        "new": "Decided"
      }
    }
  }
}
```

</details>

## Approvals

Approval workflows: steps submitted, approved and sent back, and proposals rejected or completed.

| Event | Name | When | Narrowed by | Carries |
|---|---|---|---|---|
| `approval.step_submitted` | Step submitted | A step of an approval proposal was submitted for review. | teams, projects, portfolios | `approval` |
| `approval.step_approved` | Step approved | An approver approved a step. | teams, projects, portfolios | `approval` |
| `approval.changes_requested` | Changes requested | An approver sent a step back for changes. | teams, projects, portfolios | `approval` |
| `approval.rejected` | Proposal rejected | An approver rejected a proposal. | teams, projects, portfolios | `approval` |
| `approval.completed` | Proposal completed | The last step was approved and the proposed portfolio, project, team or ticket now exists. | teams, projects, portfolios | `approval` |

<details>
<summary><code>approval.step_submitted</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "approval.step_submitted",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "approval",
      "id": "0199a000-0000-7000-8000-00000000000f",
      "key": null,
      "name": "Loyalty programme",
      "url": "https://app.example.com/proposals/0199a000-0000-7000-8000-00000000000f"
    },
    "approval": {
      "id": "0199a000-0000-7000-8000-00000000000f",
      "title": "Loyalty programme",
      "targetType": "Project",
      "status": "InReview",
      "step": {
        "id": "0199a000-0000-7000-8000-000000000010",
        "name": "Budget sign off",
        "status": "Submitted"
      },
      "note": null,
      "createdEntity": null,
      "url": "https://app.example.com/proposals/0199a000-0000-7000-8000-00000000000f"
    },
    "changes": {}
  }
}
```

</details>

<details>
<summary><code>approval.step_approved</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "approval.step_approved",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "approval",
      "id": "0199a000-0000-7000-8000-00000000000f",
      "key": null,
      "name": "Loyalty programme",
      "url": "https://app.example.com/proposals/0199a000-0000-7000-8000-00000000000f"
    },
    "approval": {
      "id": "0199a000-0000-7000-8000-00000000000f",
      "title": "Loyalty programme",
      "targetType": "Project",
      "status": "InReview",
      "step": {
        "id": "0199a000-0000-7000-8000-000000000010",
        "name": "Budget sign off",
        "status": "Approved"
      },
      "note": null,
      "createdEntity": null,
      "url": "https://app.example.com/proposals/0199a000-0000-7000-8000-00000000000f"
    },
    "changes": {}
  }
}
```

</details>

<details>
<summary><code>approval.changes_requested</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "approval.changes_requested",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "approval",
      "id": "0199a000-0000-7000-8000-00000000000f",
      "key": null,
      "name": "Loyalty programme",
      "url": "https://app.example.com/proposals/0199a000-0000-7000-8000-00000000000f"
    },
    "approval": {
      "id": "0199a000-0000-7000-8000-00000000000f",
      "title": "Loyalty programme",
      "targetType": "Project",
      "status": "InReview",
      "step": {
        "id": "0199a000-0000-7000-8000-000000000010",
        "name": "Budget sign off",
        "status": "ChangesRequested"
      },
      "note": "The budget needs a second quote.",
      "createdEntity": null,
      "url": "https://app.example.com/proposals/0199a000-0000-7000-8000-00000000000f"
    },
    "changes": {}
  }
}
```

</details>

<details>
<summary><code>approval.rejected</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "approval.rejected",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "approval",
      "id": "0199a000-0000-7000-8000-00000000000f",
      "key": null,
      "name": "Loyalty programme",
      "url": "https://app.example.com/proposals/0199a000-0000-7000-8000-00000000000f"
    },
    "approval": {
      "id": "0199a000-0000-7000-8000-00000000000f",
      "title": "Loyalty programme",
      "targetType": "Project",
      "status": "Rejected",
      "step": {
        "id": "0199a000-0000-7000-8000-000000000010",
        "name": "Budget sign off",
        "status": "Submitted"
      },
      "note": "The budget needs a second quote.",
      "createdEntity": null,
      "url": "https://app.example.com/proposals/0199a000-0000-7000-8000-00000000000f"
    },
    "changes": {}
  }
}
```

</details>

<details>
<summary><code>approval.completed</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "approval.completed",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "approval",
      "id": "0199a000-0000-7000-8000-00000000000f",
      "key": null,
      "name": "Loyalty programme",
      "url": "https://app.example.com/proposals/0199a000-0000-7000-8000-00000000000f"
    },
    "approval": {
      "id": "0199a000-0000-7000-8000-00000000000f",
      "title": "Loyalty programme",
      "targetType": "Project",
      "status": "Approved",
      "step": {
        "id": "0199a000-0000-7000-8000-000000000010",
        "name": "Budget sign off",
        "status": "Approved"
      },
      "note": null,
      "createdEntity": {
        "type": "Project",
        "id": "0199a000-0000-7000-8000-000000000008"
      },
      "url": "https://app.example.com/proposals/0199a000-0000-7000-8000-00000000000f"
    },
    "changes": {}
  }
}
```

</details>

## Work exchange

Work crossing a team boundary: transfers, planning requests and project to team requests.

| Event | Name | When | Narrowed by | Carries |
|---|---|---|---|---|
| `transfer.created` | Transfer requested | A team asked another team to take a ticket. | teams, tickets | `workExchange`, `ticket` |
| `transfer.answered` | Transfer answered | A team answered a transfer request. | teams, tickets | `workExchange`, `ticket` |
| `planning_request.created` | Planning request made | A team was asked to plan a ticket. | teams, tickets | `workExchange`, `ticket` |
| `planning_request.answered` | Planning request answered | A team accepted or declined a planning request. | teams, tickets | `workExchange`, `ticket` |
| `project_team_request.created` | Project to team request made | A project asked a team for work. | teams, projects | `workExchange`, `project` |
| `project_team_request.answered` | Project to team request answered | A team answered a project's request. | teams, projects | `workExchange`, `project` |

<details>
<summary><code>transfer.created</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "transfer.created",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "workExchange": {
      "kind": "transfer",
      "id": "0199a000-0000-7000-8000-000000000011",
      "fromTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "toTeam": {
        "id": "0199a000-0000-7000-8000-000000000005",
        "name": "Platform"
      },
      "project": null,
      "answer": null,
      "notes": null,
      "operations": false
    },
    "changes": {}
  }
}
```

</details>

<details>
<summary><code>transfer.answered</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "transfer.answered",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "workExchange": {
      "kind": "transfer",
      "id": "0199a000-0000-7000-8000-000000000011",
      "fromTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "toTeam": {
        "id": "0199a000-0000-7000-8000-000000000005",
        "name": "Platform"
      },
      "project": null,
      "answer": "Accepted",
      "notes": "Taking it this cycle.",
      "operations": false
    },
    "changes": {
      "answer": {
        "old": null,
        "new": "Accepted"
      }
    }
  }
}
```

</details>

<details>
<summary><code>planning_request.created</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "planning_request.created",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "workExchange": {
      "kind": "planningRequest",
      "id": "0199a000-0000-7000-8000-000000000011",
      "fromTeam": null,
      "toTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "project": {
        "id": "0199a000-0000-7000-8000-000000000008",
        "name": "Checkout rebuild"
      },
      "answer": null,
      "notes": null,
      "operations": null
    },
    "changes": {}
  }
}
```

</details>

<details>
<summary><code>planning_request.answered</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "planning_request.answered",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "workExchange": {
      "kind": "planningRequest",
      "id": "0199a000-0000-7000-8000-000000000011",
      "fromTeam": null,
      "toTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "project": {
        "id": "0199a000-0000-7000-8000-000000000008",
        "name": "Checkout rebuild"
      },
      "answer": "Accepted",
      "notes": "Taking it this cycle.",
      "operations": null
    },
    "changes": {
      "answer": {
        "old": null,
        "new": "Accepted"
      }
    }
  }
}
```

</details>

<details>
<summary><code>project_team_request.created</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "project_team_request.created",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "project",
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008"
    },
    "project": {
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "summary": "A checkout customers finish.",
      "portfolio": {
        "id": "0199a000-0000-7000-8000-00000000000a",
        "name": "Growth"
      },
      "phase": null,
      "start": "2026-10-05",
      "end": "2026-12-18",
      "rag": "Green",
      "archived": false,
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008",
      "deleted": false
    },
    "workExchange": {
      "kind": "projectTeamRequest",
      "id": "0199a000-0000-7000-8000-000000000011",
      "fromTeam": null,
      "toTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "project": {
        "id": "0199a000-0000-7000-8000-000000000008",
        "name": "Checkout rebuild"
      },
      "answer": null,
      "notes": null,
      "operations": null
    },
    "changes": {}
  }
}
```

</details>

<details>
<summary><code>project_team_request.answered</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "project_team_request.answered",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "project",
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008"
    },
    "project": {
      "id": "0199a000-0000-7000-8000-000000000008",
      "key": "checkout-rebuild",
      "name": "Checkout rebuild",
      "summary": "A checkout customers finish.",
      "portfolio": {
        "id": "0199a000-0000-7000-8000-00000000000a",
        "name": "Growth"
      },
      "phase": null,
      "start": "2026-10-05",
      "end": "2026-12-18",
      "rag": "Green",
      "archived": false,
      "url": "https://app.example.com/projects/0199a000-0000-7000-8000-000000000008",
      "deleted": false
    },
    "workExchange": {
      "kind": "projectTeamRequest",
      "id": "0199a000-0000-7000-8000-000000000011",
      "fromTeam": null,
      "toTeam": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "project": {
        "id": "0199a000-0000-7000-8000-000000000008",
        "name": "Checkout rebuild"
      },
      "answer": "Completed",
      "notes": "We can start in the next cycle.",
      "operations": null
    },
    "changes": {
      "answer": {
        "old": null,
        "new": "Completed"
      }
    }
  }
}
```

</details>

## Dependencies

One ticket waiting on another.

| Event | Name | When | Narrowed by | Carries |
|---|---|---|---|---|
| `dependency.added` | Dependency added | A ticket was recorded as waiting on another. | teams, tickets | `dependency`, `ticket` |
| `dependency.resolved` | Dependency resolved | The work a ticket waited on was completed. | teams, tickets | `dependency`, `ticket` |

<details>
<summary><code>dependency.added</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "dependency.added",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "dependency": {
      "id": "0199a000-0000-7000-8000-000000000012",
      "type": "Finish",
      "dependsOn": {
        "id": "0199a000-0000-7000-8000-000000000007",
        "key": "PLT-7",
        "title": "Upgrade the payment client",
        "team": {
          "id": "0199a000-0000-7000-8000-000000000005",
          "name": "Platform"
        }
      }
    },
    "changes": {
      "dependencyType": {
        "old": null,
        "new": "Finish"
      }
    }
  }
}
```

</details>

<details>
<summary><code>dependency.resolved</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "dependency.resolved",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "ticket",
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "name": "Ship the checkout",
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006"
    },
    "ticket": {
      "id": "0199a000-0000-7000-8000-000000000006",
      "key": "CHK-42",
      "title": "Ship the checkout",
      "summary": "Customers can pay without an account.",
      "description": "<p>Guest checkout behind the new payment client.</p>",
      "status": "InProgress",
      "customStatus": null,
      "ticketType": "Feature",
      "team": {
        "id": "0199a000-0000-7000-8000-000000000004",
        "name": "Checkout"
      },
      "board": "Main",
      "assignees": [
        {
          "id": "0199a000-0000-7000-8000-000000000003",
          "name": "Ben Builder"
        }
      ],
      "closedBy": null,
      "closedAt": null,
      "url": "https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006",
      "deleted": false
    },
    "dependency": {
      "id": "0199a000-0000-7000-8000-000000000012",
      "type": null,
      "dependsOn": {
        "id": "0199a000-0000-7000-8000-000000000007",
        "key": "PLT-7",
        "title": "Upgrade the payment client",
        "team": {
          "id": "0199a000-0000-7000-8000-000000000005",
          "name": "Platform"
        }
      }
    },
    "changes": {}
  }
}
```

</details>

## Products

Product components and change proposals.

| Event | Name | When | Narrowed by | Carries |
|---|---|---|---|---|
| `product.component_added` | Component added | A capability, feature or scenario was added to a product. | products | `product` |
| `product.component_changed` | Component changed | A product component was edited or moved. | products | `product` |
| `product.component_removed` | Component removed | A product component was deleted. | products | `product` |
| `product.proposal_status_changed` | Proposal status changed | A product change proposal was submitted, approved, rejected, applied or otherwise moved. | products | `product` |

<details>
<summary><code>product.component_added</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "product.component_added",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "product",
      "id": "0199a000-0000-7000-8000-000000000013",
      "key": "shop",
      "name": "Shop",
      "url": "https://app.example.com/products/0199a000-0000-7000-8000-000000000013"
    },
    "product": {
      "id": "0199a000-0000-7000-8000-000000000013",
      "key": "shop",
      "name": "Shop",
      "component": {
        "id": "0199a000-0000-7000-8000-000000000014",
        "name": "Guest checkout",
        "type": "Feature"
      },
      "proposal": null,
      "url": "https://app.example.com/products/0199a000-0000-7000-8000-000000000013"
    },
    "changes": {}
  }
}
```

</details>

<details>
<summary><code>product.component_changed</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "product.component_changed",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "product",
      "id": "0199a000-0000-7000-8000-000000000013",
      "key": "shop",
      "name": "Shop",
      "url": "https://app.example.com/products/0199a000-0000-7000-8000-000000000013"
    },
    "product": {
      "id": "0199a000-0000-7000-8000-000000000013",
      "key": "shop",
      "name": "Shop",
      "component": {
        "id": "0199a000-0000-7000-8000-000000000014",
        "name": "Guest checkout",
        "type": "Feature"
      },
      "proposal": null,
      "url": "https://app.example.com/products/0199a000-0000-7000-8000-000000000013"
    },
    "changes": {
      "fields": {
        "old": null,
        "new": "Name, Information"
      }
    }
  }
}
```

</details>

<details>
<summary><code>product.component_removed</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "product.component_removed",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "product",
      "id": "0199a000-0000-7000-8000-000000000013",
      "key": "shop",
      "name": "Shop",
      "url": "https://app.example.com/products/0199a000-0000-7000-8000-000000000013"
    },
    "product": {
      "id": "0199a000-0000-7000-8000-000000000013",
      "key": "shop",
      "name": "Shop",
      "component": {
        "id": "0199a000-0000-7000-8000-000000000014",
        "name": "Guest checkout",
        "type": "Feature"
      },
      "proposal": null,
      "url": "https://app.example.com/products/0199a000-0000-7000-8000-000000000013"
    },
    "changes": {}
  }
}
```

</details>

<details>
<summary><code>product.proposal_status_changed</code> sample</summary>

```json
{
  "id": "evt_0199a000000070008000000000000016",
  "type": "product.proposal_status_changed",
  "schemaVersion": 3,
  "timestamp": "2026-10-30T09:00:00Z",
  "companyId": "0199a000-0000-7000-8000-000000000001",
  "sample": true,
  "data": {
    "actor": {
      "type": "person",
      "id": "0199a000-0000-7000-8000-000000000002",
      "name": "Ada Admin",
      "via": null
    },
    "subject": {
      "type": "product",
      "id": "0199a000-0000-7000-8000-000000000013",
      "key": "shop",
      "name": "Shop",
      "url": "https://app.example.com/products/0199a000-0000-7000-8000-000000000013"
    },
    "product": {
      "id": "0199a000-0000-7000-8000-000000000013",
      "key": "shop",
      "name": "Shop",
      "component": null,
      "proposal": {
        "id": "0199a000-0000-7000-8000-000000000015",
        "name": "Faster checkout"
      },
      "url": "https://app.example.com/products/0199a000-0000-7000-8000-000000000013"
    },
    "changes": {
      "status": {
        "old": "Backlog",
        "new": "InProgress"
      }
    }
  }
}
```

</details>

## Schema

The body schema with every member `data` can carry. Each event's own schema, narrowed to what it carries and marking what is always there, is on the webhook's **Events** tab.

```json
{
  "type": "object",
  "properties": {
    "id": {
      "type": [
        "string",
        "null"
      ]
    },
    "type": {
      "type": [
        "string",
        "null"
      ]
    },
    "schemaVersion": {
      "type": "integer"
    },
    "timestamp": {
      "type": "string",
      "format": "date-time"
    },
    "companyId": {
      "type": "string",
      "format": "uuid"
    },
    "sample": {
      "type": "boolean"
    },
    "data": {
      "type": [
        "object",
        "null"
      ],
      "properties": {
        "actor": {
          "type": [
            "object",
            "null"
          ],
          "properties": {
            "type": {
              "type": [
                "string",
                "null"
              ]
            },
            "id": {
              "type": [
                "string",
                "null"
              ],
              "format": "uuid"
            },
            "name": {
              "type": [
                "string",
                "null"
              ]
            },
            "via": {
              "type": [
                "string",
                "null"
              ]
            }
          }
        },
        "subject": {
          "type": [
            "object",
            "null"
          ],
          "properties": {
            "type": {
              "type": [
                "string",
                "null"
              ]
            },
            "id": {
              "type": "string",
              "format": "uuid"
            },
            "key": {
              "type": [
                "string",
                "null"
              ]
            },
            "name": {
              "type": [
                "string",
                "null"
              ]
            },
            "url": {
              "type": [
                "string",
                "null"
              ]
            }
          }
        },
        "ticket": {
          "type": [
            "object",
            "null"
          ],
          "properties": {
            "id": {
              "type": "string",
              "format": "uuid"
            },
            "key": {
              "type": [
                "string",
                "null"
              ]
            },
            "title": {
              "type": [
                "string",
                "null"
              ]
            },
            "summary": {
              "type": [
                "string",
                "null"
              ]
            },
            "description": {
              "type": [
                "string",
                "null"
              ]
            },
            "status": {
              "type": [
                "string",
                "null"
              ]
            },
            "customStatus": {
              "type": [
                "string",
                "null"
              ]
            },
            "ticketType": {
              "type": [
                "string",
                "null"
              ]
            },
            "team": {
              "type": [
                "object",
                "null"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "name": {
                  "type": [
                    "string",
                    "null"
                  ]
                }
              }
            },
            "board": {
              "type": [
                "string",
                "null"
              ]
            },
            "assignees": {
              "type": [
                "array",
                "null"
              ],
              "items": {
                "type": [
                  "object",
                  "null"
                ],
                "properties": {
                  "id": {
                    "type": "string",
                    "format": "uuid"
                  },
                  "name": {
                    "type": [
                      "string",
                      "null"
                    ]
                  }
                }
              }
            },
            "closedBy": {
              "type": [
                "object",
                "null"
              ],
              "properties": {
                "type": {
                  "type": [
                    "string",
                    "null"
                  ]
                },
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "name": {
                  "type": [
                    "string",
                    "null"
                  ]
                }
              }
            },
            "closedAt": {
              "type": [
                "string",
                "null"
              ],
              "format": "date-time"
            },
            "url": {
              "type": [
                "string",
                "null"
              ]
            },
            "deleted": {
              "type": "boolean"
            }
          }
        },
        "project": {
          "type": [
            "object",
            "null"
          ],
          "properties": {
            "id": {
              "type": "string",
              "format": "uuid"
            },
            "key": {
              "type": [
                "string",
                "null"
              ]
            },
            "name": {
              "type": [
                "string",
                "null"
              ]
            },
            "summary": {
              "type": [
                "string",
                "null"
              ]
            },
            "portfolio": {
              "type": [
                "object",
                "null"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "name": {
                  "type": [
                    "string",
                    "null"
                  ]
                }
              }
            },
            "phase": {
              "type": [
                "object",
                "null"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "name": {
                  "type": [
                    "string",
                    "null"
                  ]
                }
              }
            },
            "start": {
              "type": [
                "string",
                "null"
              ],
              "format": "date"
            },
            "end": {
              "type": [
                "string",
                "null"
              ],
              "format": "date"
            },
            "rag": {
              "type": [
                "string",
                "null"
              ]
            },
            "archived": {
              "type": "boolean"
            },
            "url": {
              "type": [
                "string",
                "null"
              ]
            },
            "deleted": {
              "type": "boolean"
            }
          }
        },
        "portfolio": {
          "type": [
            "object",
            "null"
          ],
          "properties": {
            "id": {
              "type": "string",
              "format": "uuid"
            },
            "key": {
              "type": [
                "string",
                "null"
              ]
            },
            "name": {
              "type": [
                "string",
                "null"
              ]
            },
            "archived": {
              "type": "boolean"
            },
            "url": {
              "type": [
                "string",
                "null"
              ]
            }
          }
        },
        "release": {
          "type": [
            "object",
            "null"
          ],
          "properties": {
            "id": {
              "type": "string",
              "format": "uuid"
            },
            "key": {
              "type": [
                "string",
                "null"
              ]
            },
            "name": {
              "type": [
                "string",
                "null"
              ]
            },
            "status": {
              "type": [
                "string",
                "null"
              ]
            },
            "targetDate": {
              "type": [
                "string",
                "null"
              ],
              "format": "date"
            },
            "ownerTeam": {
              "type": [
                "object",
                "null"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "name": {
                  "type": [
                    "string",
                    "null"
                  ]
                }
              }
            },
            "url": {
              "type": [
                "string",
                "null"
              ]
            }
          }
        },
        "milestone": {
          "type": [
            "object",
            "null"
          ],
          "properties": {
            "id": {
              "type": "string",
              "format": "uuid"
            },
            "name": {
              "type": [
                "string",
                "null"
              ]
            },
            "date": {
              "type": "string",
              "format": "date"
            }
          }
        },
        "decision": {
          "type": [
            "object",
            "null"
          ],
          "properties": {
            "id": {
              "type": "string",
              "format": "uuid"
            },
            "title": {
              "type": [
                "string",
                "null"
              ]
            },
            "result": {
              "type": [
                "string",
                "null"
              ]
            },
            "concludedAt": {
              "type": [
                "string",
                "null"
              ],
              "format": "date-time"
            },
            "url": {
              "type": [
                "string",
                "null"
              ]
            }
          }
        },
        "comment": {
          "type": [
            "object",
            "null"
          ],
          "properties": {
            "id": {
              "type": "string",
              "format": "uuid"
            },
            "topic": {
              "type": [
                "string",
                "null"
              ]
            },
            "replyToCommentId": {
              "type": [
                "string",
                "null"
              ],
              "format": "uuid"
            },
            "body": {
              "type": [
                "string",
                "null"
              ]
            },
            "parent": {
              "type": [
                "object",
                "null"
              ],
              "properties": {
                "type": {
                  "type": [
                    "string",
                    "null"
                  ]
                },
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "key": {
                  "type": [
                    "string",
                    "null"
                  ]
                },
                "name": {
                  "type": [
                    "string",
                    "null"
                  ]
                },
                "url": {
                  "type": [
                    "string",
                    "null"
                  ]
                }
              }
            },
            "deleted": {
              "type": "boolean"
            }
          }
        },
        "approval": {
          "type": [
            "object",
            "null"
          ],
          "properties": {
            "id": {
              "type": "string",
              "format": "uuid"
            },
            "title": {
              "type": [
                "string",
                "null"
              ]
            },
            "targetType": {
              "type": [
                "string",
                "null"
              ]
            },
            "status": {
              "type": [
                "string",
                "null"
              ]
            },
            "step": {
              "type": [
                "object",
                "null"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "name": {
                  "type": [
                    "string",
                    "null"
                  ]
                },
                "status": {
                  "type": [
                    "string",
                    "null"
                  ]
                }
              }
            },
            "note": {
              "type": [
                "string",
                "null"
              ]
            },
            "createdEntity": {
              "type": [
                "object",
                "null"
              ],
              "properties": {
                "type": {
                  "type": [
                    "string",
                    "null"
                  ]
                },
                "id": {
                  "type": "string",
                  "format": "uuid"
                }
              }
            },
            "url": {
              "type": [
                "string",
                "null"
              ]
            }
          }
        },
        "workExchange": {
          "type": [
            "object",
            "null"
          ],
          "properties": {
            "kind": {
              "type": [
                "string",
                "null"
              ]
            },
            "id": {
              "type": [
                "string",
                "null"
              ],
              "format": "uuid"
            },
            "fromTeam": {
              "type": [
                "object",
                "null"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "name": {
                  "type": [
                    "string",
                    "null"
                  ]
                }
              }
            },
            "toTeam": {
              "type": [
                "object",
                "null"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "name": {
                  "type": [
                    "string",
                    "null"
                  ]
                }
              }
            },
            "project": {
              "type": [
                "object",
                "null"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "name": {
                  "type": [
                    "string",
                    "null"
                  ]
                }
              }
            },
            "answer": {
              "type": [
                "string",
                "null"
              ]
            },
            "notes": {
              "type": [
                "string",
                "null"
              ]
            },
            "operations": {
              "type": [
                "boolean",
                "null"
              ]
            }
          }
        },
        "dependency": {
          "type": [
            "object",
            "null"
          ],
          "properties": {
            "id": {
              "type": [
                "string",
                "null"
              ],
              "format": "uuid"
            },
            "type": {
              "type": [
                "string",
                "null"
              ]
            },
            "dependsOn": {
              "type": [
                "object",
                "null"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "key": {
                  "type": [
                    "string",
                    "null"
                  ]
                },
                "title": {
                  "type": [
                    "string",
                    "null"
                  ]
                },
                "team": {
                  "type": [
                    "object",
                    "null"
                  ],
                  "properties": {
                    "id": {
                      "type": "string",
                      "format": "uuid"
                    },
                    "name": {
                      "type": [
                        "string",
                        "null"
                      ]
                    }
                  }
                }
              }
            }
          }
        },
        "product": {
          "type": [
            "object",
            "null"
          ],
          "properties": {
            "id": {
              "type": "string",
              "format": "uuid"
            },
            "key": {
              "type": [
                "string",
                "null"
              ]
            },
            "name": {
              "type": [
                "string",
                "null"
              ]
            },
            "component": {
              "type": [
                "object",
                "null"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "name": {
                  "type": [
                    "string",
                    "null"
                  ]
                },
                "type": {
                  "type": [
                    "string",
                    "null"
                  ]
                }
              }
            },
            "proposal": {
              "type": [
                "object",
                "null"
              ],
              "properties": {
                "id": {
                  "type": "string",
                  "format": "uuid"
                },
                "name": {
                  "type": [
                    "string",
                    "null"
                  ]
                }
              }
            },
            "url": {
              "type": [
                "string",
                "null"
              ]
            }
          }
        },
        "changes": {
          "type": [
            "object",
            "null"
          ]
        }
      }
    }
  }
}
```
