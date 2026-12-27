'use strict';

// Every call the app makes goes through this file: the public API through call(), so the tests can check each one
// against the contract (test/contract.test.js), and Cleo Board's token endpoint through requestTokens().

const BASE_PATH = '/api/public/v1';

/** The public API calls the app makes: name, method and path under /api/public/v1. */
const CALLS = {
  getMe: ['GET', '/me'],
  listTeams: ['GET', '/teams'],
  listProjects: ['GET', '/projects'],
  listPeople: ['GET', '/people'],
  listCustomFields: ['GET', '/teams/{team}/custom-fields'],
  listTickets: ['GET', '/tickets'],
  createTicket: ['POST', '/tickets'],
  getTicket: ['GET', '/tickets/{ticket}'],
  updateTicket: ['PATCH', '/tickets/{ticket}'],
  moveTicket: ['POST', '/tickets/{ticket}/move'],
  addComment: ['POST', '/tickets/{ticket}/comments'],
  addSubTicket: ['POST', '/tickets/{ticket}/sub-tickets'],
  createRepositoryDeployment: ['POST', '/repository-deployments'],
  createWebhook: ['POST', '/webhooks'],
  deleteWebhook: ['DELETE', '/webhooks/{webhookId}'],
  listSamples: ['GET', '/webhooks/samples'],
};

/** Sign in with Cleo Board: where the browser signs in, where tokens are made, and what they are for. */
const OAUTH = {
  authorizePath: '/oauth/authorize',
  tokenPath: '/oauth/token',
  // The resource an access token is made for: the public API, and nothing else.
  resourcePath: '/api/public',
  scopes: ['pmt.read', 'pmt.write', 'pmt.webhooks'],
};

const CONNECTION_REFUSED = 'Cleo Board did not accept the connection. It may have been revoked or expired.';
const CONNECTION_ENDED = 'Cleo Board ended this connection. Connect again.';

const ADDRESS_EXAMPLE = 'https://api.staging.cleoboard.com';

/**
 * The public API address the person gave, less a trailing slash and a trailing /api/public/v1, so the address Cleo
 * Board's Information Center shows can be pasted as it is. Refuses one that does not start https://.
 */
function publicApiAddress(z, authData) {
  const address = String((authData && authData.address) || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api\/public\/v1$/i, '')
    .replace(/\/+$/, '');
  if (!/^https:\/\/[^/\s]+/i.test(address)) {
    throw new z.errors.Error(
      `The public API address must start with https://, such as ${ADDRESS_EXAMPLE}.`,
      'InvalidAddress',
      400,
    );
  }
  return address;
}

/**
 * beforeRequest: sends a relative path to {address}/api/public/v1 with the connection's access token. A call to an
 * address of its own, such as the token endpoint while connecting, before Zapier holds the address, goes as it is.
 */
function addPublicApiAddressAndToken(request, z, bundle) {
  const authData = bundle.authData || {};
  const relative = request.url.startsWith('/');
  if (!relative && !authData.address) {
    return request;
  }
  const base = `${publicApiAddress(z, authData)}${BASE_PATH}`;
  if (relative) {
    request.url = `${base}${request.url}`;
  }
  request.headers = request.headers || {};
  // The access token goes only to the public API address the person gave, never anywhere else.
  if (request.url.startsWith(`${base}/`)) {
    request.headers.Authorization = `Bearer ${String(authData.access_token || '').trim()}`;
    request.headers.Accept = 'application/json';
  }
  return request;
}

/**
 * True when something other than Cleo Board answered: a body below 500 that is not JSON, such as the index page of
 * the host people open Cleo Board at, which does not pass calls on to the public API.
 */
function notJson(response) {
  return (
    response.status < 500 &&
    response.status !== 429 &&
    response.data === undefined &&
    /\S/.test(response.content || '')
  );
}

function notPublicApi(z, address, status) {
  return new z.errors.Error(
    `The public API did not answer at ${address}. Use the public API address that Cleo Board's Information ` +
      `Center shows under Public API, such as ${ADDRESS_EXAMPLE}, not the address you open Cleo Board at.`,
    'NotPublicApi',
    status,
  );
}

/** The connection cannot be refreshed: Zapier stops, and emails the person to connect again. */
function expired(z, message) {
  const error = new z.errors.ExpiredAuthError(message);
  // Otherwise Zapier adds the step's bundle to the message, which the person reads.
  error.doNotContextify = true;
  return error;
}

function messageOf(response) {
  const data = response.data;
  return data && typeof data.message === 'string' && data.message.trim() !== '' ? data.message.trim() : null;
}

/** Seconds from a Retry-After header, or null to use Zapier's own delay. */
function retryAfterSeconds(response) {
  const value = response.headers && response.headers.get ? response.headers.get('retry-after') : null;
  if (!value) {
    return null;
  }
  if (/^\d+$/.test(value.trim())) {
    return parseInt(value.trim(), 10);
  }
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.max(0, Math.ceil((at - Date.now()) / 1000));
}

function throttled(z, response, message) {
  return new z.errors.ThrottledError(
    message || 'Cleo Board is getting too many calls from this connection. Zapier tries again shortly.',
    retryAfterSeconds(response),
  );
}

function unavailable(z, response, message, code) {
  return new z.errors.Error(
    message || `Cleo Board could not answer just now (status ${response.status}). Try again in a moment.`,
    code,
    response.status,
  );
}

