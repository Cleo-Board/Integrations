// Runs the connection test, a list, a sample and one trigger's switch on and off against a real Cleo Board, only when
// CLEOBOARD_ADDRESS and CLEOBOARD_TOKEN are set. The webhook it makes points nowhere and is deleted at once.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attach, code, defaults, detach, runRpc, testConnection } from './harness/runtime.mjs';

const address = process.env.CLEOBOARD_ADDRESS;
const token = process.env.CLEOBOARD_TOKEN;
const skip = !(address && token) && 'set CLEOBOARD_ADDRESS and CLEOBOARD_TOKEN to run against a real Cleo Board';
const connection = { address, token };

test('the connection test names the person and company', { skip }, async () => {
  const result = await testConnection(connection);
  assert.match(result.metadata.value, /^.+ at .+$/);
});

test('the team list loads', { skip }, async () => {
  const options = await runRpc('listTeams', connection);
  assert.ok(Array.isArray(options));
  for (const option of options) assert.ok(option.label && option.value);
});

test('a sample of ticket.created loads', { skip }, async () => {
  const [sample] = await runRpc('listWebhookSamples', connection, { eventType: 'ticket.created' });
  assert.equal(sample.type, 'ticket.created');
});

test('Watch new tickets switches on and off', { skip }, async () => {
  const form = defaults(code('webhook', 'newTicket', 'params'));
  const kept = await attach('newTicket', connection, form, { id: 1, url: 'https://example.com/cleo-board-make-live-test' });
  assert.ok(kept.externalHookId);
  await detach('newTicket', connection, form, kept);
  await detach('newTicket', connection, form, kept);
});
