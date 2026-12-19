'use strict';

// Runs against a real Cleo Board only when CLEOBOARD_ADDRESS (the public API address) and CLEOBOARD_TOKEN are set,
// and skips otherwise:
//   CLEOBOARD_ADDRESS=https://api.staging.cleoboard.com CLEOBOARD_TOKEN=... npm test
// CLEOBOARD_TOKEN is sent as the connection's access token. The public API takes an access token from Sign in with
// Cleo Board or a personal access token the same way, so either works here, with the Read, Write and Webhooks scopes.
// Signing in itself needs a browser, so only a real Zap tests it.
// It reads only, unless CLEOBOARD_LIVE_WEBHOOK=1 also asks it to make a webhook for the company and delete it again,
// which needs Manage webhooks.

const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const { default: nock } = require('nock');

const { App, appTester } = require('./support');

const address = process.env.CLEOBOARD_ADDRESS;
const token = process.env.CLEOBOARD_TOKEN;
const live = Boolean(address && token);
const authData = { address, access_token: token };

describe('against a real Cleo Board', { skip: live ? false : 'CLEOBOARD_ADDRESS and CLEOBOARD_TOKEN are not set' }, () => {
  nock.enableNetConnect();

  it('connects, and labels the connection', async () => {
    const me = await appTester(App.authentication.test, { authData });
    assert.ok(me.companyName, 'GET /me names the company');
    const label = await appTester(App.authentication.connectionLabel, { authData, inputData: me });
    assert.equal(label, `${me.name} at ${me.companyName}`);
  });

  for (const key of ['team_list', 'project_list', 'person_list']) {
    it(`fills the ${key.replace('_list', '')} dropdown`, async () => {
      const items = await appTester(App.triggers[key].operation.perform, { authData });
      assert.ok(Array.isArray(items));
      for (const item of items) {
        assert.ok(item.id && item.label, `${JSON.stringify(item)} has an id and a label`);
      }
    });
  }

  it('shows samples of a new ticket', async () => {
    const samples = await appTester(App.triggers.new_ticket.operation.performList, { authData, inputData: {} });
    assert.ok(samples.length > 0);
    assert.equal(samples[0].type, 'ticket.created');
  });

  it('finds no ticket, without an error, for a key nothing has', async () => {
    const found = await appTester(App.searches.find_ticket.operation.perform, {
      authData,
      inputData: { ticket: 'zapier-live-test-999999' },
    });
    assert.deepEqual(found, []);
  });

  it('makes a webhook for the company and deletes it again', { skip: process.env.CLEOBOARD_LIVE_WEBHOOK !== '1' }, async () => {
    const subscribeData = await appTester(App.triggers.new_ticket.operation.performSubscribe, {
      authData,
      targetUrl: 'https://example.com/cleo-board-zapier-live-test',
      inputData: {},
    });
    assert.ok(subscribeData.id);
    assert.match(subscribeData.signingSecret, /^whsec_/);
    await appTester(App.triggers.new_ticket.operation.performUnsubscribe, { authData, subscribeData });
    // A second delete finds nothing, which is still done.
    await appTester(App.triggers.new_ticket.operation.performUnsubscribe, { authData, subscribeData });
  });
});
