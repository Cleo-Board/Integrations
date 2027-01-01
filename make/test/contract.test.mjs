// The app against the contract and docs/design.md: every call it makes is published, every webhook event it offers
// can be sent to a webhook made through the public API, every design trigger and action is here, and every body
// field is one the call's request schema takes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { events, hasCall, openApi, publicApiEvents } from '../../scripts/contract.mjs';
import { ACTIONS, ALT_CONNECTION, CONNECTION, GROUPS, TRIGGERS } from '../scripts/generate.mjs';
import { evaluate } from './harness/iml.mjs';
import { apiPath, eachParam, manifest, readCode, requests } from './helpers.mjs';

const design = readFileSync(join(import.meta.dirname, '..', '..', 'docs', 'design.md'), 'utf8');
const schemas = openApi.components.schemas;

/** The rows of the table whose header row is the given one. */
function tableRows(header) {
  const start = design.indexOf(header);
  assert.ok(start >= 0, `docs/design.md has no table ${header}`);
  const table = design.slice(start, design.indexOf('\n\n', start));
  return table
    .trim()
    .split('\n')
    .slice(2)
    .map(row => row.split('|').slice(1, -1).map(cell => cell.trim()));
}

function operation(method, path) {
  const entry = Object.entries(openApi.paths).find(
    ([p]) => p.replace(/\{[^}]+\}/g, '{}') === `/api/public/v1${path}`.replace(/\{[^}]+\}/g, '{}'),
  );
  return entry?.[1][method.toLowerCase()];
}

function requestSchema(method, path) {
  const schema = operation(method, path)?.requestBody?.content?.['application/json']?.schema;
  const ref = schema?.$ref ?? schema?.allOf?.[0]?.$ref;
  return ref && schemas[ref.split('/').pop()];
}

const moduleByLabel = label => {
  const found = Object.entries(manifest.components.module).find(([, m]) => m.label === label);
  assert.ok(found, `no module is labelled ${label}`);
  return { id: found[0], ...found[1] };
};

test('every call the app makes is in the contract', () => {
  const all = requests();
  assert.ok(all.length >= 25, `only ${all.length} requests found`);
  for (const r of all) {
    assert.ok(hasCall(r.method, apiPath(r.url)), `${r.where}: ${r.method} ${apiPath(r.url)} is not in contract/openapi-v1.json`);
  }
  for (const r of all.filter(r => r.request.pagination)) {
    assert.ok(hasCall('GET', apiPath(r.request.pagination.url ?? r.url)), `${r.where} pages through a call not in the contract`);
  }
});

test('every query parameter the app sends is one the call takes', () => {
  for (const r of requests()) {
    const declared = (operation(r.method, apiPath(r.url)).parameters ?? []).filter(p => p.in === 'query').map(p => p.name);
    for (const name of [...Object.keys(r.request.qs ?? {}), ...Object.keys(r.request.pagination?.qs ?? {})]) {
      assert.ok(declared.includes(name), `${r.where} sends ${name}, which ${r.method} ${apiPath(r.url)} does not take`);
    }
  }
});

test('every body field the app sends is in the call request schema, and every required one is sent', () => {
  for (const r of requests().filter(r => r.request.body !== undefined)) {
    const schema = requestSchema(r.method, apiPath(r.url));
    assert.ok(schema, `${r.where}: ${r.method} ${apiPath(r.url)} takes no body`);
    for (const field of Object.keys(r.request.body)) {
      assert.ok(schema.properties[field], `${r.where} sends ${field}, which is not in the request schema`);
    }
    for (const field of schema.required ?? []) {
      assert.ok(field in r.request.body, `${r.where} never sends ${field}, which the request schema requires`);
    }
  }
});

test('every webhook event the app offers is in contract/events.json with publicApi: true', () => {
  const allowed = new Set(publicApiEvents().map(e => e.name));
  const offered = new Set();
  for (const [id, webhook] of Object.entries(manifest.components.webhook)) {
    const attach = readCode(webhook.codeFiles.attach);
    if (Array.isArray(attach.body.events)) attach.body.events.forEach(e => offered.add(e));
    const params = readCode(webhook.codeFiles.params);
    const picker = params.find(p => p.name === 'events');
    if (picker) {
      picker.options.forEach(o => offered.add(o.value));
      picker.default.forEach(e => offered.add(e));
    }
    assert.ok(Array.isArray(attach.body.events) || picker, `webhook ${id} sends no events`);
  }
  for (const name of offered) assert.ok(allowed.has(name), `${name} is offered but a webhook made through the public API is never sent it`);
  assert.ok(!offered.has('ticket.entered_filter') && !offered.has('ticket.left_filter'));
});

