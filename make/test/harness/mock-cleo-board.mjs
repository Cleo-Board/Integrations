// A stand-in for Cleo Board's public API, built from contract/openapi-v1.json. It refuses any call the contract does
// not publish, any query parameter the call does not take and any body its request schema refuses, and it checks every
// answer it gives against the contract too, so a test cannot pass on a shape Cleo Board would never send.
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { openApi } from '../../../scripts/contract.mjs';
import { catalogSamples } from '../../scripts/generate.mjs';

export const TOKEN = 'pmt_pat_make_test';

// Sign in with Cleo Board, as the server takes it for the built-in client cleoboard-make. The addresses' paths come
// from the contract, so a change on the server fails the tests.
const oauthFlow = openApi.components.securitySchemes.oauth.flows.authorizationCode;
export const OAUTH = {
  clientId: 'cleoboard-make',
  authorizePath: new URL(oauthFlow.authorizationUrl).pathname,
  tokenPath: new URL(oauthFlow.tokenUrl).pathname,
  // The app asks for the tiers. The narrow scopes, such as tickets:read, are for marketplace apps.
  scopes: Object.keys(oauthFlow.scopes).filter(scope => scope.startsWith('pmt.')),
  redirectUris: ['https://www.make.com/oauth/cb/app', 'https://www.integromat.com/oauth/cb/app'],
  accessTokenSeconds: 3600,
};
const UNRESERVED = /^[A-Za-z0-9\-._~]{43,128}$/;
const newToken = prefix => `${prefix}${randomBytes(24).toString('base64url')}`;
const PREFIX = '/api/public/v1';
const SCHEMA_ID = 'https://cleoboard.test/openapi.json';

// OpenAPI 3.0's nullable, as plain JSON Schema.
function withNull(schema) {
  if (Array.isArray(schema)) return schema.map(withNull);
  if (!schema || typeof schema !== 'object') return schema;
  const copy = Object.fromEntries(Object.entries(schema).map(([k, v]) => [k, k === 'properties' ? mapValues(v, withNull) : withNull(v)]));
  if (copy.nullable) {
    delete copy.nullable;
    return { anyOf: [copy, { type: 'null' }] };
  }
  return copy;
}
const mapValues = (object, fn) => Object.fromEntries(Object.entries(object).map(([k, v]) => [k, fn(v)]));

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema({ $id: SCHEMA_ID, components: { schemas: mapValues(openApi.components.schemas, withNull) } });

const validators = new Map();
export function validatorFor(schema) {
  const key = JSON.stringify(schema);
  if (!validators.has(key)) {
    const ref = schema.$ref ? { $ref: `${SCHEMA_ID}${schema.$ref}` } : withNull(JSON.parse(key.replaceAll('"#/components', `"${SCHEMA_ID}#/components`)));
    validators.set(key, ajv.compile(ref));
  }
  return validators.get(key);
}

export function schemaRef(name) {
  return validatorFor({ $ref: `#/components/schemas/${name}` });
}

const operations = Object.entries(openApi.paths).flatMap(([path, ops]) =>
  Object.entries(ops)
    .filter(([, op]) => op && op.responses)
    .map(([method, op]) => ({
      method: method.toUpperCase(),
      path,
      pattern: new RegExp(`^${path.replace(/\{[^}]+\}/g, '([^/]+)')}$`),
      names: [...path.matchAll(/\{([^}]+)\}/g)].map(m => m[1]),
      op,
    })),
);

function findOperation(method, pathname) {
  // A literal segment wins over a parameter, as /webhooks/samples over /webhooks/{webhookId}.
  const matches = operations
    .filter(o => o.method === method && o.pattern.test(pathname))
    .sort((a, b) => a.names.length - b.names.length);
  const found = matches[0];
  if (!found) return undefined;
  const values = found.pattern.exec(pathname).slice(1).map(decodeURIComponent);
  return { ...found, params: Object.fromEntries(found.names.map((n, i) => [n, values[i]])) };
}

