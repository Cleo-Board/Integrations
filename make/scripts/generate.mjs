// Writes the Make app's repetitive definitions into src/ from the contract, so they cannot drift from it:
//
// - the 13 webhooks and their instant triggers, with each family's webhook events read from contract/events.json
//   (leaving out those with publicApi: false) and each trigger's output interface built from the samples and the body
//   schema in contract/webhook-events.json,
// - the output interfaces and samples of the ticket, comment, sub ticket, person and team modules, from contract/openapi-v1.json,
// - modules/groups.json and makecomapp.json, keeping the origins already in makecomapp.json.
//
// The two connections, base, RPCs and the communication and inputs of the ticket, comment, sub ticket, person and team modules are written by
// hand.
//
//   node scripts/generate.mjs           write the files
//   node scripts/generate.mjs --check   change nothing, and fail when a file is not what it would write
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { eventSamples, openApi, publicApiEvents, webhookEvents } from '../../scripts/contract.mjs';

const makeDir = join(dirname(fileURLToPath(import.meta.url)), '..');
export const appDir = join(makeDir, 'src');

// How webhook parameters name an RPC. Make documents rpc://name. Apps exported from Make show the app's id and major
// version here instead (rpc://app%23<app id>@1/listTeams): if the Team and Project lists stay empty in the webhook
// dialog, set this to that form and run the generator again.
export const WEBHOOK_RPC_PREFIX = 'rpc://';

// People choose how to connect: Sign in with Cleo Board (OAuth), offered first, or a personal access token. Every
// module, webhook and RPC takes either, as its connection and alternative connection.
export const CONNECTION = 'signIn';
export const ALT_CONNECTION = 'personalAccessToken';
const CONNECTIONS = {
  [CONNECTION]: { label: 'Sign in with Cleo Board', connectionType: 'oauth' },
  [ALT_CONNECTION]: { label: 'Personal access token', connectionType: 'basic' },
};

// The triggers docs/design.md lists, in its order. `design` is the name there. Labels and descriptions follow the formats
// Make's review asks for: Watch [items] and "Triggers when", then [Verb] a/an [item] for an action and Search [items] and
// "Returns a list of" for a search.
export const TRIGGERS = [
  { id: 'newTicket', design: 'New ticket', label: 'Watch new tickets', events: ['ticket.created'], description: 'Triggers when a new ticket is created.' },
  { id: 'ticketWorkflowStatusChanged', design: 'Ticket workflow status changed', label: 'Watch ticket workflow status changes', events: ['ticket.status_changed'], description: 'Triggers when a ticket moves to another workflow status.' },
  { id: 'newComment', design: 'New comment', label: 'Watch new comments', events: ['comment.created'], description: 'Triggers when a new comment is added to a ticket, project or decision log.' },
  { id: 'ticketWebhookEvent', design: 'Ticket webhook event', label: 'Watch tickets', family: 'Tickets', about: 'a ticket' },
  { id: 'commentWebhookEvent', design: 'Comment webhook event', label: 'Watch comments', family: 'Comments', about: 'a comment' },
  { id: 'projectWebhookEvent', design: 'Project webhook event', label: 'Watch projects', family: 'Projects', about: 'a project' },
  { id: 'portfolioWebhookEvent', design: 'Portfolio webhook event', label: 'Watch portfolios', family: 'Portfolios', about: 'a portfolio' },
  { id: 'releaseWebhookEvent', design: 'Release webhook event', label: 'Watch releases', family: 'Releases', about: 'a release' },
  { id: 'decisionWebhookEvent', design: 'Decision webhook event', label: 'Watch decision logs', family: 'Decisions', about: 'a decision log' },
  { id: 'approvalWebhookEvent', design: 'Approval webhook event', label: 'Watch approval proposals', family: 'Approvals', about: 'an approval proposal' },
  { id: 'workExchangeWebhookEvent', design: 'Work Exchange webhook event', label: 'Watch Work Exchange', family: 'Work exchange', about: 'Work Exchange' },
  { id: 'dependencyWebhookEvent', design: 'Dependency webhook event', label: 'Watch dependencies', family: 'Dependencies', about: 'a dependency' },
  { id: 'productWebhookEvent', design: 'Product webhook event', label: 'Watch products', family: 'Products', about: 'a product' },
];

