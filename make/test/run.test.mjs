// Runs every trigger's switch on, switch off, sample and receive, every RPC and every action against a stand-in for
// Cleo Board built from contract/openapi-v1.json (test/harness/mock-cleo-board.mjs), through a small interpreter of
// the IML the definitions use (test/harness), once with each connection. What only Make itself can show is listed in
// README.md.
import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import { openApi, publicApiEvents } from '../../scripts/contract.mjs';
import { catalogSamples, SAMPLES } from '../scripts/generate.mjs';
import { ids, schemaRef, startMock } from './harness/mock-cleo-board.mjs';
import {
  attach,
  code,
  connectionFor,
  defaults,
  detach,
  MakeError,
  manifest,
  receive,
  runModule,
  runRpc,
  signIn,
  testConnection,
} from './harness/runtime.mjs';

let mock;
const samples = catalogSamples();

before(async () => {
  mock = await startMock();
});
after(() => mock.close());
beforeEach(() => mock.reset());
afterEach(() => {
  assert.deepEqual(mock.state.errors, [], 'the stand-in answered something the contract does not describe');
  assert.deepEqual(mock.calls().filter(c => c.problems).map(c => `${c.method} ${c.path}: ${c.problems}`), []);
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

const NO_WEBHOOKS_SCOPE =
  'This connection lacks the Webhooks scope, which triggers need. Connect again with Webhooks ticked, or with a personal access token that has the Read, Write and Webhooks scopes.';
const CONNECTION_401 = 'Cleo Board did not accept the connection. It may have been revoked or expired.';
const NOT_THE_API =
  "This address did not answer as Cleo Board's public API. Use the public API address the Information Center shows under Public API, such as https://api.staging.cleoboard.com.";

describe('personal access token connection', () => {
  test('a good token is labelled with the name and company, and the trailing slash is dropped', async () => {
    const result = await testConnection(connectionFor(mock));
    assert.deepEqual(result.metadata, { type: 'text', value: 'Ada Admin at Acme' });
    const [call] = mock.calls();
    assert.equal(call.operation, 'GET /me');
    assert.equal(call.path, '/api/public/v1/me');
    assert.equal(call.headers.authorization, 'Bearer pmt_pat_make_test');
  });

  test('a 401 reads as the design says', async () => {
    const error = await refusal(testConnection(connectionFor(mock, { token: 'pmt_pat_wrong' })));
    assert.equal(error.message, 'Cleo Board did not accept the token. It may be wrong, revoked or expired.');
    assert.equal(error.type, 'InvalidAccessTokenError');
  });

  test("a 403 shows Cleo Board's message", async () => {
    mock.answer('GET /me', { status: 403, body: { message: 'Your company switched the public API off.' } });
    const error = await refusal(testConnection(connectionFor(mock)));
    assert.equal(error.message, 'Your company switched the public API off.');
  });

  test('an address that is not the public API is refused', async () => {
    mock.answer('GET /me', { status: 200, html: '<!doctype html><title>Cleo Board</title>' });
    const error = await refusal(testConnection(connectionFor(mock)));
    assert.equal(error.message, NOT_THE_API);
  });

  test('the address the Information Center shows can be pasted as it is', async () => {
    for (const address of [`${mock.address}/api/public/v1`, `${mock.address}/api/public/v1/`, mock.address]) {
      mock.reset();
      await testConnection(connectionFor(mock, { address }));
      await runModule('getTicket', connectionFor(mock, { address }), { ticket: 'chk-42' });
      assert.deepEqual(mock.calls().map(c => c.path), ['/api/public/v1/me', '/api/public/v1/tickets/chk-42'], address);
    }
  });
});

// Every module, webhook and RPC takes either connection, so all of them run with each.
const CONNECTIONS = [
  {
    name: 'with a personal access token',
    connect: async () => connectionFor(mock),
    revoked: connection => ({ ...connection, token: 'pmt_pat_revoked' }),
    bearer: connection => `Bearer ${connection.token}`,
  },
  {
    name: 'with Sign in with Cleo Board',
    connect: async () => (await signIn({ address: `${mock.address}/api/public/v1` })).connection,
    revoked: connection => ({ ...connection, accessToken: 'pmt_oat_revoked' }),
    bearer: connection => `Bearer ${connection.accessToken}`,
  },
];

const webhooks = Object.entries(manifest.components.webhook);
const triggerFor = webhookId => Object.values(manifest.components.module).find(m => m.webhook === webhookId);

for (const kind of CONNECTIONS) {
  describe(kind.name, () => {
    let connection;
    before(async () => {
      connection = await kind.connect();
    });

    test('every call carries the connection', async () => {
      await runModule('getTicket', connection, { ticket: 'chk-42' });
      assert.equal(mock.calls()[0].headers.authorization, kind.bearer(connection));
      assert.equal(mock.calls()[0].path, '/api/public/v1/tickets/chk-42');
    });

    describe('triggers', () => {
      for (const [id, webhook] of webhooks) {
        describe(webhook.label, () => {
          const params = code('webhook', id, 'params');
          const form = defaults(params);
          const attachSpec = code('webhook', id, 'attach');
          const events = Array.isArray(attachSpec.body.events) ? attachSpec.body.events : form.events;

          test('switching on makes a webhook for the whole company, and keeps its id', async () => {
            const kept = await attach(id, connection, form, { id: 7, url: 'https://hook.eu1.make.com/abc123' });
            const [call] = mock.callsTo('POST /webhooks');
            assert.deepEqual(call.body, {
              url: 'https://hook.eu1.make.com/abc123',
              events,
              name: `Make: ${webhook.label}`,
              includeDescription: false,
              includeCommentText: false,
            });
            assert.deepEqual(kept, { externalHookId: [...mock.state.webhooks.keys()][0] });
          });

          test('switching on for a team, a project or an org unit names only that one', async () => {
            for (const [belongsTo, value] of [['team', 'chk'], ['project', ids.project], ['orgUnit', 'payments']]) {
              mock.reset();
              await attach(id, connection, { ...form, belongsTo, team: 'chk', project: ids.project, orgUnit: 'payments', includeDescription: true });
              const [call] = mock.callsTo('POST /webhooks');
              assert.equal(call.body[belongsTo], value);
              assert.deepEqual(['team', 'project', 'orgUnit'].filter(k => k in call.body), [belongsTo]);
              assert.equal(call.body.includeDescription, true);
            }
          });

          test('switching off deletes the webhook, and a webhook already gone is no error', async () => {
            const kept = await attach(id, connection, form);
            await detach(id, connection, form, kept);
            assert.deepEqual(mock.calls().map(c => c.operation), ['POST /webhooks', 'GET /webhooks', 'DELETE /webhooks/{webhookId}']);
            assert.equal(mock.state.webhooks.size, 0);

            mock.reset();
            await detach(id, connection, form, kept);
            assert.deepEqual(mock.calls().map(c => c.operation), ['GET /webhooks']);
          });

          test('a webhook event is passed on whole, and ping is dropped', () => {
            for (const name of events) {
              const body = samples[name];
              assert.deepEqual(receive(id, body, form, { 'webhook-id': body.id }), [body]);
            }
            assert.deepEqual(receive(id, { id: 'evt_ping', type: 'ping', schemaVersion: 3, timestamp: '2026-12-15T08:00:00Z', companyId: ids.company, data: {} }, form), []);
          });

          test("the sample is Cleo Board's sample of the trigger's first webhook event", async () => {
            const sampleRef = code('module', Object.entries(manifest.components.module).find(([, m]) => m.webhook === id)[0], 'samples');
            const url = new URL(sampleRef.replace('rpc://', 'rpc://app/'));
            const rpc = url.pathname.slice(1);
            const parameters = Object.fromEntries(url.searchParams);
            assert.equal(parameters.eventType, events[0]);
            const [sample] = await runRpc(rpc, connection, parameters);
            assert.equal(sample.type, events[0]);
            assert.deepEqual(mock.calls()[0].query, { eventType: events[0] });
          });

          test('the trigger module is an instant trigger joined to this webhook', () => {
            assert.equal(triggerFor(id).moduleType, 'instant_trigger');
          });
        });
      }

      test('a family trigger sends only the webhook events picked', async () => {
        const [id] = webhooks.find(([, w]) => w.label === 'Watch releases');
        const form = defaults(code('webhook', id, 'params'));
        await attach(id, connection, { ...form, events: ['release.created', 'release.go_no_go_recorded'] });
        assert.deepEqual(mock.callsTo('POST /webhooks')[0].body.events, ['release.created', 'release.go_no_go_recorded']);
        assert.equal(publicApiEvents('Releases').length, form.events.length);
      });

      test('a webhook refused by Cleo Board shows its message', async () => {
        mock.state.scopes = ['pmt.read', 'pmt.write'];
        const [id] = webhooks[0];
        const error = await refusal(attach(id, connection, defaults(code('webhook', id, 'params'))));
        assert.equal(error.message, 'This personal access token lacks the Webhooks scope.');
      });

      test('samples without the Webhooks scope say so', async () => {
        mock.state.scopes = ['pmt.read', 'pmt.write'];
        const error = await refusal(runRpc('listWebhookSamples', connection, { eventType: 'ticket.created' }));
        assert.equal(error.message, NO_WEBHOOKS_SCOPE);
      });

      test("the sample follows a family trigger's first picked webhook event where Make gives the webhook's data", async () => {
        await runRpc('listWebhookSamples', connection, { eventType: 'release.created' }, { webhook: { events: ['release.waves_moved'] } });
        assert.deepEqual(mock.calls()[0].query, { eventType: 'release.waves_moved' });
      });
    });

    describe('lists', () => {
      test('teams show name and key, page through nextCursor, and give the key or else the id', async () => {
        const options = await runRpc('listTeams', connection);
        assert.deepEqual(options, [
          { label: 'Checkout (chk)', value: 'chk' },
          { label: 'Engineering (eng)', value: 'eng' },
          { label: 'Checkout rebuild', value: ids.projectTeam },
        ]);
        assert.deepEqual(mock.calls().map(c => c.query), [{ limit: '100' }, { limit: '100', cursor: '2' }]);
      });

      test('projects give their id', async () => {
        assert.deepEqual(await runRpc('listProjects', connection), [{ label: 'Checkout rebuild (checkout-rebuild)', value: ids.project }]);
      });

      test('people give their id, for assignees', async () => {
        const options = await runRpc('listPeople', connection);
        assert.deepEqual(options.map(o => o.label), ['Ada Admin (@ada)', 'Ben Builder (@ben)', 'Cy Checker (@cy)']);
        assert.equal(options[1].value, ids.ben);
      });

      test("a new ticket's custom fields come from its team, ticket type and sub-type", async () => {
        const options = await runRpc('listCustomFields', connection, { team: 'chk', ticketType: 'Feature', subType: 'MVP' });
        assert.deepEqual(options, [
          { label: 'Customer (required)', value: ids.field },
          { label: 'Severity', value: ids.field2 },
        ]);
        assert.deepEqual(mock.calls()[0].query, { ticketType: 'Feature', subType: 'MVP' });
        assert.equal(mock.calls()[0].path, '/api/public/v1/teams/chk/custom-fields');
      });

      test("a ticket's custom fields come from the ticket's team and ticket type", async () => {
        const options = await runRpc('listTicketCustomFields', connection, { ticket: 'chk-42' });
        assert.equal(options.length, 2);
        assert.deepEqual(mock.calls().map(c => c.operation), ['GET /tickets/{ticket}', 'GET /teams/{team}/custom-fields']);
        assert.equal(mock.calls()[1].path, `/api/public/v1/teams/${ids.team}/custom-fields`);
        assert.deepEqual(mock.calls()[1].query, { ticketType: 'Feature', subType: 'MVP' });

        mock.reset();
        await runRpc('listTicketCustomFields', connection, { ticket: 'chk-42', ticketType: 'Support' });
        assert.deepEqual(mock.calls()[1].query, { ticketType: 'Support' });
      });
    });

    describe('actions', () => {
      test('Create a ticket sends what was filled in and outputs the ticket', async () => {
        const ticket = await runModule('createTicket', connection, {
          team: 'chk',
          title: 'Ship the checkout',
          ticketType: 'Feature',
          subType: 'MVP',
          assigneeIds: [ids.ben],
          customFields: [{ fieldId: ids.field, value: 'Northwind' }],
        });
        const [call] = mock.callsTo('POST /tickets');
        assert.deepEqual(call.body, {
          team: 'chk',
          title: 'Ship the checkout',
          ticketType: 'Feature',
          subType: 'MVP',
          assigneeIds: [ids.ben],
          customFields: [{ fieldId: ids.field, value: 'Northwind' }],
        });
        assert.equal(ticket.key, 'chk-42');
        assert.ok(ticket.url.startsWith('https://'));
      });

      test('Create a ticket with only what it needs', async () => {
        await runModule('createTicket', connection, { team: 'eng', title: 'Look into slow pages', ticketType: 'Investigation' });
        assert.deepEqual(mock.callsTo('POST /tickets')[0].body, { team: 'eng', title: 'Look into slow pages', ticketType: 'Investigation' });
      });

      test('Update a ticket sends only the fields filled in', async () => {
        const ticket = await runModule('updateTicket', connection, { ticket: 'chk-42', title: 'Ship guest checkout', assigneeIds: [] });
        const [call] = mock.callsTo('PATCH /tickets/{ticket}');
        assert.equal(call.path, '/api/public/v1/tickets/chk-42');
        assert.deepEqual(call.body, { title: 'Ship guest checkout', assigneeIds: [] });
        assert.equal(ticket.title, 'Ship guest checkout');
      });

      test('Move a ticket to Discarded with a discard reason', async () => {
        const ticket = await runModule('moveTicket', connection, {
          ticket: 'chk-42',
          workflowStatus: 'Discarded',
          discardReason: 'Duplicate',
          discardNote: 'Same as chk-41.',
        });
        assert.deepEqual(mock.callsTo('POST /tickets/{ticket}/move')[0].body, {
          workflowStatus: 'Discarded',
          discardReason: 'Duplicate',
          discardNote: 'Same as chk-41.',
        });
        assert.equal(ticket.workflowStatus, 'Discarded');
      });

      test("Move a ticket shows Cleo Board's message when it refuses", async () => {
        const error = await refusal(runModule('moveTicket', connection, { ticket: 'chk-42', workflowStatus: 'Discarded' }));
        assert.equal(error.message, 'Say why the ticket is discarded.');
        assert.equal(error.type, 'RuntimeError');
      });

      test('Add a comment outputs the comment', async () => {
        const comment = await runModule('addComment', connection, { ticket: 'chk-42', contentHtml: '<p>Done on staging.</p>', section: 'RAG' });
        assert.deepEqual(mock.callsTo('POST /tickets/{ticket}/comments')[0].body, { contentHtml: '<p>Done on staging.</p>', section: 'RAG' });
        assert.equal(comment.section, 'RAG');
        assert.equal(comment.id, ids.comment);
      });

      test('Get a ticket outputs the ticket, by ticket key or id', async () => {
        assert.equal((await runModule('getTicket', connection, { ticket: 'chk-42' })).id, ids.ticket);
        assert.equal((await runModule('getTicket', connection, { ticket: ids.ticket })).key, 'chk-42');
      });

      test('Get a ticket says no ticket was found on a 404', async () => {
        const error = await refusal(runModule('getTicket', connection, { ticket: 'chk-404' }));
        assert.equal(error.message, 'No ticket found: nothing in the company has that ticket key or id.');
      });

      test('Add a sub ticket sends what is filled in and outputs the sub ticket', async () => {
        const subTicket = await runModule('addSubTicket', connection, { ticket: 'chk-42', title: 'Test on staging', subTicketType: 'Testing', assigneeIds: [ids.ben] });
        assert.deepEqual(mock.callsTo('POST /tickets/{ticket}/sub-tickets')[0].body, { title: 'Test on staging', subTicketType: 'Testing', assigneeIds: [ids.ben] });
        assert.equal(subTicket.id, ids.subTicket);

        await runModule('addSubTicket', connection, { ticket: 'chk-42', title: 'Book the room' });
        assert.deepEqual(mock.callsTo('POST /tickets/{ticket}/sub-tickets')[1].body, { title: 'Book the room' });
      });

      test('Add a sub ticket offers every sub ticket type but Suggestion, which only agents make', () => {
        const options = code('module', 'addSubTicket', 'mappableParams').find(p => p.name === 'subTicketType').options.map(o => o.value);
        assert.deepEqual(options, openApi.components.schemas.SubTicketType.enum.filter(t => t !== 'Suggestion'));
      });

      test('Report a repository deployment sends what is filled in and outputs the repository deployment', async () => {
        const commit = '4f2a9c1d7e6b8a3f5c0d9e8b7a6f5e4d3c2b1a09';
        const filled = {
          team: 'chk', repository: 'acme/checkout', commit, tickets: ['chk-42', 'chk-43'], pullRequests: ['57'], environment: 'eu', status: 'RolledBack',
          livePercentage: 0, title: 'Checkout 1.42.0', url: 'https://deploy.example.com/checkout/1.42.0',
        };
        const reported = await runModule('reportRepositoryDeployment', connection, { ...filled, deployedAt: new Date('2026-12-15T08:00:00Z') });
        assert.deepEqual(mock.callsTo('POST /repository-deployments')[0].body, { ...filled, deployedAt: '2026-12-15T08:00:00.000Z' });
        assert.equal(reported.id, ids.repositoryDeployment);
        assert.equal(reported.livePercentage, 0);

        await runModule('reportRepositoryDeployment', connection, { team: 'chk', tickets: ['chk-42'] });
        assert.deepEqual(mock.callsTo('POST /repository-deployments')[1].body, { team: 'chk', tickets: ['chk-42'] });
      });

      test("Report a repository deployment shows Cleo Board's message when it names nothing deployed", async () => {
        const error = await refusal(runModule('reportRepositoryDeployment', connection, { team: 'chk' }));
        assert.equal(error.message, 'It names no commit, pull request or ticket, so it moves nothing.');
      });

      test('Report a repository deployment offers every status the contract has', () => {
        const options = code('module', 'reportRepositoryDeployment', 'mappableParams').find(p => p.name === 'status').options.map(o => o.value);
        assert.deepEqual(options, openApi.components.schemas.RepositoryDeploymentStatus.enum);
      });

      test('Search tickets pages up to its limit, and outputs nothing when no ticket holds the text', async () => {
        const found = await runModule('searchTickets', connection, { text: 'refund', team: 'chk', limit: 10 });
        assert.deepEqual(found.map(t => t.key), ['chk-44', 'chk-43', 'chk-41']);
        assert.deepEqual(mock.callsTo('GET /tickets').map(c => c.query), [
          { search: 'refund', team: 'chk', limit: '100' },
          { search: 'refund', team: 'chk', limit: '100', cursor: '2' },
        ]);
        assert.equal((await runModule('searchTickets', connection, { text: 'refund', limit: 1 })).length, 1);
        // With Limit empty, every ticket is found.
        assert.equal((await runModule('searchTickets', connection, { text: 'refund' })).length, 3);
        assert.deepEqual(await runModule('searchTickets', connection, { text: 'invoice', limit: 10 }), []);
      });

      test('Search people outputs the person, or nothing', async () => {
        assert.deepEqual((await runModule('searchPeople', connection, { email: 'ben@acme.test' })).map(p => p.id), [ids.ben]);
        assert.deepEqual(await runModule('searchPeople', connection, { email: 'nobody@acme.test' }), []);
      });

      test("Search people shows Cleo Board's message when the connection may not read sign-in emails", async () => {
        const message = 'Finding a person by email needs View accounts in Cleo Board.';
        mock.answer('GET /people', { status: 403, body: { message } });
        assert.equal((await refusal(runModule('searchPeople', connection, { email: 'ben@acme.test' }))).message, message);
      });

      test('Search teams finds by name or key', async () => {
        assert.deepEqual((await runModule('searchTeams', connection, { text: 'ENG', limit: 10 })).map(t => t.key), ['eng']);
      });

      test('Make an API call sends what is typed, with the connection, and outputs the whole answer', async () => {
        const headers = [{ key: 'Content-Type', value: 'application/json' }];
        const listed = await runModule('makeApiCall', connection, {
          url: '/api/public/v1/teams', method: 'GET', headers, qs: [{ key: 'search', value: 'ENG' }],
        });
        assert.equal(listed.statusCode, 200);
        assert.deepEqual(listed.body.items.map(t => t.key), ['eng']);
        assert.match(listed.headers['content-type'], /json/);
        const [call] = mock.callsTo('GET /teams');
        assert.deepEqual(call.query, { search: 'ENG' });
        assert.equal(call.headers.authorization, kind.bearer(connection));

        // The slash is optional, and a body is the JSON text typed or mapped.
        const body = { team: 'chk', title: 'Ship the checkout', ticketType: 'Support' };
        const created = await runModule('makeApiCall', connection, {
          url: 'api/public/v1/tickets', method: 'POST', headers, body: JSON.stringify(body),
        });
        assert.equal(created.body.title, 'Ship the checkout');
        assert.deepEqual(mock.callsTo('POST /tickets')[0].body, body);
      });

      test('Make an API call never sends the token to another server, whatever path is typed', async () => {
        const { evaluate } = await import('./harness/iml.mjs');
        const { url } = code('module', 'makeApiCall', 'communication');
        for (const typed of ['https://evil.test/x', '//evil.test/x', '@evil.test', '.evil.test', '/../../x', '\\\\evil.test', ':8443/x']) {
          const sentTo = new URL(evaluate(url, { connection, parameters: { url: typed } }));
          assert.equal(sentTo.origin, new URL(mock.address).origin, typed);
        }
      });

      test("Make an API call shows Cleo Board's message when it is refused", async () => {
        mock.answer('GET /teams', { status: 403, body: { message: 'Your company switched the public API off.' } });
        const refused = await refusal(runModule('makeApiCall', connection, { url: '/api/public/v1/teams', method: 'GET' }));
        assert.equal(refused.message, 'Your company switched the public API off.');
      });

      test('a 429 is a rate limit error, and a 503 a connection error Make retries', async () => {
        mock.answer('POST /tickets', { status: 429, headers: { 'retry-after': '30' }, body: { message: 'Too many calls. Try again in 30 seconds.' } });
        const limited = await refusal(runModule('createTicket', connection, { team: 'chk', title: 'x', ticketType: 'Support' }));
        assert.equal(limited.type, 'RateLimitError');
        assert.equal(limited.message, 'Too many calls. Try again in 30 seconds.');

        mock.answer('GET /tickets/{ticket}', { status: 503, body: { message: 'Permissions cannot be checked right now.' } });
        const down = await refusal(runModule('getTicket', connection, { ticket: 'chk-42' }));
        assert.equal(down.type, 'ConnectionError');
        assert.equal(down.message, 'Permissions cannot be checked right now.');
      });

      test('a revoked connection on an action reads as the design says', async () => {
        const error = await refusal(runModule('getTicket', kind.revoked(connection), { ticket: 'chk-42' }));
        assert.equal(error.type, 'InvalidAccessTokenError');
        assert.equal(error.message, CONNECTION_401);
      });

      test('the samples Make shows before a run are shaped as Cleo Board answers', () => {
        for (const [name, sample] of Object.entries(SAMPLES)) {
          const validate = schemaRef(name);
          assert.ok(validate(sample), `${name}: ${JSON.stringify(validate.errors)}`);
        }
      });
    });
  });
}