const error = (status, message) => ({ status, body: { message } });

function page(items, url, size = 2) {
  const start = Number(url.searchParams.get('cursor') ?? 0);
  const limit = Math.min(Number(url.searchParams.get('limit') ?? 50), size);
  const end = start + limit;
  return { status: 200, body: { items: items.slice(start, end), nextCursor: end < items.length ? String(end) : null } };
}

export const ids = {
  company: '0199a000-0000-7000-8000-000000000001',
  person: '0199a000-0000-7000-8000-000000000002',
  ben: '0199a000-0000-7000-8000-000000000003',
  team: '0199a000-0000-7000-8000-000000000004',
  projectTeam: '0199a000-0000-7000-8000-000000000005',
  ticket: '0199a000-0000-7000-8000-000000000006',
  project: '0199a000-0000-7000-8000-000000000007',
  field: '0199a000-0000-7000-8000-000000000010',
  field2: '0199a000-0000-7000-8000-000000000011',
  comment: '0199a000-0000-7000-8000-000000000020',
  subTicket: '0199a000-0000-7000-8000-000000000021',
  repositoryDeployment: '0199a000-0000-7000-8000-000000000022',
};

export function ticket(overrides = {}) {
  return {
    id: ids.ticket,
    key: 'chk-42',
    title: 'Ship the checkout',
    summary: 'Customers can pay without an account.',
    descriptionHtml: '<p>Guest checkout.</p>',
    ticketType: 'Feature',
    subType: 'MVP',
    teamId: ids.team,
    teamKey: 'chk',
    workflowStatus: 'Triage',
    customStatus: null,
    livePercentage: 0,
    assigneeIds: [],
    parents: [],
    customFields: [],
    createdById: ids.person,
    createdAt: '2026-12-15T08:00:00Z',
    closedById: null,
    closedAt: null,
    updatedAt: '2026-12-15T08:00:00Z',
    url: `https://app.example.com/tickets/${ids.ticket}`,
    ...overrides,
  };
}