/** The error to show for a refused call, carrying Cleo Board's message. */
function refusal(z, response) {
  const status = response.status;
  const message = messageOf(response);
  const code = (response.data && response.data.errorCode) || undefined;
  if (status === 401) {
    // Zapier's core throws this itself on a 401, before the app sees it (autoRefresh). Zapier then refreshes the
    // access token and tries again.
    return new z.errors.RefreshAuthError(CONNECTION_REFUSED);
  }
  if (status === 429) {
    return throttled(z, response, message);
  }
  if (status >= 500) {
    return unavailable(z, response, message, code);
  }
  return new z.errors.Error(message || `Cleo Board refused the call (status ${status}).`, code, status);
}

/**
 * afterResponse: refuses an answer that did not come from the public API, and turns every refusal into an error with
 * Cleo Board's message. A call that handles some statuses itself sets skipThrowForStatus, and call() raises the rest.
 */
function raiseRefusals(response, z, bundle) {
  const authData = (bundle && bundle.authData) || {};
  if (authData.address) {
    const address = publicApiAddress(z, authData);
    const url = (response.request && response.request.url) || '';
    if (url.startsWith(`${address}${BASE_PATH}/`) && notJson(response)) {
      throw notPublicApi(z, address, response.status);
    }
  }
  if (response.status < 400 || response.skipThrowForStatus) {
    return response;
  }
  throw refusal(z, response);
}

/**
 * Asks Cleo Board's token endpoint for tokens, with the form given: a code when connecting, a refresh token when
 * refreshing. Answers the tokens, or throws the error Zapier should act on. When refreshing, a refusal ends the
 * connection (ExpiredAuthError), because the same refresh token is refused every time after.
 */
async function requestTokens(z, address, form, { refreshing = false } = {}) {
  let response;
  try {
    response = await z.request({
      method: 'POST',
      url: `${address}${OAUTH.tokenPath}`,
      form,
      headers: { Accept: 'application/json' },
      skipThrowForStatus: true,
    });
  } catch (error) {
    // Zapier's core turns every 401 into RefreshAuthError (autoRefresh). From the token endpoint it means the
    // client or the refresh token was not accepted, which no refresh can mend.
    if (error && error.name === 'RefreshAuthError') {
      throw refreshing ? expired(z, CONNECTION_REFUSED) : new z.errors.Error(CONNECTION_REFUSED, 'invalid_client', 401);
    }
    throw error;
  }
  const status = response.status;
  const data = response.data && typeof response.data === 'object' ? response.data : undefined;
  if (data === undefined && status < 500 && status !== 429) {
    throw notPublicApi(z, address, status);
  }
  if (status === 429) {
    throw throttled(z, response);
  }
  if (status >= 500) {
    throw unavailable(z, response);
  }
  if (status >= 400) {
    const said =
      typeof data.error_description === 'string' && data.error_description.trim() !== ''
        ? data.error_description.trim()
        : null;
    if (refreshing) {
      const message = data.error === 'invalid_grant' ? CONNECTION_ENDED : said || CONNECTION_REFUSED;
      throw expired(z, message);
    }
    throw new z.errors.Error(said || 'Cleo Board did not accept the sign-in. Connect again.', data.error, status);
  }
  if (typeof data.access_token !== 'string' || data.access_token === '') {
    throw new z.errors.Error(
      'Cleo Board answered the sign-in without an access token. Connect again.',
      'NoAccessToken',
      status,
    );
  }
  return data;
}

const MISSING = {
  ticket: 'Give a ticket key, such as eng-142, or a ticket id.',
  team: 'Pick a team.',
  webhookId: 'Zapier has no webhook id for this trigger.',
};

function pathFor(z, name, pathParams) {
  const entry = CALLS[name];
  if (!entry) {
    throw new Error(`Unknown call ${name}`);
  }
  const [method, template] = entry;
  const path = template.replace(/\{(\w+)\}/g, (_, key) => {
    const value = pathParams && pathParams[key];
    if (value === undefined || value === null || String(value).trim() === '') {
      throw new z.errors.Error(MISSING[key] || `Give a value for ${key}.`, 'MissingValue', 400);
    }
    return encodeURIComponent(String(value).trim());
  });
  return { method, path };
}

/**
 * Makes one public API call. allow lists the refusal statuses the caller handles itself, such as 404, which come
 * back as responses. Any other refusal is thrown with Cleo Board's message.
 */
async function call(z, name, { path: pathParams, params, body, allow = [] } = {}) {
  const { method, path } = pathFor(z, name, pathParams);
  const request = { method, url: path };
  if (params) {
    request.params = params;
  }
  if (body !== undefined) {
    request.body = body;
  }
  if (allow.length > 0) {
    request.skipThrowForStatus = true;
  }
  const response = await z.request(request);
  if (response.status >= 400 && !allow.includes(response.status)) {
    throw refusal(z, response);
  }
  return response;
}

/** Every item of a paged list, following nextCursor to the last page. */
async function listAll(z, name, { path, params, maxPages = 50 } = {}) {
  const items = [];
  let cursor;
  for (let page = 0; page < maxPages; page++) {
    const response = await call(z, name, { path, params: { ...params, limit: 100, ...(cursor ? { cursor } : {}) } });
    const data = response.data || {};
    items.push(...(data.items || []));
    cursor = data.nextCursor;
    if (!cursor) {
      break;
    }
  }
  return items;
}

module.exports = {
  BASE_PATH,
  CALLS,
  CONNECTION_ENDED,
  CONNECTION_REFUSED,
  OAUTH,
  addPublicApiAddressAndToken,
  expired,
  call,
  publicApiAddress,
  listAll,
  raiseRefusals,
  refusal,
  requestTokens,
  retryAfterSeconds,
};
