'use strict';

const assert = require('node:assert/strict');
const { before, describe, it } = require('node:test');

const { App, SECRET, appTester, authData, cleoBoard, contract, rejects, signed } = require('./support');

// design.md "Triggers": the trigger, its webhook events or event family, and its name on Cleo Board's webhook pages.
const DESIGN = [
  { key: 'new_ticket', name: 'New ticket', events: ['ticket.created'] },
  { key: 'ticket_status_changed', name: 'Ticket workflow status changed', events: ['ticket.status_changed'] },
  { key: 'new_comment', name: 'New comment', events: ['comment.created'] },
  { key: 'ticket_event', name: 'Ticket webhook event', family: 'Tickets' },
  { key: 'comment_event', name: 'Comment webhook event', family: 'Comments' },
  { key: 'project_event', name: 'Project webhook event', family: 'Projects' },
  { key: 'portfolio_event', name: 'Portfolio webhook event', family: 'Portfolios' },
  { key: 'release_event', name: 'Release webhook event', family: 'Releases' },
  { key: 'decision_event', name: 'Decision webhook event', family: 'Decisions' },
  { key: 'approval_event', name: 'Approval webhook event', family: 'Approvals' },
  { key: 'work_exchange_event', name: 'Work Exchange webhook event', family: 'Work exchange' },
  { key: 'dependency_event', name: 'Dependency webhook event', family: 'Dependencies' },
  { key: 'product_event', name: 'Product webhook event', family: 'Products' },
];

const WEBHOOK_ID = '0199a000-0000-7000-8000-0000000000aa';
const TARGET_URL = 'https://hooks.zapier.com/hooks/standard/1/abc/';

let publicApiEvents;
before(async () => {
  ({ publicApiEvents } = await contract());
});

/** The webhook events a trigger's webhook is sent when nothing is picked, from the contract rather than the app. */
const eventsOf = trigger => trigger.events || publicApiEvents(trigger.family).map(e => e.name);

const created = body => ({
  id: WEBHOOK_ID,
  name: body.name,
  url: body.url,
  events: body.events,
  belongsTo: { type: 'Company', id: null, name: 'Acme' },
  includeDescription: Boolean(body.includeDescription),
  includeCommentText: Boolean(body.includeCommentText),
  schemaVersion: 3,
  isEnabled: true,
  createdAtUtc: '2026-12-19T08:00:00Z',
  signingSecret: SECRET,
});

/** Mocks POST /webhooks and keeps the body it was sent. */
function expectWebhookMade() {
  const sent = {};
  cleoBoard()
    .post('/webhooks', body => Object.assign(sent, body) && true)
    .reply(201, () => created(sent));
  return sent;
}

const run = (key, method, bundle) => appTester(App.triggers[key].operation[method], { authData, ...bundle });

const eventFor = (type, extra = {}) => ({
  id: 'evt_0199a00000007000800000000000aa01',
  type,
  schemaVersion: 3,
  timestamp: '2026-12-19T08:00:00Z',
  companyId: '0199a000-0000-7000-8000-000000000001',
  data: { actor: { type: 'person', id: '0199a000-0000-7000-8000-000000000002', name: 'Ada Admin', via: null } },
  ...extra,
});

const subscribed = { subscribeData: { id: WEBHOOK_ID, signingSecret: SECRET } };

describe('every webhook trigger', () => {
  it('is offered, and only these are, as REST hooks', () => {
    const hooks = Object.values(App.triggers).filter(t => t.operation.type === 'hook');
    assert.deepEqual(hooks.map(t => t.key).sort(), DESIGN.map(t => t.key).sort());
  });

  for (const trigger of DESIGN) {
    describe(trigger.name, () => {
      it('switching on makes a webhook for its webhook events, for the company', async () => {
        const sent = expectWebhookMade();
        const result = await run(trigger.key, 'performSubscribe', { targetUrl: TARGET_URL, inputData: {} });
        assert.deepEqual(sent, {
          url: TARGET_URL,
          events: eventsOf(trigger),
          name: `Zapier: ${trigger.name}`,
          includeDescription: false,
          includeCommentText: false,
        });
        assert.deepEqual(result, { id: WEBHOOK_ID, signingSecret: SECRET });
      });

      it('switching off deletes the webhook', async () => {
        cleoBoard().delete(`/webhooks/${WEBHOOK_ID}`).reply(204);
        assert.deepEqual(await run(trigger.key, 'performUnsubscribe', subscribed), { id: WEBHOOK_ID });
      });

      it('switching off takes 404 as done', async () => {
        cleoBoard().delete(`/webhooks/${WEBHOOK_ID}`).reply(404, { message: 'Nothing in the company has that key or id.' });
        assert.deepEqual(await run(trigger.key, 'performUnsubscribe', subscribed), { id: WEBHOOK_ID });
      });

      it('receives a signed webhook event whole', async () => {
        const event = eventFor(eventsOf(trigger)[0], { data: { subject: { type: 'ticket', key: 'eng-1' } } });
        const results = await run(trigger.key, 'perform', { ...subscribed, ...signed(event) });
        assert.deepEqual(results, [event]);
      });

      it('drops ping, the Send test button', async () => {
        const results = await run(trigger.key, 'perform', { ...subscribed, ...signed(eventFor('ping')) });
        assert.deepEqual(results, []);
      });

      it('lists samples of its first webhook event', async () => {
        const first = eventsOf(trigger)[0];
        const sample = eventFor(first, { sample: true });
        cleoBoard().get('/webhooks/samples').query({ eventType: first }).reply(200, { items: [sample] });
        assert.deepEqual(await run(trigger.key, 'performList', { inputData: {} }), [sample]);
      });

      it('shows a sample of one of its webhook events before a Zap runs', () => {
        const { sample } = App.triggers[trigger.key].operation;
        assert.ok(eventsOf(trigger).includes(sample.type), `${sample.type} is one of its webhook events`);
        assert.match(sample.id, /^evt_/);
      });
    });
  }
});

