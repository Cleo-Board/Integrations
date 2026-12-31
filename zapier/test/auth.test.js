'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { before, describe, it } = require('node:test');
const { default: nock } = require('nock');

const { ACCESS_TOKEN, ADDRESS, App, REFRESH_TOKEN, appTester, authData, cleoBoard, contract, rejects } = require('./support');

const me = {
  companyId: '0199a000-0000-7000-8000-000000000001',
  companyName: 'Acme',
  personId: '0199a000-0000-7000-8000-000000000002',
  agentId: null,
  appInstallId: null,
  name: 'Ada Admin',
  via: 'Zapier',
  scopes: ['pmt.read', 'pmt.write', 'pmt.webhooks'],
};

const { oauth2Config } = App.authentication;

// The redirect address Zapier gives a CLI app, which Cleo Board takes for cleoboard-zapier.
const REDIRECT_URI = 'https://zapier.com/dashboard/auth/oauth/return/App231234CLIAPI/';

// The OAuth addresses, as contract/openapi-v1.json publishes them under components.securitySchemes.oauth.
let oauth;
before(async () => {
  const { openApi } = await contract();
  const scheme = openApi.components.securitySchemes.oauth;
  const flow = scheme.flows.authorizationCode;
  oauth = {
    authorizePath: new URL(flow.authorizationUrl).pathname,
    tokenPath: new URL(flow.tokenUrl).pathname,
    resourcePath: new URL(/resource=(\S+?)(?=\s)/.exec(scheme.description)[1]).pathname,
    scopes: Object.keys(flow.scopes),
  };
});

/** Cleo Board's token endpoint, which takes a form with no bearer, and the form it was sent. */
function tokenEndpoint() {
  const sent = {};
  const scope = nock(ADDRESS, { badheaders: ['authorization'] })
    .matchHeader('content-type', /^application\/x-www-form-urlencoded/)
    .post(oauth.tokenPath, body => {
      Object.assign(sent, body);
      return true;
    });
  return { scope, sent };
}

const tokens = { access_token: 'access-token-2', expires_in: 3600, refresh_token: 'refresh-token-2', scope: 'pmt.read pmt.write pmt.webhooks' };

describe('connection', () => {
  it('signs in with Cleo Board: OAuth 2 with PKCE, refreshing the access token on a 401', () => {
    assert.equal(App.authentication.type, 'oauth2');
    assert.equal(oauth2Config.enablePkce, true);
    assert.equal(oauth2Config.autoRefresh, true);
    assert.equal(typeof oauth2Config.authorizeUrl, 'function');
    assert.equal(typeof oauth2Config.getAccessToken, 'function');
    assert.equal(typeof oauth2Config.refreshAccessToken, 'function');
  });

  it('asks only for the public API address, before Zapier opens Cleo Board', () => {
    assert.equal(App.authentication.fields.length, 1);
    const [address] = App.authentication.fields;
    assert.equal(address.key, 'address');
    assert.equal(address.label, 'Public API address');
    assert.equal(address.required, true);
    assert.equal(
      address.helpText,
      "Shown in Cleo Board's Information Center under Public API, such as https://api.staging.cleoboard.com/api/public/v1.",
    );
  });

  it('is a public client: no client secret anywhere in the app', () => {
    for (const file of ['lib/authentication.js', 'lib/api.js', 'index.js']) {
      const text = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
      assert.doesNotMatch(text, /client_secret|CLIENT_SECRET/i, file);
    }
  });

  it('tests the connection with GET /me under the public API address', async () => {
    cleoBoard().get('/me').reply(200, me);
    const result = await appTester(App.authentication.test, { authData });
    assert.deepEqual(result, me);
  });

  it('labels the connection {name} at {companyName}', async () => {
    const label = await appTester(App.authentication.connectionLabel, { authData, inputData: me });
    assert.equal(label, 'Ada Admin at Acme');
  });

  it("shows Cleo Board's message on 403, such as the public API being switched off", async () => {
    const message = 'Your company switched the public API off. A company owner can switch it on again.';
    cleoBoard().get('/me').reply(403, { message, errorCode: 'PublicApiOff' });
    const error = await rejects(appTester(App.authentication.test, { authData }));
    assert.equal(error.message, message);
    assert.equal(error.code, 'PublicApiOff');
    assert.equal(error.status, 403);
  });

  it('sends the access token only to the public API address', async () => {
    nock('https://elsewhere.test', { badheaders: ['authorization'] }).get('/hello').reply(200, { ok: true });
    const result = await appTester(async z => (await z.request({ url: 'https://elsewhere.test/hello' })).data, {
      authData,
    });
    assert.deepEqual(result, { ok: true });
  });
});

