// Sign in with Cleo Board: the authorize address, the token and refresh requests and what Make keeps, run against the
// stand-in Cleo Board's OAuth addresses, whose paths come from the contract's oauth scheme.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import { CONNECTION } from '../scripts/generate.mjs';
import { OAUTH, startMock } from './harness/mock-cleo-board.mjs';
import { code, MAKE_REDIRECT, MakeError, refreshIfDue, runModule, signIn } from './harness/runtime.mjs';

const ENDED = 'Cleo Board ended this connection. Connect again.';
const NOT_ACCEPTED = 'Cleo Board did not accept the connection. It may have been revoked or expired.';
const SCOPES = 'pmt.read pmt.write pmt.webhooks';
const spec = code('connection', CONNECTION, 'communication');

let mock;
let parameters;
before(async () => {
  mock = await startMock();
  // Pasted as the Information Center shows it.
  parameters = { address: `${mock.address}/api/public/v1/` };
});
after(() => mock.close());
beforeEach(() => mock.reset());
afterEach(() => {
  assert.deepEqual(mock.state.errors, []);
  assert.deepEqual(mock.calls().filter(c => c.problems).map(c => `${c.operation}: ${c.problems}`), []);
});

async function refusal(promise) {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof MakeError, error.stack);
    return error;
  }
  assert.fail('Make would have shown no error');
}

const near = (date, expected, slackMs = 60_000) =>
  assert.ok(Math.abs(Date.parse(date) - expected) < slackMs, `${date} is not near ${new Date(expected).toISOString()}`);

