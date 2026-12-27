// Runs the app's definitions the way Make's documentation says Make runs them: base merged into each request of a
// module, RPC, attach and detach, templates evaluated, undefined members left out, errors typed by status, pagination
// followed and a webhook's receiver applied to an incoming body. Only what the definitions use is covered.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'jsonc-parser';
import { ALT_CONNECTION, appDir, CONNECTION } from '../../scripts/generate.mjs';
import { evaluate } from './iml.mjs';

export function readCode(path) {
  const errors = [];
  const value = parse(readFileSync(join(appDir, path), 'utf8'), errors, { allowTrailingComma: false });
  if (errors.length) throw new Error(`${path} is not valid JSON with comments`);
  return value;
}

export const manifest = JSON.parse(readFileSync(join(appDir, 'makecomapp.json'), 'utf8'));
const base = readCode(manifest.generalCodeFiles.base);

export function code(type, id, key) {
  const component = manifest.components[type][id];
  if (!component) throw new Error(`No ${type} ${id} in makecomapp.json`);
  return readCode(component.codeFiles[key]);
}

export class MakeError extends Error {
  constructor(type, message, statusCode) {
    super(message);
    this.type = type;
    this.statusCode = statusCode;
  }
}

function defaultErrorType(status) {
  if (status === 429) return 'RateLimitError';
  if (status >= 500) return 'ConnectionError';
  return 'RuntimeError';
}

function prune(value) {
  // Make hands a date parameter over as a date, and writes it into the body as UTC text.
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map(prune);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, prune(v)]));
  }
  return value;
}

/**
 * Runs a communication: one request or a list of them.
 * @param useBase false for a connection's own test, which Make runs without the base.
 */
export async function communicate(spec, context, { useBase = true } = {}) {
  const requests = Array.isArray(spec) ? spec : [spec];
  const ctx = { temp: {}, ...context };
  let result = { output: undefined, items: undefined, data: undefined, metadata: undefined, requests: 0 };
  for (const request of requests) {
    if (request.condition !== undefined && !evaluate(request.condition, ctx)) continue;
    result = await runRequest(request, ctx, useBase);
  }
  return result;
}

async function runRequest(request, ctx, useBase) {
  if (request.temp) Object.assign(ctx.temp, evaluate(request.temp, ctx));
  const merged = useBase
    ? {
        ...request,
        headers: { ...base.headers, ...request.headers },
        error: mergeErrors(base.response?.error, request.response?.error),
      }
    : { ...request, error: request.response?.error };

  if (request.url === undefined) {
    // A request with no address only shapes data, as Make allows.
    return processResponse(request, ctx, undefined, {});
  }

  const items = [];
  let pages = 0;
  let qs = { ...(request.qs ?? {}) };
  let last;
  for (;;) {
    const answer = await send(merged, qs, ctx, useBase);
    pages += 1;
    const evaluated = processResponse(request, ctx, answer.body, answer);
    last = evaluated;
    if (evaluated.items) items.push(...evaluated.items);
    const limit = request.response?.limit === undefined ? undefined : Number(evaluate(request.response.limit, ctx));
    if (limit !== undefined && items.length >= limit) {
      items.length = limit;
      break;
    }
    if (!request.pagination || pages >= 50) break;
    const pageContext = { ...ctx, body: answer.body, headers: answer.headers };
    if (!evaluate(request.pagination.condition ?? true, pageContext)) break;
    qs = { ...qs, ...evaluate(request.pagination.qs ?? {}, pageContext) };
  }
  return { ...last, items: request.response?.iterate ? items : undefined, requests: pages };
}

function mergeErrors(baseError = {}, ownError = {}) {
  return { ...baseError, ...ownError };
}