describe('sign in with Cleo Board', () => {
  const inputData = { address: `${ADDRESS}/api/public/v1/`, redirect_uri: REDIRECT_URI, state: 'state-4f1c' };

  it("uses the OAuth addresses and scopes the contract publishes", () => {
    const { OAUTH } = require('../lib/api');
    assert.equal(OAUTH.authorizePath, oauth.authorizePath);
    assert.equal(OAUTH.tokenPath, oauth.tokenPath);
    assert.equal(OAUTH.resourcePath, oauth.resourcePath);
    for (const scope of OAUTH.scopes) {
      assert.ok(oauth.scopes.includes(scope), `${scope} is a scope of the oauth security scheme`);
    }
  });

  it('sends the browser to {address}/oauth/authorize with every parameter Cleo Board needs', async () => {
    const url = await appTester(oauth2Config.authorizeUrl, { inputData });
    const parsed = new URL(url);
    assert.equal(`${parsed.origin}${parsed.pathname}`, `${ADDRESS}${oauth.authorizePath}`);
    assert.deepEqual(Object.fromEntries(parsed.searchParams), {
      response_type: 'code',
      client_id: 'cleoboard-zapier',
      redirect_uri: REDIRECT_URI,
      state: 'state-4f1c',
      scope: 'pmt.read pmt.write pmt.webhooks',
      resource: `${ADDRESS}${oauth.resourcePath}`,
    });
    // Each once, and the scopes spaced as %20, so no server reads a + as part of a scope.
    assert.equal([...parsed.searchParams.keys()].length, 6);
    assert.ok(url.includes('&scope=pmt.read%20pmt.write%20pmt.webhooks&'), url);
    // Zapier adds code_challenge and code_challenge_method itself (enablePkce).
    assert.ok(!parsed.searchParams.has('code_challenge'));
  });

  it('takes the client id from CLIENT_ID when it is set, and cleoboard-zapier otherwise', async () => {
    const { DEFAULT_CLIENT_ID } = require('../lib/authentication');
    assert.equal(DEFAULT_CLIENT_ID, 'cleoboard-zapier');
    process.env.CLIENT_ID = 'cleoboard-zapier-test';
    try {
      const url = new URL(await appTester(oauth2Config.authorizeUrl, { inputData }));
      assert.equal(url.searchParams.get('client_id'), 'cleoboard-zapier-test');
    } finally {
      delete process.env.CLIENT_ID;
    }
  });

  it('refuses an address that does not start https:// before opening Cleo Board', async () => {
    const error = await rejects(
      appTester(oauth2Config.authorizeUrl, { inputData: { ...inputData, address: 'http://api.cleoboard.test' } }),
    );
    assert.equal(error.message, 'The public API address must start with https://, such as https://api.staging.cleoboard.com.');
  });

  it('swaps the code for tokens with a form: code, verifier, redirect address, client id and resource', async () => {
    const { scope, sent } = tokenEndpoint();
    scope.reply(200, tokens);
    const result = await appTester(oauth2Config.getAccessToken, {
      inputData: { ...inputData, code: 'code-81', code_verifier: 'v'.repeat(64) },
    });
    assert.deepEqual({ ...sent }, {
      grant_type: 'authorization_code',
      code: 'code-81',
      code_verifier: 'v'.repeat(64),
      redirect_uri: REDIRECT_URI,
      client_id: 'cleoboard-zapier',
      resource: `${ADDRESS}${oauth.resourcePath}`,
    });
    assert.deepEqual(result, { access_token: 'access-token-2', refresh_token: 'refresh-token-2' });
  });

  it("shows Cleo Board's reason when it refuses the code, such as one used twice", async () => {
    const { scope } = tokenEndpoint();
    scope.reply(400, { error: 'invalid_grant', error_description: 'The code has expired or was already used.' });
    const error = await rejects(
      appTester(oauth2Config.getAccessToken, { inputData: { ...inputData, code: 'code-81', code_verifier: 'v'.repeat(64) } }),
    );
    assert.equal(error.message, 'The code has expired or was already used.');
    assert.equal(error.code, 'invalid_grant');
  });

  it("says the connection was not accepted when the token endpoint answers 401", async () => {
    const { scope } = tokenEndpoint();
    scope.reply(401, { error: 'invalid_client' });
    const error = await rejects(
      appTester(oauth2Config.getAccessToken, { inputData: { ...inputData, code: 'code-81', code_verifier: 'v'.repeat(64) } }),
    );
    assert.equal(error.message, 'Cleo Board did not accept the connection. It may have been revoked or expired.');
  });

  it("says so when the app's own page answers instead of the token endpoint", async () => {
    nock('https://app.cleoboard.test').post(oauth.tokenPath).reply(405, '<!DOCTYPE html><html></html>', {
      'Content-Type': 'text/html',
    });
    const error = await rejects(
      appTester(oauth2Config.getAccessToken, {
        inputData: { ...inputData, address: 'https://app.cleoboard.test', code: 'code-81', code_verifier: 'v'.repeat(64) },
      }),
    );
    assert.match(error.message, /^The public API did not answer at https:\/\/app\.cleoboard\.test\. /);
  });

  it('refreshes with a form: the refresh token, client id and resource, and keeps the new refresh token', async () => {
    const { scope, sent } = tokenEndpoint();
    scope.reply(200, tokens);
    const result = await appTester(oauth2Config.refreshAccessToken, { authData });
    assert.deepEqual({ ...sent }, {
      grant_type: 'refresh_token',
      refresh_token: REFRESH_TOKEN,
      client_id: 'cleoboard-zapier',
      resource: `${ADDRESS}${oauth.resourcePath}`,
    });
    assert.deepEqual(result, { access_token: 'access-token-2', refresh_token: 'refresh-token-2' });
    assert.notEqual(result.refresh_token, REFRESH_TOKEN);
  });

  it('ends the connection on invalid_grant, so Zapier asks the person to connect again', async () => {
    const { scope } = tokenEndpoint();
    scope.reply(400, { error: 'invalid_grant', error_description: 'The refresh token has expired.' });
    const error = await rejects(appTester(oauth2Config.refreshAccessToken, { authData }));
    assert.equal(error.name, 'ExpiredAuthError');
    assert.equal(error.message, 'Cleo Board ended this connection. Connect again.');
  });

  it('ends the connection when the token endpoint answers 401 to a refresh', async () => {
    const { scope } = tokenEndpoint();
    scope.reply(401, { error: 'invalid_client' });
    const error = await rejects(appTester(oauth2Config.refreshAccessToken, { authData }));
    assert.equal(error.name, 'ExpiredAuthError');
    assert.equal(error.message, 'Cleo Board did not accept the connection. It may have been revoked or expired.');
  });

  it('ends the connection when Zapier holds no refresh token, without calling', async () => {
    const error = await rejects(
      appTester(oauth2Config.refreshAccessToken, { authData: { address: authData.address, access_token: ACCESS_TOKEN } }),
    );
    assert.equal(error.name, 'ExpiredAuthError');
    assert.equal(error.message, 'Cleo Board ended this connection. Connect again.');
  });

  it('keeps the connection when Cleo Board cannot refresh just now, for Zapier to try again', async () => {
    const { scope } = tokenEndpoint();
    scope.reply(503, { error: 'temporarily_unavailable' });
    const error = await rejects(appTester(oauth2Config.refreshAccessToken, { authData }));
    assert.equal(error.name, 'AppError');
    assert.equal(error.message, 'Cleo Board could not answer just now (status 503). Try again in a moment.');
  });

  it('waits the seconds in Retry-After when the token endpoint answers 429', async () => {
    const { scope } = tokenEndpoint();
    scope.reply(429, { error: 'slow_down' }, { 'Retry-After': '9' });
    const error = await rejects(appTester(oauth2Config.refreshAccessToken, { authData }));
    assert.equal(error.name, 'ThrottledError');
    assert.equal(error.delay, 9);
  });

  it('asks Zapier to refresh on a 401, and the call goes through with the new access token', async () => {
    cleoBoard().get('/me').reply(401, { message: 'The access token has expired.' });
    const first = await rejects(appTester(App.authentication.test, { authData }));
    assert.equal(first.name, 'RefreshAuthError');

    // What Zapier does on RefreshAuthError: refresh, keep what the refresh answered, and run the step again.
    const { scope } = tokenEndpoint();
    scope.reply(200, tokens);
    const refreshed = { ...authData, ...(await appTester(oauth2Config.refreshAccessToken, { authData })) };
    assert.equal(refreshed.address, authData.address);
    cleoBoard({ accessToken: 'access-token-2' }).get('/me').reply(200, me);
    assert.deepEqual(await appTester(App.authentication.test, { authData: refreshed }), me);
  });
});