// The actions, the searches and the universal module, written by hand apart from their interface and samples. They are in
// the order Make asks for within a group: read, create, update.
export const ACTIONS = [
  { id: 'searchTickets', design: 'Find ticket by text', label: 'Search tickets', moduleType: 'search', actionCrud: null, output: 'Ticket', description: 'Returns a list of tickets filtered by words in their title, summary or ticket key, the last changed first.' },
  { id: 'getTicket', design: 'Find ticket', label: 'Get a ticket', moduleType: 'action', actionCrud: 'read', output: 'Ticket', description: 'Returns information about a specific ticket by its ticket key or id.' },
  { id: 'createTicket', design: 'Create ticket', label: 'Create a ticket', moduleType: 'action', actionCrud: 'create', output: 'Ticket', description: "Creates a new ticket on a team's board. It lands in Triage, like every new ticket." },
  { id: 'updateTicket', design: 'Update ticket', label: 'Update a ticket', moduleType: 'action', actionCrud: 'update', output: 'Ticket', description: 'Updates a ticket. The fields you leave empty stay as they are.' },
  { id: 'moveTicket', design: 'Move ticket', label: 'Move a ticket', moduleType: 'action', actionCrud: 'update', output: 'Ticket', description: 'Moves a ticket to another workflow status.' },
  { id: 'addComment', design: 'Add comment', label: 'Add a comment', moduleType: 'action', actionCrud: 'create', output: 'Comment', description: 'Adds a comment to a ticket, in one of its discussion sections.' },
  { id: 'addSubTicket', design: 'Add sub ticket', label: 'Add a sub ticket', moduleType: 'action', actionCrud: 'create', output: 'SubTicket', description: 'Adds a sub ticket to a ticket.' },
  { id: 'reportRepositoryDeployment', design: 'Report repository deployment', label: 'Report a repository deployment', moduleType: 'action', actionCrud: 'create', output: 'RepositoryDeployment', group: 'Repository deployments', description: 'Reports a repository deployment your own system made, so the completed tickets in it go live.' },
  { id: 'searchPeople', design: 'Find person by email', label: 'Search people', moduleType: 'search', actionCrud: null, output: 'Person', group: 'People and teams', description: 'Returns a list of people filtered by the email address they sign in with, such as to assign a ticket to somebody.' },
  { id: 'searchTeams', design: 'Find team', label: 'Search teams', moduleType: 'search', actionCrud: null, output: 'Team', group: 'People and teams', description: 'Returns a list of teams filtered by their name or key.' },
  // Make reviews only an app with a universal module, and sets its label and description.
  { id: 'makeApiCall', label: 'Make an API call', moduleType: 'universal', actionCrud: null, output: null, group: 'Other', description: "Sends a custom API call to Cleo Board. You can use this to call endpoints that aren't covered by existing modules." },
];

export const RPCS = [
  { id: 'listTeams', label: 'List teams' },
  { id: 'listProjects', label: 'List projects' },
  { id: 'listPeople', label: 'List people' },
  { id: 'listCustomFields', label: "List a new ticket's custom fields" },
  { id: 'listTicketCustomFields', label: "List a ticket's custom fields" },
  { id: 'listWebhookSamples', label: 'List samples of a webhook event' },
];

export const GROUPS = [
  { label: 'Triggers', modules: TRIGGERS.map(t => t.id) },
  { label: 'Tickets', modules: ACTIONS.filter(a => !a.group).map(a => a.id) },
  { label: 'Repository deployments', modules: ACTIONS.filter(a => a.group === 'Repository deployments').map(a => a.id) },
  { label: 'People and teams', modules: ACTIONS.filter(a => a.group === 'People and teams').map(a => a.id) },
  { label: 'Other', modules: ACTIONS.filter(a => a.group === 'Other').map(a => a.id) },
];

/** The webhook events a trigger is sent, as webhook event names. */
export function triggerEvents(trigger) {
  return trigger.events ?? publicApiEvents(trigger.family).map(e => e.name);
}

