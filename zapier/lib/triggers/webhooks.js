'use strict';

// The REST hook triggers: three for one webhook event each, and one per event family with the family's webhook events
// to pick from. Switching a Zap on makes a webhook through the public API, switching it off deletes it.

const { call } = require('../api');
const { events, samples } = require('../contract');
const { whyRefused } = require('../signature');
const { choice, has, isOn, listOf } = require('../words');

/** The three triggers for one webhook event each. */
const DEDICATED = [
  {
    key: 'new_ticket',
    name: 'New ticket',
    noun: 'Ticket',
    events: ['ticket.created'],
    description: "Triggers when a ticket is created on a team's board.",
  },
  {
    key: 'ticket_status_changed',
    name: 'Ticket workflow status changed',
    noun: 'Ticket',
    events: ['ticket.status_changed'],
    description: 'Triggers when a ticket moves to another workflow status.',
  },
  {
    key: 'new_comment',
    name: 'New comment',
    noun: 'Comment',
    events: ['comment.created'],
    description: 'Triggers when somebody comments on a ticket, project or decision.',
  },
];

/** One trigger per event family in contract/events.json, with the words for what its webhook events are about. */
const FAMILIES = [
  { family: 'Tickets', key: 'ticket_event', name: 'Ticket webhook event', about: 'tickets' },
  { family: 'Comments', key: 'comment_event', name: 'Comment webhook event', about: 'comments' },
  { family: 'Projects', key: 'project_event', name: 'Project webhook event', about: 'projects' },
  { family: 'Portfolios', key: 'portfolio_event', name: 'Portfolio webhook event', about: 'portfolios' },
  { family: 'Releases', key: 'release_event', name: 'Release webhook event', about: 'releases' },
  { family: 'Decisions', key: 'decision_event', name: 'Decision webhook event', about: 'decisions' },
  { family: 'Approvals', key: 'approval_event', name: 'Approval webhook event', about: 'approvals' },
  { family: 'Work exchange', key: 'work_exchange_event', name: 'Work Exchange webhook event', about: 'Work Exchange' },
  { family: 'Dependencies', key: 'dependency_event', name: 'Dependency webhook event', about: 'dependencies' },
  { family: 'Products', key: 'product_event', name: 'Product webhook event', about: 'products' },
];

const BELONGS_TO_HELP =
  'Leave all three empty for webhook events about the whole company. Making one for the company needs Manage ' +
  'webhooks in Cleo Board, and one for a team, project or org unit needs the right to edit it.';

/** The webhook events a webhook made through the public API can be sent, in one family. */
function familyEvents(family) {
  return events.filter(e => e.family === family && e.publicApi);
}

/** Zapier wants trigger, action and search labels in title case (its check D018). */
function titleCase(text) {
  return text.replace(/(^|\s)(\S)/g, (_, space, letter) => space + letter.toUpperCase());
}

function belongsToFields() {
  return [
    {
      key: 'team',
      label: 'Team',
      required: false,
      dynamic: 'team_list.value.label',
      helpText: `Only webhook events about this team. ${BELONGS_TO_HELP}`,
    },
    {
      key: 'project',
      label: 'Project',
      required: false,
      dynamic: 'project_list.id.label',
      helpText: `Only webhook events about this project. ${BELONGS_TO_HELP}`,
    },
    {
      key: 'orgUnit',
      label: 'Org unit',
      type: 'string',
      required: false,
      helpText: `The org unit's alias, for only webhook events about it and the org units below it. ${BELONGS_TO_HELP}`,
    },
    {
      key: 'includeDescription',
      label: 'Include ticket descriptions',
      type: 'boolean',
      required: false,
      default: 'false',
      helpText: "Send each ticket's description too. Off sends less out of the company.",
    },
    {
      key: 'includeCommentText',
      label: 'Include comment text',
      type: 'boolean',
      required: false,
      default: 'false',
      helpText: "Send each comment's text too. Off sends less out of the company.",
    },
  ];
}

/** The webhook events a trigger's webhook is sent: the trigger's own, or those picked from its family. */
function eventsFor(z, spec, inputData) {
  if (!spec.family) {
    return spec.events;
  }
  const offered = familyEvents(spec.family).map(e => e.name);
  const picked = listOf(inputData && inputData.events);
  if (picked.length === 0) {
    return offered;
  }
  const unknown = picked.filter(name => !offered.includes(name));
  if (unknown.length > 0) {
    throw new z.errors.Error(
      `This trigger cannot start on ${unknown.join(', ')}. Pick webhook events about ${spec.about} from the list.`,
      'InvalidInput',
      400,
    );
  }
  return picked;
}