async function send(request, qs, ctx, useBase) {
  const url = evaluate(request.url, ctx);
  const full = useBase && url.startsWith('/') ? `${evaluate(base.baseUrl, ctx)}${url}` : url;
  const target = new URL(full);
  for (const [k, v] of Object.entries(prune(evaluate(qs, ctx)))) {
    for (const each of [v].flat()) if (each !== undefined && each !== null) target.searchParams.append(k, String(each));
  }
  const method = evaluate(request.method ?? 'GET', ctx);
  const headers = prune(evaluate(request.headers ?? {}, ctx));
  let body;
  let sent;
  if (request.body !== undefined) {
    sent = prune(evaluate(request.body, ctx));
    if (request.type === 'text') {
      // Sent as it is, with the content type the module's headers give.
      body = typeof sent === 'object' && sent !== null ? JSON.stringify(sent) : sent;
    } else if (request.type === 'urlencoded') {
      body = new URLSearchParams(Object.entries(sent).map(([k, v]) => [k, String(v)])).toString();
      headers['content-type'] = 'application/x-www-form-urlencoded';
    } else {
      body = JSON.stringify(sent);
      headers['content-type'] = 'application/json';
    }
  }
  const response = await fetch(target, { method, headers, body });
  const text = await response.text();
  let parsed;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    parsed = text;
  }
  const answer = { statusCode: response.status, body: parsed, headers: Object.fromEntries(response.headers) };
  ctx.lastRequest = { method, url: target.toString(), headers, body: sent };

  if (response.status >= 400) {
    const errorContext = { ...ctx, ...answer };
    const own = request.error?.[String(response.status)];
    const message = evaluate(own?.message ?? request.error?.message ?? `[${response.status}] Error`, errorContext);
    const type = own?.type ?? request.error?.type ?? defaultErrorType(response.status);
    throw new MakeError(type, message, response.status);
  }
  return answer;
}