/** Starts the stand-in on a free port. */
export async function startMock() {
  const state = {
    calls: [],
    errors: [],
    webhooks: new Map(),
    nextWebhook: 1,
    overrides: [],
    scopes: ['pmt.read', 'pmt.write', 'pmt.webhooks'],
    // Codes, access tokens and refresh tokens Sign in with Cleo Board was given. A reset keeps them, so a connection
    // made before a test still works in it.
    oauth: { codes: new Map(), accessTokens: new Set(), refreshTokens: new Map(), retired: new Set() },
  };
  const samples = catalogSamples();

  const teams = [
    { id: ids.team, key: 'chk', name: 'Checkout', summary: '', isProjectTeam: false },
    { id: '0199a000-0000-7000-8000-000000000008', key: 'eng', name: 'Engineering', summary: 'Platform work.', isProjectTeam: false },
    { id: ids.projectTeam, key: null, name: 'Checkout rebuild', summary: '', isProjectTeam: true },
  ];
  const projects = [
    { id: ids.project, key: 'checkout-rebuild', name: 'Checkout rebuild', summary: '', startDate: '2026-11-02', endDate: null, phases: [] },
  ];
  const people = [
    { id: ids.person, alias: 'ada', name: 'Ada Admin', role: 'Engineer' },
    { id: ids.ben, alias: 'ben', name: 'Ben Builder', role: '' },
    { id: '0199a000-0000-7000-8000-000000000009', alias: 'cy', name: 'Cy Checker', role: 'Tester' },
  ];
  const tickets = [
    ticket({ key: 'chk-44', title: 'Refund the card' }),
    ticket({ key: 'chk-43', title: 'Partial refund' }),
    ticket({ key: 'chk-42' }),
    ticket({ key: 'chk-41', title: 'Refund by wallet' }),
  ];
  const customFields = [
    { id: ids.field, name: 'Customer', description: '', fieldType: 'Text', options: [], isRequired: true },
    { id: ids.field2, name: 'Severity', description: 'How bad it is.', fieldType: 'DropDown', options: ['Low', 'High'], isRequired: false },
  ];

  const handlers = {
    'GET /me': () => ({
      status: 200,
      body: { companyId: ids.company, companyName: 'Acme', personId: ids.person, agentId: null, appInstallId: null, name: 'Ada Admin', via: 'Make', scopes: state.scopes },
    }),
    'GET /teams': ({ url }) => page(teams.filter(t => holds(url, t.name, t.key)), url),
    'GET /projects': ({ url }) => page(projects, url),
    'GET /people': ({ url }) => {
      const email = url.searchParams.get('email');
      return page(email === null ? people : people.filter(p => `${p.alias}@acme.test` === email.toLowerCase()), url);
    },
    'GET /tickets': ({ url }) => page(tickets.filter(t => holds(url, t.title, t.summary, t.key)), url),
    'GET /teams/{team}/custom-fields': ({ params, url }) => {
      if (!teams.some(t => t.key === params.team || t.id === params.team)) return error(404, 'Nothing in the company has that key or id.');
      if (!url.searchParams.get('ticketType')) return error(400, 'Name the ticket type.');
      return { status: 200, body: { items: customFields, nextCursor: null } };
    },
    'POST /tickets': ({ body }) => ({
      status: 201,
      body: ticket({
        title: body.title,
        ticketType: body.ticketType,
        subType: body.subType ?? null,
        assigneeIds: body.assigneeIds ?? [],
        customFields: (body.customFields ?? []).map(f => ({ fieldId: f.fieldId, name: 'Customer', value: f.value })),
      }),
    }),
    'GET /tickets/{ticket}': ({ params }) =>
      params.ticket === 'chk-42' || params.ticket === ids.ticket ? { status: 200, body: ticket() } : error(404, 'Nothing in the company has that key or id.'),
    'PATCH /tickets/{ticket}': ({ body }) => ({ status: 200, body: ticket({ ...pick(body, ['title', 'summary', 'ticketType', 'subType', 'assigneeIds']) }) }),
    'POST /tickets/{ticket}/move': ({ body }) => {
      if (body.workflowStatus === 'Discarded' && !body.discardReason) return error(400, 'Say why the ticket is discarded.');
      return { status: 200, body: ticket({ workflowStatus: body.workflowStatus, customStatus: body.customStatus ?? null }) };
    },
    'POST /tickets/{ticket}/comments': ({ body }) => ({
      status: 201,
      body: {
        id: ids.comment,
        ticketId: ids.ticket,
        section: body.section ?? 'General',
        contentHtml: body.contentHtml,
        replyToCommentId: body.replyToCommentId ?? null,
        createdById: ids.person,
        via: 'Make',
        createdAt: '2026-12-15T08:05:00Z',
        editedAt: null,
        isRemoved: false,
      },
    }),
    'POST /tickets/{ticket}/sub-tickets': ({ body }) => ({
      status: 201,
      body: {
        id: ids.subTicket,
        ticketId: ids.ticket,
        title: body.title,
        description: body.description ?? '',
        subTicketType: body.subTicketType ?? 'Task',
        workflowStatus: 'Selected',
        assigneeIds: body.assigneeIds ?? [],
        createdById: ids.person,
        createdAt: '2026-12-15T08:05:00Z',
      },
    }),
    'POST /repository-deployments': ({ body }) => {
      if (!body.commit && !body.tickets?.length && !body.pullRequests?.length) return error(400, 'It names no commit, pull request or ticket, so it moves nothing.');
      return {
        status: 201,
        body: {
          id: ids.repositoryDeployment,
          teamId: body.team ? ids.team : null,
          repository: body.repository ?? null,
          commit: body.commit ?? null,
          environment: body.environment ?? 'production',
          status: body.status ?? 'Success',
          livePercentage: body.livePercentage ?? 100,
          title: body.title ?? null,
          url: body.url ?? null,
          deployedAt: body.deployedAt ?? '2026-12-15T08:00:00Z',
          receivedAt: '2026-12-15T08:00:04Z',
          problem: null,
          ticketKeys: [],
        },
      };
    },
    'POST /webhooks': ({ body }) => {
      if (!state.scopes.includes('pmt.webhooks')) return error(403, 'This personal access token lacks the Webhooks scope.');
      if (['team', 'project', 'orgUnit'].filter(k => body[k] !== undefined && body[k] !== null).length > 1) {
        return error(400, 'Name at most one of team, project and org unit.');
      }
      const unknown = body.events.find(e => !samples[e]);
      if (unknown) return error(400, `There is no webhook event called ${unknown}.`);
      const id = `0199a000-0000-7000-8000-${String(state.nextWebhook++).padStart(12, '0')}`;
      const belongsTo = body.team
        ? { type: 'Team', id: ids.team, name: body.team }
        : body.project
          ? { type: 'Project', id: ids.project, name: 'Checkout rebuild' }
          : body.orgUnit
            ? { type: 'OrgUnit', id: ids.team, name: body.orgUnit }
            : { type: 'Company', id: null, name: 'Acme' };
      const webhook = {
        id,
        name: body.name ?? 'Make',
        url: body.url,
        events: body.events,
        belongsTo,
        includeDescription: body.includeDescription ?? false,
        includeCommentText: body.includeCommentText ?? false,
        schemaVersion: 3,
        isEnabled: true,
        createdAtUtc: '2026-12-15T08:00:00Z',
      };
      state.webhooks.set(id, webhook);
      return { status: 201, body: { ...webhook, signingSecret: `whsec_${randomBytes(24).toString('base64')}` } };
    },
    'GET /webhooks': () => ({ status: 200, body: { items: [...state.webhooks.values()] } }),
    'GET /webhooks/{webhookId}': ({ params }) =>
      state.webhooks.has(params.webhookId) ? { status: 200, body: state.webhooks.get(params.webhookId) } : error(404, 'Nothing in the company has that key or id.'),
    'DELETE /webhooks/{webhookId}': ({ params }) =>
      state.webhooks.delete(params.webhookId) ? { status: 204 } : error(404, 'Nothing in the company has that key or id.'),
    'GET /webhooks/samples': ({ url }) => {
      if (!state.scopes.includes('pmt.webhooks')) return error(403, 'This personal access token lacks the Webhooks scope.');
      const name = url.searchParams.get('eventType');
      if (!name) return error(400, 'Name the webhook event.');
      if (!samples[name]) return error(400, `There is no webhook event called ${name}.`);
      return { status: 200, body: { items: [samples[name]] } };
    },
  };

  const oauthError = (code, description) => ({ status: 400, body: { error: code, error_description: description } });

  /** The consent page, answered at once as if the person approved: back to the redirect address with a code. */
  function authorize(url, call) {
    const q = Object.fromEntries(url.searchParams);
    const problems = [];
    if (q.client_id !== OAUTH.clientId) problems.push(`client_id is ${q.client_id}`);
    if (!OAUTH.redirectUris.includes(q.redirect_uri)) problems.push(`redirect_uri ${q.redirect_uri} is not one cleoboard-make takes`);
    if (q.response_type !== 'code') problems.push('response_type is not code');
    const scopes = (q.scope ?? '').split(' ');
    if (!scopes.every(scope => OAUTH.scopes.includes(scope))) problems.push(`scope ${q.scope} has an unknown scope`);
    if (q.resource !== `${address}/api/public`) problems.push(`resource is ${q.resource}`);
    if (q.code_challenge_method !== 'S256') problems.push('PKCE is not S256');
    if (!/^[A-Za-z0-9_-]{43}$/.test(q.code_challenge ?? '')) problems.push('code_challenge is not base64url SHA-256');
    if (problems.length) {
      call.problems = problems;
      return { status: 400, body: { message: `Mock refused the sign-in: ${problems.join(', ')}` } };
    }
    const code = newToken('code_');
    state.oauth.codes.set(code, { ...q, issuedAt: Date.now() });
    const back = new URL(q.redirect_uri);
    back.searchParams.set('code', code);
    if (q.state) back.searchParams.set('state', q.state);
    return { status: 302, headers: { location: back.toString() } };
  }

  function issue(scope) {
    const access = newToken('pmt_oat_');
    const refresh = newToken('pmt_ort_');
    state.oauth.accessTokens.add(access);
    state.oauth.refreshTokens.set(refresh, { scope });
    return {
      status: 200,
      body: { access_token: access, token_type: 'Bearer', expires_in: OAUTH.accessTokenSeconds, refresh_token: refresh, scope },
    };
  }

  function token(req, raw, url, call) {
    if (!(req.headers['content-type'] ?? '').startsWith('application/x-www-form-urlencoded')) {
      call.problems = ['the token request is not form encoded'];
      return oauthError('invalid_request', 'The token request must be form encoded.');
    }
    const form = Object.fromEntries(new URLSearchParams(raw));
    call.form = form;
    if (form.client_secret !== undefined) {
      call.problems = ['a public client sends no client secret'];
      return oauthError('invalid_client', 'cleoboard-make has no client secret.');
    }
    if (form.client_id !== OAUTH.clientId) return oauthError('invalid_client', 'Unknown client.');
    if (form.grant_type === 'authorization_code') {
      const issued = state.oauth.codes.get(form.code);
      state.oauth.codes.delete(form.code); // a code works once
      if (!issued || Date.now() - issued.issuedAt > 120_000) return oauthError('invalid_grant', 'The code is unknown, used or expired.');
      if (form.redirect_uri !== issued.redirect_uri) return oauthError('invalid_grant', 'redirect_uri differs from the authorize request.');
      if (form.resource !== undefined && form.resource !== issued.resource) return oauthError('invalid_target', 'resource differs.');
      if (!UNRESERVED.test(form.code_verifier ?? '')) {
        return oauthError('invalid_request', 'code_verifier must be 43 to 128 unreserved characters.');
      }
      const challenge = createHash('sha256').update(form.code_verifier).digest('base64url');
      if (challenge !== issued.code_challenge) return oauthError('invalid_grant', 'code_verifier does not match code_challenge.');
      return issue(issued.scope);
    }
    if (form.grant_type === 'refresh_token') {
      const held = state.oauth.refreshTokens.get(form.refresh_token);
      if (!held) return oauthError('invalid_grant', 'The refresh token is unknown, used, expired or revoked.');
      // Every refresh answers a new refresh token, and the old one stops working.
      state.oauth.refreshTokens.delete(form.refresh_token);
      state.oauth.retired.add(form.refresh_token);
      return issue(held.scope);
    }
    return oauthError('unsupported_grant_type', `${form.grant_type} is not supported.`);
  }

  /** Ends every Sign in with Cleo Board connection, as revoking the app in Cleo Board does. */
  function revokeAll() {
    state.oauth.accessTokens.clear();
    state.oauth.refreshTokens.clear();
  }

  let address;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf8');
    const call = { method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, raw };
    state.calls.push(call);

    const send = ({ status, body, headers = {}, html }) => {
      call.status = status;
      if (html !== undefined) {
        // What a host that is not the public API answers, such as the one people open Cleo Board at.
        res.writeHead(status, { 'content-type': 'text/html', ...headers });
        return res.end(html);
      }
      res.writeHead(status, body === undefined ? headers : { 'content-type': 'application/json', ...headers });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };

    if (url.pathname === OAUTH.authorizePath || url.pathname === OAUTH.tokenPath) {
      call.operation = `${req.method} ${url.pathname}`;
      const override = state.overrides.find(o => o.key === call.operation && (o.when ?? (() => true))(call));
      if (override) return send(override.answer(call));
      if (req.method === 'GET' && url.pathname === OAUTH.authorizePath) return send(authorize(url, call));
      if (req.method === 'POST' && url.pathname === OAUTH.tokenPath) return send(token(req, raw, url, call));
      return send(error(405, 'Not allowed.'));
    }

    if (!url.pathname.startsWith(PREFIX)) return send(error(404, 'Not the public API.'));
    const operation = findOperation(req.method, url.pathname);
    if (!operation) return send(error(405, `The contract publishes no ${req.method} ${url.pathname}.`));
    call.operation = `${operation.method} ${operation.path.slice(PREFIX.length)}`;

    const problems = [];
    const declared = new Set((operation.op.parameters ?? []).filter(p => p.in === 'query').map(p => p.name));
    for (const name of url.searchParams.keys()) if (!declared.has(name)) problems.push(`query parameter ${name} is not in the contract`);
    let body;
    if (raw) {
      try {
        body = JSON.parse(raw);
      } catch {
        problems.push('the body is not JSON');
      }
    }
    call.body = body;
    const requestSchema = operation.op.requestBody?.content?.['application/json']?.schema;
    if (requestSchema) {
      if (body === undefined) problems.push('the call needs a body');
      else if (!validatorFor(requestSchema)(body)) problems.push(ajv.errorsText(validatorFor(requestSchema).errors));
    } else if (body !== undefined) problems.push('the call takes no body');
    if (problems.length) {
      call.problems = problems;
      return send(error(400, `Mock refused the call: ${problems.join(', ')}`));
    }

    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    if (bearer !== TOKEN && !state.oauth.accessTokens.has(bearer)) {
      return send(error(401, 'The token is missing, mistyped, expired or revoked.'));
    }

    const key = call.operation;
    const override = state.overrides.find(o => o.key === key && (o.when ?? (() => true))(call));
    const answer = override ? override.answer(call) : handlers[key]({ params: operation.params, url, body });

    // Every answer must be one the contract describes, unless it stands for another host. A test fails when the mock
    // broke it (see errors).
    if (answer.html !== undefined) return send(answer);
    const described = operation.op.responses[String(answer.status)];
    const responseSchema = described?.content?.['application/json']?.schema;
    if (!described) state.errors.push(`The contract gives ${key} no ${answer.status} answer.`);
    else if (responseSchema && !validatorFor(responseSchema)(answer.body)) {
      state.errors.push(`The mock's ${answer.status} answer to ${key} breaks the contract: ${ajv.errorsText(validatorFor(responseSchema).errors)}`);
    }
    send(answer);
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  address = `http://127.0.0.1:${server.address().port}`;
  return {
    address,
    revokeAll,
    state,
    calls: () => state.calls,
    callsTo: key => state.calls.filter(c => c.operation === key),
    reset() {
      state.calls.length = 0;
      state.errors.length = 0;
      state.webhooks.clear();
      state.overrides.length = 0;
      state.scopes = ['pmt.read', 'pmt.write', 'pmt.webhooks'];
    },
    /** Answers one kind of call differently, such as with a 429. */
    answer(key, answer, when) {
      state.overrides.push({ key, answer: typeof answer === 'function' ? answer : () => answer, when });
    },
    close: () => new Promise(resolve => server.close(resolve)),
  };
}

/** Whether one of the values holds the call's search, as the server matches it. True when the call has none. */
function holds(url, ...values) {
  const search = url.searchParams.get('search');
  return search === null || values.some(v => v?.toLowerCase().includes(search.toLowerCase()));
}

function pick(object, keys) {
  return Object.fromEntries(keys.filter(k => object[k] !== undefined && object[k] !== null).map(k => [k, object[k]]));
}