describe('public API address', () => {
  const pasted = [
    ADDRESS,
    `${ADDRESS}/`,
    `${ADDRESS}/api/public/v1`,
    `${ADDRESS}/api/public/v1/`,
    `  ${ADDRESS}/api/public/v1//  `,
  ];
  for (const address of pasted) {
    it(`calls ${ADDRESS}/api/public/v1 when given "${address}"`, async () => {
      cleoBoard().get('/me').reply(200, me);
      const result = await appTester(App.authentication.test, { authData: { ...authData, address } });
      assert.deepEqual(result, me);
    });
  }

  it('drops only the trailing /api/public/v1, keeping any path before it', async () => {
    nock('https://cleoboard.test/board/api/public/v1', { reqheaders: { authorization: `Bearer ${ACCESS_TOKEN}` } })
      .get('/me')
      .reply(200, me);
    const address = 'https://cleoboard.test/board/api/public/v1/';
    assert.deepEqual(await appTester(App.authentication.test, { authData: { ...authData, address } }), me);
  });

  for (const address of ['http://api.cleoboard.test', 'api.cleoboard.test', '', 'https://']) {
    it(`refuses "${address}" before calling`, async () => {
      const error = await rejects(appTester(App.authentication.test, { authData: { ...authData, address } }));
      assert.equal(
        error.message,
        'The public API address must start with https://, such as https://api.staging.cleoboard.com.',
      );
    });
  }

  // The host people open Cleo Board at serves the app's index page for any path, and does not pass calls on.
  const APP = 'https://app.cleoboard.test';
  const NOT_PUBLIC_API =
    "The public API did not answer at https://app.cleoboard.test. Use the public API address that Cleo Board's " +
    'Information Center shows under Public API, such as https://api.staging.cleoboard.com, not the address you open ' +
    'Cleo Board at.';
  const indexPage = '<!DOCTYPE html><html><head><title>Cleo Board</title></head><body><app-root></app-root></body></html>';
  const appHost = () => nock(`${APP}/api/public/v1`, { reqheaders: { authorization: `Bearer ${ACCESS_TOKEN}` } });

  it("fails the connection test when the app's index page answers, rather than connecting", async () => {
    appHost().get('/me').reply(200, indexPage, { 'Content-Type': 'text/html' });
    const error = await rejects(appTester(App.authentication.test, { authData: { ...authData, address: APP } }));
    assert.equal(error.message, NOT_PUBLIC_API);
    assert.equal(error.code, 'NotPublicApi');
  });

  it('says so on a refusal that is not JSON, rather than showing a status', async () => {
    appHost().post('/tickets').reply(405, indexPage, { 'Content-Type': 'text/html' });
    const error = await rejects(
      appTester(App.creates.create_ticket.operation.perform, {
        authData: { ...authData, address: APP },
        inputData: { team: 'eng', title: 'Ship the checkout', ticketType: 'Support' },
      }),
    );
    assert.equal(error.message, NOT_PUBLIC_API);
  });

  it('says so on a 404 page, where Find Ticket would otherwise find nothing', async () => {
    appHost().get('/tickets/chk-42').reply(404, indexPage, { 'Content-Type': 'text/html' });
    const error = await rejects(
      appTester(App.searches.find_ticket.operation.perform, {
        authData: { ...authData, address: APP },
        inputData: { ticket: 'chk-42' },
      }),
    );
    assert.equal(error.message, NOT_PUBLIC_API);
  });

  it('leaves an empty answer, such as 204 on deleting a webhook, as it is', async () => {
    cleoBoard().delete('/webhooks/wh_1').reply(204);
    const result = await appTester(App.triggers.new_ticket.operation.performUnsubscribe, {
      authData,
      subscribeData: { id: 'wh_1', signingSecret: 'whsec_x' },
    });
    assert.deepEqual(result, { id: 'wh_1' });
  });

  it('leaves a 5xx page to the ordinary retry, rather than blaming the address', async () => {
    cleoBoard().get('/me').reply(502, '<html><body>Bad gateway</body></html>', { 'Content-Type': 'text/html' });
    const error = await rejects(appTester(App.authentication.test, { authData }));
    assert.equal(error.message, 'Cleo Board could not answer just now (status 502). Try again in a moment.');
  });
});