describe('switching on', () => {
  it('sends only the webhook events picked from the family', async () => {
    const sent = expectWebhookMade();
    await run('release_event', 'performSubscribe', {
      targetUrl: TARGET_URL,
      inputData: { events: ['release.go_no_go_recorded', 'release.status_changed'] },
    });
    assert.deepEqual(sent.events, ['release.go_no_go_recorded', 'release.status_changed']);
  });

  it('refuses a webhook event outside the family before calling', async () => {
    const error = await rejects(
      run('ticket_event', 'performSubscribe', { targetUrl: TARGET_URL, inputData: { events: ['ticket.entered_filter'] } }),
    );
    assert.match(error.message, /cannot start on ticket\.entered_filter/);
  });

  for (const [key, value] of [
    ['team', 'eng'],
    ['project', '0199a000-0000-7000-8000-000000000020'],
    ['orgUnit', 'payments'],
  ]) {
    it(`makes the webhook belong to the ${key} picked`, async () => {
      const sent = expectWebhookMade();
      await run('new_ticket', 'performSubscribe', { targetUrl: TARGET_URL, inputData: { [key]: value } });
      assert.equal(sent[key], value);
      assert.deepEqual(
        ['team', 'project', 'orgUnit'].filter(k => k in sent),
        [key],
      );
    });
  }

  it('refuses more than one of team, project and org unit before calling', async () => {
    const error = await rejects(
      run('new_ticket', 'performSubscribe', { targetUrl: TARGET_URL, inputData: { team: 'eng', orgUnit: 'payments' } }),
    );
    assert.equal(
      error.message,
      'Pick at most one of team, project and org unit. Leave all three empty for webhook events about the whole company.',
    );
  });

  it('sends ticket descriptions and comment text when switched on', async () => {
    const sent = expectWebhookMade();
    await run('new_comment', 'performSubscribe', {
      targetUrl: TARGET_URL,
      inputData: { includeDescription: true, includeCommentText: 'true' },
    });
    assert.equal(sent.includeDescription, true);
    assert.equal(sent.includeCommentText, true);
  });

  it("shows Cleo Board's message on 400, such as the limit of webhooks", async () => {
    const message = 'This token already made 25 webhooks, the most one token or app can make. Delete one first.';
    cleoBoard().post('/webhooks').reply(400, { message });
    const error = await rejects(run('new_ticket', 'performSubscribe', { targetUrl: TARGET_URL, inputData: {} }));
    assert.equal(error.message, message);
  });

  it("shows Cleo Board's message on 403, such as the Webhooks scope missing", async () => {
    const message = 'The token does not hold the pmt.webhooks scope.';
    cleoBoard().post('/webhooks').reply(403, { message });
    const error = await rejects(run('new_ticket', 'performSubscribe', { targetUrl: TARGET_URL, inputData: {} }));
    assert.equal(error.message, message);
  });
});

describe('switching off', () => {
  it('shows a refusal other than 404', async () => {
    cleoBoard().delete(`/webhooks/${WEBHOOK_ID}`).reply(403, { message: 'Your company switched the public API off.' });
    const error = await rejects(run('new_ticket', 'performUnsubscribe', subscribed));
    assert.equal(error.message, 'Your company switched the public API off.');
  });

  it('calls nothing when Zapier holds no webhook id', async () => {
    assert.deepEqual(await run('new_ticket', 'performUnsubscribe', { subscribeData: {} }), {});
  });
});