export function triggerDescription(trigger) {
  if (trigger.description) return trigger.description;
  const first = publicApiEvents(trigger.family)[0];
  return `Triggers when a webhook event occurs related to ${trigger.about}, such as ${lowerFirst(first.label)}.`;
}

// ---------------------------------------------------------------------------------------------------------------
// Paths, as the Make Apps SDK extension lays out a local app.

const kebab = id => id.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
const codeFile = (type, id, code) =>
  `${type}s/${kebab(id)}/${kebab(id)}.${code}.${code === 'common' ? 'json' : 'iml.jsonc'}`;

const CODE_FILES = {
  connection: { communication: 'communication', params: 'params' },
  // An OAuth connection's communication has its own file name, so the editor checks it with the OAuth schema.
  oauth_connection: {
    communication: 'oauth-communication',
    params: 'params',
    common: 'common',
    scopeList: 'scope-list',
    defaultScope: 'default-scope',
    installSpec: 'install-spec',
    installDirectives: 'install-directives',
  },
  webhook: { communication: 'communication', params: 'params', attach: 'attach', detach: 'detach', update: 'update', requiredScope: 'required-scope' },
  instant_trigger: { communication: 'communication', staticParams: 'static-params', mappableParams: 'mappable-params', interface: 'interface', samples: 'samples' },
  module: { communication: 'communication', staticParams: 'static-params', mappableParams: 'mappable-params', interface: 'interface', samples: 'samples', scope: 'scope' },
  rpc: { communication: 'communication', params: 'params' },
};

function codeFiles(type, id, kind = type) {
  return Object.fromEntries(Object.entries(CODE_FILES[kind]).map(([key, code]) => [key, codeFile(type, id, code)]));
}

// ---------------------------------------------------------------------------------------------------------------
// Webhooks and instant triggers.

const BELONGS_TO_HELP =
  'Choose Company for webhook events about the whole company. Making one for the company needs Manage webhooks in ' +
  'Cleo Board, and one for a team, project or org unit needs the right to edit it.';

function webhookParams(trigger) {
  const params = [];
  if (trigger.family) {
    const familyEvents = publicApiEvents(trigger.family);
    params.push({
      name: 'events',
      type: 'select',
      label: 'Webhook events',
      help: 'The webhook events that start the scenario.',
      multiple: true,
      required: true,
      default: familyEvents.map(e => e.name),
      validate: { minItems: 1 },
      options: familyEvents.map(e => ({ label: e.label, value: e.name, description: e.description })),
    });
  }
  params.push(
    {
      name: 'belongsTo',
      type: 'select',
      label: 'Belongs to',
      help: BELONGS_TO_HELP,
      default: 'company',
      options: [
        { label: 'Company', value: 'company' },
        {
          label: 'Team',
          value: 'team',
          nested: [{ name: 'team', type: 'select', label: 'Team', required: true, options: `${WEBHOOK_RPC_PREFIX}listTeams` }],
        },
        {
          label: 'Project',
          value: 'project',
          nested: [{ name: 'project', type: 'select', label: 'Project', required: true, options: `${WEBHOOK_RPC_PREFIX}listProjects` }],
        },
        {
          label: 'Org unit',
          value: 'orgUnit',
          nested: [{ name: 'orgUnit', type: 'text', label: 'Org unit', required: true, help: "The org unit's alias, such as `payments`." }],
        },
      ],
    },
    {
      name: 'includeDescription',
      type: 'boolean',
      label: 'Include ticket descriptions',
      help: "Send a ticket's description in webhook events too.",
      default: false,
    },
    {
      name: 'includeCommentText',
      type: 'boolean',
      label: 'Include comment text',
      help: "Send a comment's text in webhook events too.",
      default: false,
    },
  );
  return params;
}

