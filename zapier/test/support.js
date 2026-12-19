'use strict';

// Shared by every test file: a mocked Cleo Board, the app tester, and a check, run after each file, that every call the
// file's tests answered is one the public API publishes.

// zapier-platform-core logs memory use on every run unless it knows it is under test.
process.env.NODE_ENV = process.env.NODE_ENV || 'test';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { after, afterEach } = require('node:test');
const { default: nock } = require('nock');
const zapier = require('zapier-platform-core');

const App = require('../index');

// The public API address, on a host of its own as on staging. authData gives it as the Information Center shows it.
const ADDRESS = 'https://api.cleoboard.test';
const API = `${ADDRESS}/api/public/v1`;
// What Zapier keeps for a connection made with Sign in with Cleo Board: the address the person typed, and the tokens.
const ACCESS_TOKEN = 'access-token-test-0123456789';
const REFRESH_TOKEN = 'refresh-token-test-0123456789';
const authData = { address: API, access_token: ACCESS_TOKEN, refresh_token: REFRESH_TOKEN };
const appTester = zapier.createAppTester(App);

const repoRoot = path.join(__dirname, '..', '..');

/** scripts/contract.mjs, the repo's view of the public API and its webhook events. */
const contract = () => import(pathToFileURL(path.join(repoRoot, 'scripts', 'contract.mjs')).href);

const answered = [];

/** A mocked public API that answers only calls carrying the access token. */
function cleoBoard({ accessToken = ACCESS_TOKEN } = {}) {
  const scope = nock(API, { reqheaders: { authorization: `Bearer ${accessToken}` } });
  scope.on('request', req => answered.push([req.method, new URL(req.url).pathname]));
  return scope;
}

nock.disableNetConnect();

afterEach(() => {
  const pending = nock.pendingMocks();
  nock.cleanAll();
  assert.deepEqual(pending, [], 'every mocked call was made');
});

/** The call in lib/api.js's table a request was made from, by its method and the template its path fits. */
function declaredCall(method, fullPath) {
  const { BASE_PATH, CALLS } = require('../lib/api');
  return Object.values(CALLS).find(([m, template]) => {
    const pattern = new RegExp(`^${BASE_PATH}${template.replace(/\{\w+\}/g, '[^/]+')}$`);
    return m === method && pattern.test(fullPath);
  });
}

after(async () => {
  const { hasCall } = await contract();
  for (const [method, fullPath] of answered) {
    const declared = declaredCall(method, fullPath);
    assert.ok(declared, `${method} ${fullPath} was made through a call in lib/api.js`);
    assert.ok(hasCall(declared[0], declared[1]), `${declared.join(' ')} is in contract/openapi-v1.json`);
  }
});

/** What a z.errors.Error or ThrottledError carries: Zapier keeps message, code, status or delay as JSON. */
function errorOf(error) {
  try {
    return { name: error.name, ...JSON.parse(error.message) };
  } catch (e) {
    return { name: error.name, message: error.message };
  }
}

async function rejects(promise) {
  try {
    await promise;
  } catch (error) {
    return errorOf(error);
  }
  assert.fail('expected the call to be refused');
}

/** A body signed the Standard Webhooks way, as Cleo Board sends it, with headers as Zapier passes them in rawRequest. */
function signed(event, { secret = SECRET, at = Math.floor(Date.now() / 1000), id = 'msg_1', extra = [] } = {}) {
  const content = JSON.stringify(event);
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const signature = crypto.createHmac('sha256', key).update(`${id}.${at}.${content}`).digest('base64');
  return {
    cleanedRequest: JSON.parse(content),
    rawRequest: {
      method: 'POST',
      querystring: '',
      headers: {
        'Content-Type': 'application/json',
        'Http-Webhook-Id': id,
        'Http-Webhook-Timestamp': String(at),
        'Http-Webhook-Signature': [...extra, `v1,${signature}`].join(' '),
      },
      content,
    },
  };
}

const SECRET = `whsec_${Buffer.from('a test signing secret of 32 byte').toString('base64')}`;

const ticket = (overrides = {}) => ({ ...require('../lib/samples/ticket'), ...overrides });

module.exports = {
  ACCESS_TOKEN,
  ADDRESS,
  API,
  App,
  REFRESH_TOKEN,
  SECRET,
  appTester,
  authData,
  cleoBoard,
  contract,
  errorOf,
  rejects,
  repoRoot,
  signed,
  ticket,
};