describe('receiving a webhook event', () => {
  const event = eventFor('ticket.created');
  const receive = bundle => run('new_ticket', 'perform', { ...subscribed, ...bundle });

  it('refuses a body whose signature matches none, without turning the Zap off', async () => {
    const error = await rejects(receive(signed(event, { secret: `whsec_${Buffer.from('another secret').toString('base64')}` })));
    assert.equal(error.name, 'HaltedError');
    assert.equal(error.message, "The webhook event's signature does not match this trigger's signing secret.");
    assert.ok(!JSON.stringify(error).includes(SECRET.slice('whsec_'.length)), 'the signing secret is not in the error');
  });

  it('refuses a body changed after it was signed', async () => {
    const request = signed(event);
    request.rawRequest.content = request.rawRequest.content.replace('ticket.created', 'ticket.deleted');
    const error = await rejects(receive(request));
    assert.equal(error.name, 'HaltedError');
  });

  it('refuses a timestamp more than five minutes from now', async () => {
    const error = await rejects(receive(signed(event, { at: Math.floor(Date.now() / 1000) - 6 * 60 })));
    assert.equal(error.message, 'The webhook event was signed more than five minutes from now.');
  });

  it('refuses a body with no signature', async () => {
    const request = signed(event);
    delete request.rawRequest.headers['Http-Webhook-Signature'];
    const error = await rejects(receive(request));
    assert.equal(error.message, 'The webhook event came without a Standard Webhooks signature.');
  });

  it('refuses every body when Zapier holds no signing secret', async () => {
    const error = await rejects(run('new_ticket', 'perform', { subscribeData: { id: WEBHOOK_ID }, ...signed(event) }));
    assert.equal(error.name, 'HaltedError');
  });

  it('accepts a body when one of several signatures matches, such as while a secret is replaced', async () => {
    const results = await receive(signed(event, { extra: ['v1,bm90IHRoZSBzaWduYXR1cmU='] }));
    assert.deepEqual(results, [event]);
  });

  it('reads the headers whatever their case', async () => {
    const request = signed(event);
    request.rawRequest.headers = Object.fromEntries(
      Object.entries(request.rawRequest.headers).map(([k, v]) => [k.replace(/^Http-/, '').toLowerCase(), v]),
    );
    assert.deepEqual(await receive(request), [event]);
  });
});

describe('samples', () => {
  it('says the connection lacks the Webhooks scope on 403', async () => {
    cleoBoard()
      .get('/webhooks/samples')
      .query({ eventType: 'ticket.created' })
      .reply(403, { message: 'The token does not hold the pmt.webhooks scope.' });
    const error = await rejects(run('new_ticket', 'performList', { inputData: {} }));
    assert.match(error.message, /^This connection lacks the Webhooks scope, which sample webhook events and every trigger need\. Connect again and keep Webhooks ticked\./);
    assert.match(error.message, /Cleo Board said: The token does not hold the pmt\.webhooks scope\.$/);
  });

  it('asks for samples of the first webhook event picked', async () => {
    cleoBoard().get('/webhooks/samples').query({ eventType: 'decision.concluded' }).reply(200, { items: [] });
    const results = await run('decision_event', 'performList', { inputData: { events: ['decision.concluded'] } });
    assert.deepEqual(results, []);
  });
});

describe('dropdowns', () => {
  it('lists every team, following nextCursor, valued by key or by id for a team with none', async () => {
    cleoBoard()
      .get('/teams')
      .query({ limit: '100' })
      .reply(200, {
        items: [{ id: '0199a000-0000-7000-8000-000000000004', key: 'chk', name: 'Checkout', summary: '', isProjectTeam: false }],
        nextCursor: 'page2',
      });
    cleoBoard()
      .get('/teams')
      .query({ limit: '100', cursor: 'page2' })
      .reply(200, {
        items: [{ id: '0199a000-0000-7000-8000-000000000005', key: null, name: 'Rebuild', summary: '', isProjectTeam: true }],
        nextCursor: null,
      });
    const teams = await run('team_list', 'perform', {});
    assert.deepEqual(
      teams.map(t => [t.id, t.value, t.label]),
      [
        ['0199a000-0000-7000-8000-000000000004', 'chk', 'Checkout (chk)'],
        ['0199a000-0000-7000-8000-000000000005', '0199a000-0000-7000-8000-000000000005', 'Rebuild'],
      ],
    );
  });

  it('lists every project, valued by id', async () => {
    const project = {
      id: '0199a000-0000-7000-8000-000000000020',
      key: 'rebuild',
      name: 'Checkout rebuild',
      summary: '',
      startDate: null,
      endDate: null,
      phases: [],
    };
    cleoBoard().get('/projects').query({ limit: '100' }).reply(200, { items: [project], nextCursor: null });
    const projects = await run('project_list', 'perform', {});
    assert.deepEqual(projects, [{ ...project, label: 'Checkout rebuild' }]);
  });

  it('lists every person, by name and alias', async () => {
    const person = { id: '0199a000-0000-7000-8000-000000000003', alias: 'bb', name: 'Ben Builder', role: 'Engineer' };
    cleoBoard().get('/people').query({ limit: '100' }).reply(200, { items: [person], nextCursor: null });
    const people = await run('person_list', 'perform', {});
    assert.deepEqual(people, [{ ...person, label: 'Ben Builder (@bb)' }]);
  });

  it('are hidden triggers', () => {
    for (const key of ['team_list', 'project_list', 'person_list']) {
      assert.equal(App.triggers[key].display.hidden, true);
    }
  });
});