function webhookAttach(trigger) {
  return {
    url: '/webhooks',
    method: 'POST',
    body: {
      url: '{{webhook.url}}',
      events: trigger.family ? '{{parameters.events}}' : trigger.events,
      name: `Make: ${trigger.label}`,
      team: "{{if(parameters.belongsTo === 'team', parameters.team, undefined)}}",
      project: "{{if(parameters.belongsTo === 'project', parameters.project, undefined)}}",
      orgUnit: "{{if(parameters.belongsTo === 'orgUnit', parameters.orgUnit, undefined)}}",
      includeDescription: '{{parameters.includeDescription}}',
      includeCommentText: '{{parameters.includeCommentText}}',
    },
    response: {
      data: { externalHookId: '{{body.id}}' },
    },
    log: { sanitize: ['request.headers.authorization', 'response.body.signingSecret'] },
  };
}

// Make cannot treat an HTTP error as success, so a 404 would fail the detach. Delete the webhook only when Cleo Board
// still lists it among the token's own (at most 25, so one call).
const WEBHOOK_DETACH = [
  {
    url: '/webhooks',
    method: 'GET',
    response: { temp: { webhookIds: "{{map(body.items, 'id')}}" } },
  },
  {
    condition: '{{contains(temp.webhookIds, webhook.externalHookId)}}',
    url: '/webhooks/{{webhook.externalHookId}}',
    method: 'DELETE',
  },
];

// Ping is the Send test button, not a webhook event. Everything else is passed on whole.
const WEBHOOK_RECEIVE = { condition: "{{body.type !== 'ping'}}", output: '{{body}}' };

// ---------------------------------------------------------------------------------------------------------------
// Output interfaces of the instant triggers, from the sample bodies in the event catalog.

export function catalogSamples() {
  return eventSamples();
}

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function shapeOf(value) {
  if (value === null) return { kind: 'null' };
  if (Array.isArray(value)) return { kind: 'array', item: value.map(shapeOf).reduce(mergeShapes, null) };
  if (typeof value === 'object') {
    return { kind: 'object', props: new Map(Object.entries(value).map(([k, v]) => [k, shapeOf(v)])) };
  }
  if (typeof value === 'string') return { kind: 'string', date: ISO_DATE_TIME.test(value) };
  if (typeof value === 'number') return { kind: 'number' };
  if (typeof value === 'boolean') return { kind: 'boolean' };
  return { kind: 'any' };
}

function mergeShapes(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (a.kind === 'null') return b;
  if (b.kind === 'null') return a;
  if (a.kind !== b.kind) return { kind: 'any' };
  if (a.kind === 'object') {
    const props = new Map(a.props);
    for (const [k, v] of b.props) props.set(k, mergeShapes(props.get(k), v));
    return { kind: 'object', props };
  }
  if (a.kind === 'array') return { kind: 'array', item: mergeShapes(a.item, b.item) };
  if (a.kind === 'string') return { kind: 'string', date: a.date && b.date };
  return a;
}

// Labels for the members of a webhook event, in Cleo Board's words. A path is the member's place in the body.
const EVENT_PATH_LABELS = {
  id: 'Webhook event ID',
  type: 'Webhook event',
  schemaVersion: 'Schema version',
  timestamp: 'Happened at',
  companyId: 'Company ID',
  'data.actor.type': 'Actor type',
  'data.subject.type': 'Subject type',
  'data.subject.key': 'Ticket key or alias',
  'data.ticket.key': 'Ticket key',
  'data.ticket.status': 'Workflow status',
  'data.ticket.team': 'Owning team',
  'data.ticket.board': 'Main or operations board',
  'data.ticket.closedBy.type': 'Kind',
  'data.decision': 'Decision log',
  'data.approval': 'Approval proposal',
  'data.workExchange': 'Work Exchange',
  'data.project.key': 'Alias',
  'data.project.start': 'Start date',
  'data.project.end': 'End date',
  'data.portfolio.key': 'Alias',
  'data.release.key': 'Alias',
  'data.release.status': 'Release status',
  'data.release.targetDate': 'Launch day',
  'data.release.ownerTeam': 'Owner team',
  'data.product.key': 'Alias',
  'data.product.component.type': 'Level',
  'data.approval.status': 'Approval proposal status',
  'data.approval.step.status': 'Approval step status',
  'data.approval.targetType': 'What is proposed',
  'data.approval.createdEntity': 'Created',
  'data.approval.createdEntity.type': 'Kind',
  'data.approval.note': 'Approver note',
  'data.comment.body': 'Comment text',
  'data.comment.topic': 'Discussion section',
  'data.comment.parent': 'Comment is on',
  'data.comment.parent.type': 'Kind',
  'data.comment.parent.key': 'Ticket key or alias',
  'data.comment.replyToCommentId': 'Reply to comment ID',
  'data.dependency.type': 'Dependency type',
  'data.dependency.dependsOn': 'Depends on',
  'data.dependency.dependsOn.key': 'Ticket key',
  'data.dependency.dependsOn.team': 'Owning team',
  'data.workExchange.kind': 'Kind',
  'data.workExchange.operations': 'Operations board',
};