function subscribe(spec) {
  return async (z, bundle) => {
    const input = bundle.inputData || {};
    const owners = ['team', 'project', 'orgUnit'].filter(key => has(input[key]));
    if (owners.length > 1) {
      throw new z.errors.Error(
        'Pick at most one of team, project and org unit. Leave all three empty for webhook events about the whole company.',
        'InvalidInput',
        400,
      );
    }
    const body = {
      url: bundle.targetUrl,
      events: eventsFor(z, spec, input),
      name: `Zapier: ${spec.name}`,
      includeDescription: isOn(input.includeDescription),
      includeCommentText: isOn(input.includeCommentText),
    };
    for (const key of owners) {
      body[key] = String(input[key]).trim();
    }
    const response = await call(z, 'createWebhook', { body });
    // Zapier keeps this as bundle.subscribeData: the id to delete the webhook, and the secret to check signatures.
    const { id, signingSecret } = response.data;
    return { id, signingSecret };
  };
}

async function unsubscribe(z, bundle) {
  const id = bundle.subscribeData && bundle.subscribeData.id;
  if (!id) {
    return {};
  }
  // 404: Cleo Board deleted the webhook itself, such as when the connection was revoked.
  await call(z, 'deleteWebhook', { path: { webhookId: id }, allow: [404] });
  return { id };
}

async function receive(z, bundle) {
  const raw = bundle.rawRequest || {};
  const why = whyRefused({
    secret: bundle.subscribeData && bundle.subscribeData.signingSecret,
    headers: raw.headers,
    body: raw.content,
  });
  if (why) {
    // Halted rather than failed: a body that is not Cleo Board's must never turn the Zap off.
    const error = new z.errors.HaltedError(why);
    // Otherwise Zapier adds the bundle to the message, and with it the signing secret in subscribeData.
    error.doNotContextify = true;
    throw error;
  }
  let event;
  try {
    event = JSON.parse(raw.content);
  } catch (e) {
    event = bundle.cleanedRequest;
  }
  // ping is the Send test button in Cleo Board, not a webhook event.
  if (!event || typeof event !== 'object' || Array.isArray(event) || event.type === 'ping') {
    return [];
  }
  return [event];
}

function list(spec) {
  return async (z, bundle) => {
    const eventType = eventsFor(z, spec, bundle.inputData)[0];
    const response = await call(z, 'listSamples', { params: { eventType }, allow: [403] });
    if (response.status === 403) {
      const said = response.data && response.data.message ? ` Cleo Board said: ${response.data.message}` : '';
      throw new z.errors.Error(
        'This connection lacks the Webhooks scope, which sample webhook events and every trigger need. Connect ' +
          `again and keep Webhooks ticked.${said}`,
        'MissingScope',
        403,
      );
    }
    return ((response.data && response.data.items) || []).filter(item => item && item.type !== 'ping');
  };
}

function hookTrigger(spec, description, inputFields) {
  return {
    key: spec.key,
    noun: spec.noun,
    display: { label: titleCase(spec.name), description },
    operation: {
      type: 'hook',
      inputFields,
      performSubscribe: subscribe(spec),
      performUnsubscribe: unsubscribe,
      perform: receive,
      performList: list(spec),
      sample: samples[spec.events ? spec.events[0] : familyEvents(spec.family)[0].name],
    },
  };
}

function dedicatedTrigger(spec) {
  return hookTrigger(spec, spec.description, belongsToFields());
}

function familyTrigger(spec) {
  const offered = familyEvents(spec.family);
  const eventsField = {
    key: 'events',
    label: 'Webhook events',
    required: false,
    list: true,
    choices: offered.map(e => choice(e.name, e.label)),
    helpText: `The webhook events to start on. Leave empty for every webhook event about ${spec.about}.`,
  };
  const description = `Triggers when a webhook event about ${spec.about} happens, such as ${offered[0].label}.`;
  return hookTrigger({ ...spec, noun: 'Webhook event' }, description, [eventsField, ...belongsToFields()]);
}

const hookTriggers = [...DEDICATED.map(dedicatedTrigger), ...FAMILIES.map(familyTrigger)];

module.exports = { DEDICATED, FAMILIES, eventsFor, familyEvents, hookTriggers, titleCase };