describe('connecting', () => {
  test('the authorize address carries every parameter Cleo Board needs, with S256 PKCE', async () => {
    const result = await signIn(parameters);
    const url = result.authorizeUrl;
    assert.equal(url.origin + url.pathname, `${mock.address}${OAUTH.authorizePath}`);
    const query = Object.fromEntries(url.searchParams);
    const { state, code_challenge: challenge, ...rest } = query;
    assert.deepEqual(rest, {
      response_type: 'code',
      client_id: 'cleoboard-make',
      redirect_uri: MAKE_REDIRECT,
      scope: SCOPES,
      resource: `${mock.address}/api/public`,
      code_challenge_method: 'S256',
    });
    assert.ok(state, 'Make adds state itself');
    assert.ok(!('state' in spec.authorize.qs), 'the app leaves state to Make');
    assert.ok(OAUTH.redirectUris.includes(query.redirect_uri));
    // The verifier is 43 to 128 unreserved characters, and the challenge is its SHA-256 in base64url.
    assert.match(result.verifier, /^[A-Za-z0-9\-._~]{43,128}$/);
    assert.equal(challenge, createHash('sha256').update(result.verifier).digest('base64url'));
    assert.ok(!url.searchParams.has('client_secret'));
  });

  test('a new verifier each time', async () => {
    const one = await signIn(parameters);
    const two = await signIn(parameters);
    assert.notEqual(one.verifier, two.verifier);
  });

  test('the token request sends the code, verifier, redirect address, client and resource, form encoded', async () => {
    const result = await signIn(parameters);
    const [call] = mock.callsTo(`POST ${OAUTH.tokenPath}`);
    assert.match(call.headers['content-type'], /^application\/x-www-form-urlencoded/);
    const { code: sentCode, ...form } = call.form;
    assert.deepEqual(form, {
      grant_type: 'authorization_code',
      code_verifier: result.verifier,
      redirect_uri: MAKE_REDIRECT,
      client_id: 'cleoboard-make',
      resource: `${mock.address}/api/public`,
    });
    assert.match(sentCode, /^code_/);
    assert.equal(call.status, 200);
  });

  test('Make keeps the address, both tokens and when they run out, and labels the connection', async () => {
    const before = Date.now();
    const result = await signIn(parameters);
    assert.deepEqual(result.metadata, { type: 'text', value: 'Ada Admin at Acme' });
    assert.deepEqual(Object.keys(result.data).sort(), ['accessToken', 'address', 'expires', 'refreshToken', 'scope']);
    assert.equal(result.data.address, mock.address);
    assert.equal(result.data.scope, SCOPES);
    near(result.data.expires, before + OAUTH.accessTokenSeconds * 1000);
    near(result.expires.toISOString(), before + 30 * 86_400_000);
    const [me] = mock.callsTo('GET /me');
    assert.equal(me.headers.authorization, `Bearer ${result.data.accessToken}`);
    assert.equal(me.path, '/api/public/v1/me');
  });

  test('a 401 from the connection test reads as the design says', async () => {
    mock.answer('GET /me', { status: 401, body: { message: 'The token is missing, mistyped, expired or revoked.' } });
    const error = await refusal(signIn(parameters));
    assert.equal(error.message, NOT_ACCEPTED);
    assert.equal(error.type, 'InvalidAccessTokenError');
  });

  test("a 403 from the connection test shows Cleo Board's message", async () => {
    mock.answer('GET /me', { status: 403, body: { message: 'Your company switched the public API off.' } });
    const error = await refusal(signIn(parameters));
    assert.equal(error.message, 'Your company switched the public API off.');
  });

  test('an address that is not the public API is refused', async () => {
    mock.answer('GET /me', { status: 200, html: '<!doctype html><title>Cleo Board</title>' });
    const error = await refusal(signIn(parameters));
    assert.match(error.message, /^This address did not answer as Cleo Board's public API\./);
  });

  test('invalid_grant on the code reads as the design says', async () => {
    mock.answer(`POST ${OAUTH.tokenPath}`, { status: 400, body: { error: 'invalid_grant', error_description: 'The code is used.' } });
    const error = await refusal(signIn(parameters));
    assert.equal(error.message, ENDED);
    assert.equal(error.type, 'InvalidAccessTokenError');
  });

  test("another refusal shows Cleo Board's own description, and a 503 is a connection error", async () => {
    mock.answer(`POST ${OAUTH.tokenPath}`, { status: 400, body: { error: 'invalid_target', error_description: 'resource differs.' } });
    assert.equal((await refusal(signIn(parameters))).message, 'resource differs.');
    mock.reset();
    mock.answer(`POST ${OAUTH.tokenPath}`, { status: 503, body: { message: 'Try again in a minute.' } });
    const down = await refusal(signIn(parameters));
    assert.equal(down.message, 'Try again in a minute.');
    assert.equal(down.type, 'ConnectionError');
  });
});

describe('refreshing', () => {
  test('nothing is refreshed while the access token has more than five minutes left', async () => {
    const { data } = await signIn(parameters);
    mock.reset();
    const result = await refreshIfDue(parameters, data);
    assert.equal(result.refreshed, false);
    assert.deepEqual(mock.calls(), []);
  });

  test('in its last five minutes the access token is refreshed, and the newest refresh token is kept', async () => {
    const { data } = await signIn(parameters);
    mock.reset();
    const soon = new Date(Date.parse(data.expires) - 4 * 60_000);
    const first = await refreshIfDue(parameters, data, soon);
    assert.equal(first.refreshed, true);
    const [call] = mock.callsTo(`POST ${OAUTH.tokenPath}`);
    assert.match(call.headers['content-type'], /^application\/x-www-form-urlencoded/);
    assert.deepEqual(call.form, { grant_type: 'refresh_token', refresh_token: data.refreshToken, client_id: 'cleoboard-make' });
    assert.notEqual(first.data.refreshToken, data.refreshToken);
    assert.notEqual(first.data.accessToken, data.accessToken);
    assert.equal(first.data.address, mock.address);
    near(first.expires.toISOString(), soon.getTime() + 30 * 86_400_000);

    // The old refresh token stopped working: refreshing with the kept, newest one works.
    const second = await refreshIfDue(parameters, first.data, new Date(Date.parse(first.data.expires)));
    assert.equal(second.refreshed, true);
    assert.equal(mock.callsTo(`POST ${OAUTH.tokenPath}`)[1].form.refresh_token, first.data.refreshToken);

    // The module after it calls with the newest access token.
    await runModule('findTicket', { ...parameters, ...second.data }, { ticket: 'chk-42' });
    assert.equal(mock.callsTo('GET /tickets/{ticket}')[0].headers.authorization, `Bearer ${second.data.accessToken}`);
  });

  test('a refresh token that stopped working reads as the design says', async () => {
    const { data } = await signIn(parameters);
    const due = new Date(Date.parse(data.expires));
    await refreshIfDue(parameters, data, due);
    const error = await refusal(refreshIfDue(parameters, data, due));
    assert.equal(error.message, ENDED);
    assert.equal(error.type, 'InvalidAccessTokenError');
  });

  test('revoking the app in Cleo Board ends the connection', async () => {
    const { data, connection } = await signIn(parameters);
    mock.revokeAll();
    const call = await refusal(runModule('findTicket', connection, { ticket: 'chk-42' }));
    assert.equal(call.message, NOT_ACCEPTED);
    const refresh = await refusal(refreshIfDue(parameters, data, new Date(Date.parse(data.expires))));
    assert.equal(refresh.message, ENDED);
  });
});

test('the code, the verifier and every token are kept out of Make logs', () => {
  assert.deepEqual(spec.token.log.sanitize.sort(), [
    'request.body.code',
    'request.body.code_verifier',
    'response.body.access_token',
    'response.body.refresh_token',
  ]);
  assert.deepEqual(spec.refresh.log.sanitize.sort(), [
    'request.body.refresh_token',
    'response.body.access_token',
    'response.body.refresh_token',
  ]);
  assert.deepEqual(spec.info.log.sanitize, ['request.headers.authorization']);
  // No client secret is ever sent: cleoboard-make is a public client.
  assert.ok(!JSON.stringify(spec).includes('client_secret'));
});