test('every trigger in docs/design.md is here with its webhook events', () => {
  const rows = tableRows('| Trigger | Webhook events |');
  assert.equal(rows.length, 13);
  for (const [name, eventsCell] of rows) {
    const label = TRIGGERS.find(t => t.design === name)?.label;
    const module = moduleByLabel(label);
    assert.equal(module.moduleType, 'instant_trigger', label);
    const webhook = manifest.components.webhook[module.webhook];
    const attach = readCode(webhook.codeFiles.attach);
    const params = readCode(webhook.codeFiles.params);
    assert.equal(attach.body.name, `Make: ${label}`);

    const family = /^The (.+) family, picked$/.exec(eventsCell)?.[1];
    if (family) {
      const expected = publicApiEvents(family).map(e => e.name);
      assert.ok(expected.length > 0, `no family ${family}`);
      const picker = params.find(p => p.name === 'events');
      assert.equal(attach.body.events, '{{parameters.events}}', label);
      assert.deepEqual(picker.options.map(o => o.value), expected, `${label} offers the ${family} family`);
      assert.deepEqual(picker.default, expected, `${label} picks the whole family by default`);
      assert.equal(picker.required, true);
      assert.equal(picker.multiple, true);
      const labels = Object.fromEntries(events.map(e => [e.name, e.label]));
      for (const o of picker.options) assert.equal(o.label, labels[o.value]);
      const first = publicApiEvents(family)[0].label;
      assert.match(module.description, /^Triggers when a webhook event occurs related to [^,]+, such as /);
      assert.ok(module.description.toLowerCase().endsWith(`, such as ${first.toLowerCase()}.`), label);
    } else {
      const expected = [...eventsCell.matchAll(/`([^`]+)`/g)].map(m => m[1]);
      assert.deepEqual(attach.body.events, expected, label);
      assert.ok(!params.some(p => p.name === 'events'), `${label} lets people pick events`);
    }

    // The trigger inputs every trigger has.
    const belongsTo = params.find(p => p.name === 'belongsTo');
    const nested = Object.fromEntries(belongsTo.options.map(o => [o.value, o.nested?.[0]]));
    assert.deepEqual(Object.keys(nested), ['company', 'team', 'project', 'orgUnit']);
    assert.equal(nested.team.options, 'rpc://listTeams');
    assert.equal(nested.project.options, 'rpc://listProjects');
    assert.equal(nested.orgUnit.type, 'text');
    for (const name of ['includeDescription', 'includeCommentText']) {
      const param = params.find(p => p.name === name);
      assert.equal(param.type, 'boolean');
      assert.equal(param.default, false);
    }
  }
});

test('every action in docs/design.md is here, calling what the design says', () => {
  const rows = tableRows('| Action | Call | Inputs |');
  assert.equal(rows.length, 10);
  for (const [name, call] of rows) {
    const label = ACTIONS.find(a => a.design === name)?.label;
    const module = moduleByLabel(label);
    const [, method, path] = /`(\w+) ([^`]+)`/.exec(call);
    const communication = readCode(module.codeFiles.communication);
    assert.equal(communication.method, method, label);
    const [address, search] = path.split('?');
    assert.equal(apiPath(communication.url).replace(/\{p\}/g, '{}'), address.replace(/\{[^}]+\}/g, '{}'), label);
    // A search names what it searches by, such as ?search=.
    if (search) {
      assert.ok(search.replace('=', '') in communication.qs, `${label} searches by ${search}`);
    }
    // Each input is a parameter, and each parameter of a body call is sent.
    const params = readCode(module.codeFiles.mappableParams);
    if (communication.body) {
      for (const p of params.filter(p => p.name !== 'ticket')) {
        assert.equal(communication.body[p.name], `{{parameters.${p.name}}}`, `${label} sends ${p.name}`);
      }
    }
  }
});

test('there is one universal module, with the label and description Make sets', () => {
  const universal = Object.values(manifest.components.module).filter(m => m.moduleType === 'universal');
  assert.deepEqual(universal.map(m => [m.label, m.description]), [
    [
      'Make an API call',
      "Sends a custom API call to Cleo Board. You can use this to call endpoints that aren't covered by existing modules.",
    ],
  ]);
  const [url] = readCode(universal[0].codeFiles.mappableParams);
  const example = /`\/api\/public\/v1([^`]+)`/.exec(url.help)[1];
  assert.ok(hasCall('GET', example), `the example path ${example} is in the contract`);
});

test("every module's label and description follow the formats Make's review asks for", () => {
  const modules = Object.values(manifest.components.module);
  const formats = {
    instant_trigger: [/^Watch (new )?[A-Za-z ]+$/, /^Triggers when an? /],
    action: [/^(Get|Create|Update|Move|Add|Report) an? [a-z ]+$/, /^(Returns information about a specific|Creates a new|Updates an?|Moves an?|Adds an?|Reports an?) /],
    search: [/^Search [a-z ]+$/, /^Returns a list of [a-z]+ filtered by /],
    universal: [/^Make an API call$/, /^Sends a custom API call to Cleo Board\. /],
  };
  for (const m of modules) {
    const [label, description] = formats[m.moduleType];
    assert.match(m.label, label);
    assert.match(m.description, description);
    // The verb of an action's description is its label's, and a search is the only module that returns several items.
    const { iterate } = readCode(m.codeFiles.communication).response ?? {};
    assert.equal(Boolean(iterate), m.moduleType === 'search', m.label);
  }
  assert.equal(new Set(modules.map(m => m.label)).size, modules.length, 'two modules have the same label');
  assert.deepEqual(GROUPS.map(g => g.label), ['Triggers', 'Tickets', 'Repository deployments', 'People and teams', 'Other']);
});

test('a limit people set starts at 10, comes last and may be left empty', () => {
  const searches = Object.values(manifest.components.module).filter(m => m.moduleType === 'search');
  const limits = searches.map(m => readCode(m.codeFiles.mappableParams)).filter(params => params.some(p => p.name === 'limit'));
  assert.equal(limits.length, 2);
  for (const params of limits) {
    const limit = params.at(-1);
    assert.deepEqual([limit.name, limit.default, limit.required, limit.advanced], ['limit', 10, undefined, undefined]);
  }
});

test('lists read from Cleo Board start in map mode where a module gets or updates, with ID in their label', () => {
  let found = 0;
  for (const [id, m] of Object.entries(manifest.components.module)) {
    eachParam(readCode(m.codeFiles.mappableParams), param => {
      if (typeof param.options !== 'string' || !param.options.startsWith('rpc://')) return;
      const maps = ['read', 'update', 'delete'].includes(m.actionCrud);
      assert.equal(param.mode, maps ? 'edit' : undefined, `${id} ${param.name}`);
      assert.equal(/\bIDs?\b/.test(param.label), maps, `${id} ${param.name}`);
      if (maps) found += 1;
    });
  }
  assert.equal(found, 2);
});

test('every list and search stops at a limit, which Make asks for before a review', () => {
  for (const type of ['rpc', 'module']) {
    for (const [id, component] of Object.entries(manifest.components[type])) {
      for (const request of [readCode(component.codeFiles.communication)].flat()) {
        if (request.response?.iterate) assert.ok(request.response.limit, `${type} ${id} has no limit`);
      }
    }
  }
});

test('the ticket type, sub-type, workflow status and discard reason choices are the design ones and the contract ones', () => {
  const create = readCode(moduleByLabel('Create a ticket').codeFiles.mappableParams);
  const update = readCode(moduleByLabel('Update a ticket').codeFiles.mappableParams);
  const move = readCode(moduleByLabel('Move a ticket').codeFiles.mappableParams);
  const byName = (params, name) => params.find(p => p.name === name);

  const ticketTypes = [
    ['Investigation', 'Investigation'],
    ['Product quality', 'ProductQuality'],
    ['Feature', 'Feature'],
    ['Technical', 'Technical'],
    ['Action item', 'ActionItem'],
    ['Support', 'Support'],
  ];
  const subTypes = [
    ['Product quality', [['Defect', 'Defect'], ['Change request', 'ChangeRequest']]],
    ['Feature', [['POC', 'POC'], ['MVP', 'MVP'], ['Improvement', 'Improvement']]],
    ['Technical', [['Tech other', 'TechOther'], ['Tech foundations', 'TechFoundations'], ['Tech debt', 'TechDebt'], ['Tech investment', 'TechInvestment']]],
  ];
  for (const params of [create, update]) {
    const ticketType = byName(params, 'ticketType');
    assert.deepEqual(ticketType.options.map(o => [o.label, o.value]), ticketTypes);
    assert.deepEqual(ticketType.options.map(o => o.value), schemas.TicketType.enum);
    const subType = byName(params, 'subType');
    assert.equal(subType.grouped, true);
    assert.deepEqual(subType.options.map(g => [g.label, g.options.map(o => [o.label, o.value])]), subTypes);
  }

  const statuses = byName(move, 'workflowStatus').options.map(o => [o.label, o.value]);
  assert.deepEqual(statuses, [
    ['Cold Storage', 'ColdStorage'],
    ['Triage', 'Triage'],
    ['Backlog', 'Backlog'],
    ['Selected', 'Selected'],
    ['In Progress', 'InProgress'],
    ['Completed', 'Completed'],
    ['Discarded', 'Discarded'],
  ]);
  assert.deepEqual(new Set(statuses.map(s => s[1])), new Set(schemas.WorkflowStatus.enum.filter(s => s !== 'Transferring')));
  const reasons = byName(move, 'discardReason').options.map(o => [o.label, o.value]);
  assert.deepEqual(reasons, [["Won't do", 'WontDo'], ['Duplicate', 'Duplicate']]);
  assert.deepEqual(reasons.map(r => r[1]), schemas.DiscardReasonType.enum);
});

const ADDRESS_HINT =
  "Shown in Cleo Board's Information Center under Public API, such as https://api.staging.cleoboard.com/api/public/v1.";
const CONNECTION_401 = 'Cleo Board did not accept the connection. It may have been revoked or expired.';

/** Every address expression in a connection's or the base's requests. */
function addressExpressions(value, found = []) {
  if (typeof value === 'string') for (const [m] of value.matchAll(/\{\{replace\((?:parameters|connection)\.address,[^}]*\}\}/g)) found.push(m);
  else if (value && typeof value === 'object') Object.values(value).forEach(v => addressExpressions(v, found));
  return found;
}

test('both connections ask for the public API address first, with the design hint', () => {
  for (const [id, connection] of Object.entries(manifest.components.connection)) {
    const [address] = readCode(connection.codeFiles.params);
    assert.deepEqual([address.name, address.type, address.label, address.required], ['address', 'text', 'Public API address', true], id);
    assert.equal(address.help, ADDRESS_HINT, id);
    const pattern = new RegExp(address.validate.pattern);
    assert.ok(pattern.test('https://api.staging.cleoboard.com'));
    assert.ok(!pattern.test('http://api.staging.cleoboard.com'));
  }
});

test('the address drops a trailing slash and a trailing /api/public/v1, the same way everywhere', () => {
  const files = [
    manifest.generalCodeFiles.base,
    ...Object.values(manifest.components.connection).map(c => c.codeFiles.communication),
    manifest.components.module.makeApiCall.codeFiles.communication,
  ];
  const expressions = files.flatMap(path => addressExpressions(readCode(path)));
  assert.ok(expressions.length >= 8, `only ${expressions.length} address expressions found`);
  const normalisers = new Set(expressions.map(e => e.replace(/(parameters|connection)\.address/, 'x')));
  assert.equal(normalisers.size, 1, [...normalisers].join('\n'));
  const [normaliser] = normalisers;
  for (const typed of [
    'https://api.staging.cleoboard.com',
    'https://api.staging.cleoboard.com/',
    'https://api.staging.cleoboard.com/api/public/v1',
    'https://api.staging.cleoboard.com/api/public/v1/',
    'https://api.staging.cleoboard.com//',
  ]) {
    assert.equal(evaluate(normaliser, { x: typed }), 'https://api.staging.cleoboard.com', typed);
  }
});

test('the personal access token connection asks for the token the design names, and tests it with GET /me', () => {
  const connection = manifest.components.connection[ALT_CONNECTION];
  const params = readCode(connection.codeFiles.params);
  assert.deepEqual(params.map(p => [p.name, p.type, p.label, p.required]), [
    ['address', 'text', 'Public API address', true],
    ['token', 'password', 'Personal access token', true],
  ]);
  assert.equal(params[1].help, 'Make one on Connected AI apps in Cleo Board, with the Read, Write and Webhooks scopes.');
  const communication = readCode(connection.codeFiles.communication);
  assert.equal(apiPath(communication.url), '/me');
  assert.equal(communication.response.metadata.value, '{{body.name}} at {{body.companyName}}');
  assert.equal(
    communication.response.error['401'].message,
    'Cleo Board did not accept the token. It may be wrong, revoked or expired.',
  );
});

test('Sign in with Cleo Board asks only for the address, and tests itself with GET /me', () => {
  const connection = manifest.components.connection[CONNECTION];
  assert.deepEqual(readCode(connection.codeFiles.params).map(p => p.name), ['address']);
  const { info } = readCode(connection.codeFiles.communication);
  assert.equal(apiPath(info.url), '/me');
  assert.equal(info.response.metadata.value, '{{body.name}} at {{body.companyName}}');
  assert.equal(info.response.error['401'].message, CONNECTION_401);
  assert.equal(readCode(manifest.generalCodeFiles.base).response.error['401'].message, CONNECTION_401);
});

test("Sign in with Cleo Board calls the OAuth addresses the contract's oauth scheme names", () => {
  const flow = openApi.components.securitySchemes.oauth.flows.authorizationCode;
  const { authorize, token, refresh } = readCode(manifest.components.connection[CONNECTION].codeFiles.communication);
  const pathOf = url => url.replace(/^\{\{[^}]*\}\}/, '');
  assert.equal(pathOf(authorize.url), new URL(flow.authorizationUrl).pathname);
  assert.equal(pathOf(token.url), new URL(flow.tokenUrl).pathname);
  assert.equal(pathOf(refresh.url), new URL(flow.tokenUrl).pathname);
  assert.equal(token.method, 'POST');
  assert.equal(refresh.method, 'POST');
  // It asks for every tier the contract offers, by default. The narrow scopes are for marketplace apps.
  const defaultScope = readCode(manifest.components.connection[CONNECTION].codeFiles.defaultScope);
  assert.deepEqual(defaultScope, Object.keys(flow.scopes).filter(scope => scope.startsWith('pmt.')));
  assert.deepEqual(readCode(manifest.components.connection[CONNECTION].codeFiles.common), { clientId: 'cleoboard-make' });
});

test('every interface field of an action or search is in the contract schema', () => {
  for (const [label, schema] of [
    ['Create a ticket', 'Ticket'],
    ['Update a ticket', 'Ticket'],
    ['Move a ticket', 'Ticket'],
    ['Get a ticket', 'Ticket'],
    ['Search tickets', 'Ticket'],
    ['Search people', 'Person'],
    ['Search teams', 'Team'],
    ['Add a sub ticket', 'SubTicket'],
    ['Add a comment', 'Comment'],
    ['Report a repository deployment', 'RepositoryDeployment'],
  ]) {
    const iface = readCode(moduleByLabel(label).codeFiles.interface);
    assert.deepEqual(iface.map(p => p.name), Object.keys(schemas[schema].properties), label);
  }
});

test('every trigger interface describes the members its webhook events carry', () => {
  for (const [id, module] of Object.entries(manifest.components.module).filter(([, m]) => m.moduleType === 'instant_trigger')) {
    const iface = readCode(module.codeFiles.interface);
    const names = iface.map(p => p.name);
    assert.deepEqual(names, ['id', 'type', 'schemaVersion', 'timestamp', 'companyId', 'sample', 'data'], id);
    const data = iface.find(p => p.name === 'data').spec.map(p => p.name);
    assert.ok(data.includes('actor') && data.includes('subject') && data.includes('changes'), id);
    const fields = [];
    eachParam(iface, p => fields.push(p));
    for (const p of fields) assert.ok(['text', 'number', 'boolean', 'date', 'collection', 'array', 'any'].includes(p.type), `${id} ${p.name}`);
  }
});