function processResponse(request, ctx, body, answer) {
  const response = request.response ?? {};
  const rctx = { ...ctx, body, headers: answer.headers, statusCode: answer.statusCode };
  if (response.valid !== undefined) {
    const valid = typeof response.valid === 'object' ? response.valid : { condition: response.valid };
    if (!evaluate(valid.condition, rctx)) {
      throw new MakeError(valid.type ?? 'RuntimeError', evaluate(valid.message ?? 'Response marked as invalid.', rctx));
    }
  }
  if (response.temp) Object.assign(ctx.temp, evaluate(response.temp, rctx));
  rctx.temp = ctx.temp;
  let items;
  let output;
  if (response.iterate) {
    const source = evaluate(response.iterate, rctx) ?? [];
    items = source.map(item => (response.output === undefined ? item : evaluate(response.output, { ...rctx, item })));
  } else {
    output = response.output === undefined ? body : evaluate(response.output, rctx);
  }
  return {
    output,
    items,
    data: response.data && evaluate(response.data, rctx),
    metadata: response.metadata && evaluate(response.metadata, rctx),
    expires: response.expires && evaluate(response.expires, rctx),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// What Make does with each component.

/** A personal access token connection's parameters, which modules read as connection. */
export function connectionFor(mock, overrides = {}) {
  return { address: `${mock.address}/`, token: overrides.token ?? 'pmt_pat_make_test', ...overrides };
}

/** The personal access token connection's test, which Make runs without the base. */
export async function testConnection(parameters) {
  return communicate(code('connection', ALT_CONNECTION, 'communication'), { parameters }, { useBase: false });
}

// ---------------------------------------------------------------------------------------------------------------
// Sign in with Cleo Board, as Make's OAuth 2.0 connection documentation describes it.

/** Where Make sends the browser back, as oauth.localRedirectUri holds it on Make's own servers. */
export const MAKE_REDIRECT = 'https://www.make.com/oauth/cb/app';

function oauthContext(parameters, extra = {}) {
  return {
    parameters,
    common: code('connection', CONNECTION, 'common'),
    oauth: {
      scope: code('connection', CONNECTION, 'defaultScope'),
      localRedirectUri: MAKE_REDIRECT,
      makeRedirectUri: MAKE_REDIRECT,
      redirectUri: 'https://www.integromat.com/oauth/cb/app',
    },
    temp: {},
    data: {},
    ...extra,
  };
}

/** Make keeps a connection's data as JSON, so a date comes back as text. */
const kept = data => JSON.parse(JSON.stringify(data));

/**
 * Creates a Sign in with Cleo Board connection: authorize (the person consents at once), token, then info.
 * Returns what Make keeps, the address the browser was sent to and the connection modules read.
 */
export async function signIn(parameters, { oauth = {} } = {}) {
  const spec = code('connection', CONNECTION, 'communication');
  const ctx = oauthContext(parameters);
  Object.assign(ctx.oauth, oauth);

  // preauthorize is not used. authorize sends the browser to its address, and Make adds state.
  Object.assign(ctx.temp, evaluate(spec.authorize.temp ?? {}, ctx));
  const authorizeUrl = new URL(evaluate(spec.authorize.url, ctx));
  for (const [k, v] of Object.entries(prune(evaluate(spec.authorize.qs, ctx)))) authorizeUrl.searchParams.set(k, String(v));
  const state = randomUUID();
  authorizeUrl.searchParams.set('state', state);

  const consent = await fetch(authorizeUrl, { redirect: 'manual' });
  const location = consent.headers.get('location');
  if (!location) throw new MakeError('RuntimeError', `The consent page refused: ${await consent.text()}`, consent.status);
  const back = new URL(location);
  const query = Object.fromEntries(back.searchParams);
  if (query.state !== state) throw new MakeError('RuntimeError', 'The state came back changed.');
  if (query.error) throw new MakeError('RuntimeError', query.error_description ?? query.error);
  Object.assign(ctx.temp, evaluate(spec.authorize.response?.temp ?? {}, { ...ctx, query }));

  const token = await runRequest(spec.token, ctx, false);
  const tokenRequest = ctx.lastRequest;
  ctx.data = kept({ ...ctx.data, ...token.data });
  const info = await runRequest(spec.info, { ...ctx, connection: { ...parameters, ...ctx.data } }, false);
  return {
    authorizeUrl,
    redirectUri: back.origin + back.pathname,
    verifier: ctx.temp.codeVerifier,
    tokenRequest,
    data: ctx.data,
    expires: token.expires,
    metadata: info.metadata,
    connection: { ...parameters, ...ctx.data },
  };
}

/** What Make does before a module runs: refresh when the refresh condition holds. Returns the data Make then keeps. */
export async function refreshIfDue(parameters, data, now) {
  const spec = code('connection', CONNECTION, 'communication');
  const ctx = oauthContext(parameters, { data, ...(now ? { now } : {}) });
  if (!evaluate(spec.refresh.condition, ctx)) return { refreshed: false, data };
  const result = await runRequest(spec.refresh, ctx, false);
  return { refreshed: true, data: kept({ ...data, ...result.data }), expires: result.expires, request: ctx.lastRequest };
}

export async function runModule(id, connection, parameters) {
  const result = await communicate(code('module', id, 'communication'), { connection, parameters });
  return result.items ?? result.output;
}

export async function runRpc(id, connection, parameters = {}, extra = {}) {
  const result = await communicate(code('rpc', id, 'communication'), { connection, parameters, ...extra });
  return result.items ?? result.output;
}

/** Make's attach: the webhook's own address and id, and the webhook's parameters. Returns what attach keeps. */
export async function attach(id, connection, parameters, webhook = { id: 1, url: 'https://hook.eu1.make.com/abc123' }) {
  const result = await communicate(code('webhook', id, 'attach'), { connection, parameters, webhook });
  return result.data;
}

export async function detach(id, connection, parameters, kept) {
  return communicate(code('webhook', id, 'detach'), { connection, parameters, webhook: kept });
}

/** What the instant trigger outputs for one delivery: a list of bundles, empty when the receiver drops it. */
export function receive(id, body, parameters = {}, headers = {}) {
  const receiver = code('webhook', id, 'communication');
  const context = { body, headers, parameters, data: parameters, query: {}, method: 'POST' };
  if (receiver.condition !== undefined && !evaluate(receiver.condition, context)) return [];
  return [receiver.output === undefined ? body : evaluate(receiver.output, context)];
}

/** The parameter values Make would hold for a form, with each parameter's default. */
export function defaults(params) {
  return Object.fromEntries(params.filter(p => p.default !== undefined).map(p => [p.name, p.default]));
}
