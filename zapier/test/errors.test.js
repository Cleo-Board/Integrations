'use strict';

const assert = require('node:assert/strict');
const { describe, it } = require('node:test');

const { App, appTester, authData, cleoBoard, rejects } = require('./support');
const { retryAfterSeconds } = require('../lib/api');

const createTicket = inputData => appTester(App.creates.create_ticket.operation.perform, { authData, inputData });
const someTicket = { team: 'eng', title: 'Ship the checkout', ticketType: 'Support' };

describe('refusals', () => {
  it("shows Cleo Board's message on 400", async () => {
    const message = 'The custom field Customer has no value, and a ticket is not created without one.';
    cleoBoard().post('/tickets').reply(400, { message, errorCode: 'RequiredCustomField' });
    const error = await rejects(createTicket(someTicket));
    assert.equal(error.message, message);
    assert.equal(error.code, 'RequiredCustomField');
    assert.equal(error.status, 400);
  });

  it('asks Zapier to refresh the connection on 401, whatever Cleo Board sent', async () => {
    cleoBoard().post('/tickets').reply(401, { message: 'The access token has expired.' });
    const error = await rejects(createTicket(someTicket));
    assert.equal(error.name, 'RefreshAuthError');
  });

  it('carries the 401 sentence on the refresh signal, should a 401 reach the app itself', () => {
    const { refusal } = require('../lib/api');
    const zapier = require('zapier-platform-core');
    const error = refusal({ errors: zapier.errors }, { status: 401, data: {} });
    assert.equal(error.name, 'RefreshAuthError');
    assert.equal(error.message, 'Cleo Board did not accept the connection. It may have been revoked or expired.');
  });

  it("shows Cleo Board's message on 403", async () => {
    const message = "Ada Admin may not create tickets on Engineering's board.";
    cleoBoard().post('/tickets').reply(403, { message });
    const error = await rejects(createTicket(someTicket));
    assert.equal(error.message, message);
    assert.equal(error.status, 403);
  });

  it("shows Cleo Board's message on 404", async () => {
    cleoBoard().patch('/tickets/eng-404').reply(404, { message: 'Nothing in the company has that key or id.' });
    const error = await rejects(
      appTester(App.creates.update_ticket.operation.perform, { authData, inputData: { ticket: 'eng-404', title: 'x' } }),
    );
    assert.equal(error.message, 'Nothing in the company has that key or id.');
  });

  it('asks Zapier to wait the seconds in Retry-After on 429, with Cleo Board\'s message', async () => {
    const message = 'Over a rate limit. Wait the number of seconds in Retry-After, then try again.';
    cleoBoard().post('/tickets').reply(429, { message }, { 'Retry-After': '17' });
    const error = await rejects(createTicket(someTicket));
    assert.equal(error.name, 'ThrottledError');
    assert.equal(error.delay, 17);
    assert.equal(error.message, message);
  });

  it('throttles on 429 without a body or Retry-After, leaving the delay to Zapier', async () => {
    cleoBoard().post('/tickets').reply(429, '');
    const error = await rejects(createTicket(someTicket));
    assert.equal(error.name, 'ThrottledError');
    assert.equal(error.delay, null);
    assert.match(error.message, /Zapier tries again shortly/);
  });

  it("shows Cleo Board's message on 503, for Zapier's ordinary retry", async () => {
    const message = 'Permissions or the token cannot be checked right now. Try again in a moment.';
    cleoBoard().post('/tickets').reply(503, { message });
    const error = await rejects(createTicket(someTicket));
    assert.equal(error.name, 'AppError');
    assert.equal(error.message, message);
    assert.equal(error.status, 503);
  });

  it('says what happened on a 5xx with no message', async () => {
    cleoBoard().post('/tickets').reply(502, '<html>Bad gateway</html>');
    const error = await rejects(createTicket(someTicket));
    assert.equal(error.message, 'Cleo Board could not answer just now (status 502). Try again in a moment.');
  });

  it('reads Retry-After as seconds or as a date', () => {
    const headers = value => ({ headers: { get: () => value } });
    assert.equal(retryAfterSeconds(headers('30')), 30);
    assert.equal(retryAfterSeconds(headers(null)), null);
    assert.equal(retryAfterSeconds(headers('soon')), null);
    const inAMinute = new Date(Date.now() + 60_000).toUTCString();
    const seconds = retryAfterSeconds(headers(inAMinute));
    assert.ok(seconds > 55 && seconds <= 60, `${seconds} is about a minute`);
  });
});