// What a status in data.changes is, by family.
const CHANGED_STATUS_LABELS = {
  Tickets: 'Workflow status',
  Releases: 'Release status',
  Products: 'Product proposal status',
};

const KEY_LABELS = {
  id: 'ID',
  url: 'URL',
  old: 'Old value',
  new: 'New value',
  rag: 'Rag status',
  phase: 'Project phase',
  pullRequest: 'Pull request link',
  goNoGo: 'Go/no-go call',
  scope: 'Release scope',
  waves: 'Rollout waves',
  component: 'Product component',
  proposal: 'Product proposal',
  step: 'Approval step',
};

function labelFor(path, key, family) {
  if (EVENT_PATH_LABELS[path]) return EVENT_PATH_LABELS[path];
  if (path === 'data.changes.status') return CHANGED_STATUS_LABELS[family] ?? 'Status';
  return KEY_LABELS[key] ?? words(key);
}

function shapeToParam(name, shape, path, family) {
  const param = { name, label: labelFor(path, name, family) };
  switch (shape?.kind) {
    case 'object':
      return { ...param, type: 'collection', spec: objectSpec(shape, path, family) };
    case 'array':
      if (shape.item?.kind === 'object') return { ...param, type: 'array', spec: objectSpec(shape.item, `${path}[]`, family) };
      return { ...param, type: 'array', spec: { type: primitiveType(shape.item) } };
    default:
      return { ...param, type: primitiveType(shape) };
  }
}

function objectSpec(shape, path, family) {
  return [...shape.props].map(([k, v]) => shapeToParam(k, v, path ? `${path}.${k}` : k, family));
}

function primitiveType(shape) {
  switch (shape?.kind) {
    case 'string':
      return shape.date ? 'date' : 'text';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    default:
      return 'any';
  }
}

// The event catalog's body schema types every member. A trigger's interface holds the envelope and
// the members of data its webhook events carry, as the schema types them. data.changes is open in the schema, so its
// fields come from the samples, with each change's old and new (or added and removed) typed alike.
export function catalogSchema() {
  if (!webhookEvents.bodySchema) throw new Error('contract/webhook-events.json has no body schema.');
  return webhookEvents.bodySchema;
}

function triggerInterface(trigger, samples, schema) {
  const family = trigger.family ?? publicApiEvents().find(e => e.name === trigger.events[0]).family;
  const bodies = triggerEvents(trigger).map(name => {
    if (!samples[name]) throw new Error(`contract/webhook-events.json has no sample of ${name}.`);
    return samples[name];
  });
  const carried = new Set(bodies.flatMap(b => Object.keys(b.data)));

  const params = Object.entries(schema.properties)
    .filter(([key]) => key !== 'data')
    .map(([key, prop]) => schemaPropToParam(key, prop, key, family));
  const data = Object.entries(schema.properties.data.properties)
    .filter(([key]) => carried.has(key))
    .map(([key, prop]) => {
      if (key !== 'changes') return schemaPropToParam(key, prop, `data.${key}`, family);
      const changes = bodies.map(b => shapeOf(b.data.changes)).reduce(mergeShapes, null);
      for (const [name, change] of changes.props) {
        if (change.kind !== 'object') continue;
        const alike = [...change.props.values()].reduce(mergeShapes, null);
        changes.props.set(name, { kind: 'object', props: new Map([...change.props.keys()].map(k => [k, alike])) });
      }
      return shapeToParam(key, changes, 'data.changes', family);
    });
  return [...params, { name: 'data', label: 'Data', type: 'collection', spec: data }];
}

function schemaPropToParam(name, prop, path, family) {
  const label = labelFor(path, name, family);
  const types = [prop.type].flat();
  if (types.includes('object')) {
    const spec = Object.entries(prop.properties ?? {}).map(([k, v]) => schemaPropToParam(k, v, `${path}.${k}`, family));
    return { name, label, type: 'collection', spec };
  }
  if (types.includes('array')) {
    const items = prop.items ?? {};
    if ([items.type].flat().includes('object')) {
      const spec = Object.entries(items.properties ?? {}).map(([k, v]) => schemaPropToParam(k, v, `${path}[].${k}`, family));
      return { name, label, type: 'array', spec };
    }
    return { name, label, type: 'array', spec: { type: jsonSchemaType(items) } };
  }
  return { name, label, type: jsonSchemaType(prop) };
}

function jsonSchemaType(prop) {
  const types = [prop.type].flat();
  if (types.includes('string')) return prop.format === 'date-time' ? 'date' : 'text';
  if (types.includes('integer') || types.includes('number')) return 'number';
  if (types.includes('boolean')) return 'boolean';
  return 'any';
}

function triggerSamples(trigger) {
  // A dynamic sample: Cleo Board's GET /webhooks/samples for the trigger's first webhook event.
  return `rpc://listWebhookSamples?eventType=${triggerEvents(trigger)[0]}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Output interfaces and samples of the ticket, comment, sub ticket, repository deployment, person and team modules, from the OpenAPI document.

const SCHEMA_LABELS = {
  Ticket: {
    id: 'Ticket ID',
    key: 'Ticket key',
    descriptionHtml: 'Description',
    subType: 'Sub-type',
    teamId: 'Team ID',
    teamKey: 'Team alias',
    assigneeIds: 'Assignee IDs',
    createdById: 'Created by ID',
    closedById: 'Closed by ID',
  },
  TicketParent: { type: 'Kind' },
  TicketCustomField: { fieldId: 'Custom field ID' },
  Comment: {
    id: 'Comment ID',
    ticketId: 'Ticket ID',
    section: 'Discussion section',
    contentHtml: 'Comment',
    replyToCommentId: 'Reply to comment ID',
    createdById: 'Written by ID',
    createdAt: 'Written at',
    isRemoved: 'Removed',
  },
  SubTicket: {
    id: 'Sub ticket ID',
    ticketId: 'Ticket ID',
    assigneeIds: 'Assignee IDs',
    createdById: 'Created by ID',
  },
  RepositoryDeployment: { id: 'Repository deployment ID', teamId: 'Team ID', url: 'Web address' },
  Person: { id: 'Person ID' },
  Team: { id: 'Team ID', key: 'Team alias', isProjectTeam: "A project's own team" },
};

function resolveRef(schema) {
  const ref = schema.$ref ?? schema.allOf?.[0]?.$ref;
  if (!ref) return { schema, name: undefined };
  const name = ref.split('/').pop();
  return { schema: openApi.components.schemas[name], name };
}

function schemaSpec(schemaName) {
  const schema = openApi.components.schemas[schemaName];
  return Object.entries(schema.properties).map(([key, prop]) => schemaToParam(key, prop, schemaName));
}

function schemaToParam(key, prop, owner) {
  const label = SCHEMA_LABELS[owner]?.[key] ?? KEY_LABELS[key] ?? words(key);
  const { schema, name } = resolveRef(prop);
  if (schema.type === 'array') {
    const item = resolveRef(schema.items);
    if (item.schema.type === 'object') return { name: key, label, type: 'array', spec: schemaSpec(item.name) };
    return { name: key, label, type: 'array', spec: { type: openApiType(item.schema) } };
  }
  if (schema.type === 'object' && name) return { name: key, label, type: 'collection', spec: schemaSpec(name) };
  return { name: key, label, type: openApiType(schema) };
}

function openApiType(schema) {
  if (schema.type === 'string') return schema.format === 'date-time' ? 'date' : 'text';
  if (schema.type === 'integer' || schema.type === 'number') return 'number';
  if (schema.type === 'boolean') return 'boolean';
  if (schema.enum) return 'text';
  return 'any';
}

const API_CALL_INTERFACE = [
  { name: 'body', label: 'Body', type: 'any' },
  { name: 'headers', label: 'Headers', type: 'collection' },
  { name: 'statusCode', label: 'Status code', type: 'number' },
];

// What Make shows before a module has run. The tests check both against the OpenAPI document.
export const SAMPLES = {
  Ticket: {
    id: '0199a000-0000-7000-8000-000000000006',
    key: 'chk-42',
    title: 'Ship the checkout',
    summary: 'Customers can pay without an account.',
    descriptionHtml: '<p>Guest checkout behind the new payment client.</p>',
    ticketType: 'Feature',
    subType: 'MVP',
    teamId: '0199a000-0000-7000-8000-000000000004',
    teamKey: 'chk',
    workflowStatus: 'Triage',
    customStatus: null,
    livePercentage: 0,
    assigneeIds: ['0199a000-0000-7000-8000-000000000003'],
    parents: [],
    customFields: [{ fieldId: '0199a000-0000-7000-8000-000000000010', name: 'Customer', value: 'Northwind' }],
    createdById: '0199a000-0000-7000-8000-000000000002',
    createdAt: '2026-12-15T08:00:00Z',
    closedById: null,
    closedAt: null,
    updatedAt: '2026-12-15T08:00:00Z',
    url: 'https://app.example.com/tickets/0199a000-0000-7000-8000-000000000006',
  },
  Comment: {
    id: '0199a000-0000-7000-8000-000000000020',
    ticketId: '0199a000-0000-7000-8000-000000000006',
    section: 'General',
    contentHtml: '<p>Payments signed off the new client.</p>',
    replyToCommentId: null,
    createdById: '0199a000-0000-7000-8000-000000000002',
    via: 'Make',
    createdAt: '2026-12-15T08:05:00Z',
    editedAt: null,
    isRemoved: false,
  },
  SubTicket: {
    id: '0199a000-0000-7000-8000-000000000021',
    ticketId: '0199a000-0000-7000-8000-000000000006',
    title: 'Test guest checkout on staging',
    description: 'Pay once by card and once by wallet.',
    subTicketType: 'Testing',
    workflowStatus: 'Selected',
    assigneeIds: ['0199a000-0000-7000-8000-000000000003'],
    createdById: '0199a000-0000-7000-8000-000000000002',
    createdAt: '2026-12-15T08:05:00Z',
  },
  RepositoryDeployment: {
    id: '0199a000-0000-7000-8000-000000000022',
    teamId: '0199a000-0000-7000-8000-000000000004',
    repository: 'acme/checkout',
    commit: '4f2a9c1d7e6b8a3f5c0d9e8b7a6f5e4d3c2b1a09',
    environment: 'production',
    status: 'Success',
    livePercentage: 100,
    title: 'Checkout 1.42.0',
    url: 'https://deploy.example.com/checkout/1.42.0',
    deployedAt: '2026-12-15T08:00:00Z',
    receivedAt: '2026-12-15T08:00:04Z',
    problem: null,
    ticketKeys: [],
  },
  Person: { id: '0199a000-0000-7000-8000-000000000003', alias: 'ben', name: 'Ben Builder', role: 'Engineer' },
  Team: {
    id: '0199a000-0000-7000-8000-000000000004',
    key: 'chk',
    name: 'Checkout',
    summary: 'Everything between the basket and the receipt.',
    isProjectTeam: false,
  },
};

// ---------------------------------------------------------------------------------------------------------------
// makecomapp.json

const DEFAULT_ORIGINS = [
  {
    label: 'Make EU1',
    baseUrl: 'https://eu1.make.com/api',
    appId: 'cleo-board',
    appVersion: 1,
    apikeyFile: '../.secrets/apikey',
  },
];

function manifest(existingOrigins) {
  const component = (type, id, metadata, kind) => [id, { ...metadata, codeFiles: codeFiles(type, id, kind) }];
  // An RPC must offer the same connections as the modules that use it.
  const connections = { connection: CONNECTION, altConnection: ALT_CONNECTION };
  return {
    fileVersion: 1,
    generalCodeFiles: {
      base: 'general/base.iml.jsonc',
      common: null,
      readme: 'README.md',
      groups: 'modules/groups.json',
    },
    components: {
      connection: Object.fromEntries(
        Object.entries(CONNECTIONS).map(([id, c]) =>
          component('connection', id, c, c.connectionType === 'oauth' ? 'oauth_connection' : 'connection'),
        ),
      ),
      webhook: Object.fromEntries(
        TRIGGERS.map(t => component('webhook', t.id, { label: t.label, webhookType: 'web', ...connections })),
      ),
      module: Object.fromEntries([
        ...TRIGGERS.map(t =>
          component(
            'module',
            t.id,
            {
              label: t.label,
              description: triggerDescription(t),
              moduleType: 'instant_trigger',
              actionCrud: null,
              ...connections,
              webhook: t.id,
            },
            'instant_trigger',
          ),
        ),
        ...ACTIONS.map(a =>
          component('module', a.id, {
            label: a.label,
            description: a.description,
            moduleType: a.moduleType,
            actionCrud: a.actionCrud,
            ...connections,
          }),
        ),
      ]),
      rpc: Object.fromEntries(RPCS.map(r => component('rpc', r.id, { label: r.label, ...connections }))),
      function: {},
      endpoint: {},
    },
    origins: existingOrigins ?? DEFAULT_ORIGINS,
  };
}

// ---------------------------------------------------------------------------------------------------------------

/** Every file the generator owns, by its path in src/, with the text it should hold. */
export function generatedFiles() {
  const samples = catalogSamples();
  const schema = catalogSchema();
  const files = {};
  // The extension rewrites makecomapp.json and groups.json with four spaces and no final newline, so they are written
  // the same way here and a deploy leaves them as they are.
  const put = (path, value) => {
    files[path] = /(^|\/)(makecomapp|groups)\.json$/.test(path)
      ? JSON.stringify(value, null, 4)
      : `${JSON.stringify(value, null, '\t')}\n`;
  };

  for (const t of TRIGGERS) {
    put(codeFile('webhook', t.id, 'communication'), WEBHOOK_RECEIVE);
    put(codeFile('webhook', t.id, 'params'), webhookParams(t));
    put(codeFile('webhook', t.id, 'attach'), webhookAttach(t));
    put(codeFile('webhook', t.id, 'detach'), WEBHOOK_DETACH);
    put(codeFile('webhook', t.id, 'update'), {});
    put(codeFile('webhook', t.id, 'required-scope'), []);

    put(codeFile('module', t.id, 'communication'), {});
    put(codeFile('module', t.id, 'static-params'), []);
    put(codeFile('module', t.id, 'mappable-params'), []);
    put(codeFile('module', t.id, 'interface'), triggerInterface(t, samples, schema));
    put(codeFile('module', t.id, 'samples'), triggerSamples(t));
  }

  for (const a of ACTIONS) {
    // The universal module's answer is whatever the call answers, so it has no schema and no sample.
    put(codeFile('module', a.id, 'interface'), a.output ? schemaSpec(a.output) : API_CALL_INTERFACE);
    put(codeFile('module', a.id, 'samples'), a.output ? SAMPLES[a.output] : {});
  }

  put('modules/groups.json', GROUPS);

  const manifestPath = join(appDir, 'makecomapp.json');
  const existing = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')).origins : undefined;
  put('makecomapp.json', manifest(existing));
  return files;
}

function words(key) {
  const text = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/\bid\b/g, 'ID')
    .replace(/\bids\b/g, 'IDs')
    .replace(/\burl\b/g, 'URL');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function lowerFirst(text) {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function main() {
  const check = process.argv.includes('--check');
  const stale = [];
  for (const [path, text] of Object.entries(generatedFiles())) {
    const file = join(appDir, path);
    const current = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
    if (current === text) continue;
    if (check) {
      stale.push(path);
      continue;
    }
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    console.log(`wrote src/${path}`);
  }
  if (check && stale.length) {
    console.error(`Not up to date, run npm run generate:\n${stale.map(p => `  src/${p}`).join('\n')}`);
    process.exit(1);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();
