'use strict';

const assert = require('node:assert/strict');
const { describe, it } = require('node:test');

const { App, appTester, authData, cleoBoard, contract, rejects, ticket } = require('./support');

const perform = (kind, key, inputData) => appTester(App[kind][key].operation.perform, { authData, inputData });
const fields = (kind, key, inputData) => appTester(App[kind][key].operation.inputFields, { authData, inputData });

/** Mocks a call with a JSON body and keeps the body it was sent. */
function expectBody(method, path, status, answer) {
  const sent = {};
  cleoBoard()
    [method](path, body => Object.assign(sent, body) && true)
    .reply(status, answer);
  return sent;
}

const customFields = [
  { id: '0199a000-0000-7000-8000-0000000000c1', name: 'Customer', description: 'Who asked for it.', fieldType: 'Text', options: [], isRequired: true },
  { id: '0199a000-0000-7000-8000-0000000000c2', name: 'Region', description: '', fieldType: 'DropDown', options: ['EU', 'US'], isRequired: false },
  { id: '0199a000-0000-7000-8000-0000000000c3', name: 'Urgent', description: '', fieldType: 'Checkbox', options: [], isRequired: false },
  { id: '0199a000-0000-7000-8000-0000000000c4', name: 'Due', description: '', fieldType: 'Date', options: [], isRequired: false },
  { id: '0199a000-0000-7000-8000-0000000000c5', name: 'Seen at', description: '', fieldType: 'DateTime', options: [], isRequired: false },
  { id: '0199a000-0000-7000-8000-0000000000c6', name: 'Cost', description: '', fieldType: 'Number', options: [], isRequired: false },
  { id: '0199a000-0000-7000-8000-0000000000c7', name: 'Notes', description: '', fieldType: 'Html', options: [], isRequired: false },
  { id: '0199a000-0000-7000-8000-0000000000c8', name: 'Channel', description: '', fieldType: 'RadioButtons', options: ['Email', 'Chat'], isRequired: false },
];

const cf = field => `cf_${field.fieldType}_${field.id}`;
const byKey = list => Object.fromEntries(list.map(f => [f.key, f]));

describe('Create ticket', () => {
  it('creates the ticket and answers with it whole', async () => {
    const answer = ticket({ key: 'eng-7', ticketType: 'Feature', subType: 'MVP' });
    const sent = expectBody('post', '/tickets', 201, answer);
    const result = await perform('creates', 'create_ticket', {
      team: 'eng',
      title: 'Ship the checkout',
      ticketType: 'Feature',
      subType: 'MVP',
      summary: 'Customers can pay without an account.',
      descriptionHtml: '<p>Guest checkout</p>',
      assigneeIds: ['0199a000-0000-7000-8000-000000000003'],
      [cf(customFields[0])]: 'Acme',
      [cf(customFields[2])]: true,
      [cf(customFields[3])]: '2026-12-15T00:00:00+00:00',
      [cf(customFields[4])]: '2026-12-15T08:00:00Z',
      [cf(customFields[5])]: 12.5,
      [cf(customFields[6])]: '',
      customFields: { '0199a000-0000-7000-8000-0000000000c9': 'by id' },
    });
    assert.deepEqual(result, answer);
    assert.deepEqual(sent, {
      team: 'eng',
      title: 'Ship the checkout',
      ticketType: 'Feature',
      subType: 'MVP',
      summary: 'Customers can pay without an account.',
      descriptionHtml: '<p>Guest checkout</p>',
      assigneeIds: ['0199a000-0000-7000-8000-000000000003'],
      customFields: [
        { fieldId: customFields[0].id, value: 'Acme' },
        { fieldId: customFields[2].id, value: 'true' },
        { fieldId: customFields[3].id, value: '2026-12-15' },
        { fieldId: customFields[4].id, value: '2026-12-15T08:00:00Z' },
        { fieldId: customFields[5].id, value: '12.5' },
        { fieldId: '0199a000-0000-7000-8000-0000000000c9', value: 'by id' },
      ],
    });
  });

  it('leaves the sub-type out for a ticket type that takes none, and empty fields out', async () => {
    const sent = expectBody('post', '/tickets', 201, ticket({ ticketType: 'Support', subType: null }));
    await perform('creates', 'create_ticket', {
      team: 'eng',
      title: 'Help Acme',
      ticketType: 'Support',
      subType: 'MVP',
      summary: '',
      assigneeIds: [],
    });
    assert.deepEqual(sent, { team: 'eng', title: 'Help Acme', ticketType: 'Support' });
  });

  it("offers the ticket type's sub-types, and the team's custom fields as fields of their own", async () => {
    cleoBoard()
      .get('/teams/eng/custom-fields')
      .query({ ticketType: 'ProductQuality', subType: 'Defect' })
      .reply(200, { items: customFields, nextCursor: null });
    const offered = byKey(await fields('creates', 'create_ticket', { team: 'eng', ticketType: 'ProductQuality', subType: 'Defect' }));

    assert.deepEqual(
      offered.subType.choices.map(c => c.value),
      ['Defect', 'ChangeRequest'],
    );
    assert.equal(offered.subType.required, true);
    assert.deepEqual(offered[cf(customFields[0])], {
      key: cf(customFields[0]),
      label: 'Customer',
      required: true,
      helpText: 'Who asked for it.',
      type: 'string',
    });
    assert.deepEqual(offered[cf(customFields[1])].choices, ['EU', 'US']);
    assert.equal(offered[cf(customFields[2])].type, 'boolean');
    assert.equal(offered[cf(customFields[3])].type, 'datetime');
    assert.equal(offered[cf(customFields[4])].type, 'datetime');
    assert.equal(offered[cf(customFields[5])].type, 'number');
    assert.equal(offered[cf(customFields[6])].type, 'text');
    assert.deepEqual(offered[cf(customFields[7])].choices, ['Email', 'Chat']);
    assert.equal(offered.customFields, undefined);
  });

  it('offers no sub-type for a ticket type that takes none', async () => {
    cleoBoard()
      .get('/teams/eng/custom-fields')
      .query({ ticketType: 'Investigation' })
      .reply(200, { items: [], nextCursor: null });
    const offered = byKey(await fields('creates', 'create_ticket', { team: 'eng', ticketType: 'Investigation' }));
    assert.equal(offered.subType, undefined);
  });

  it('offers custom field ids and values when the team is not known yet', async () => {
    const offered = byKey(await fields('creates', 'create_ticket', {}));
    assert.equal(offered.customFields.dict, true);
    assert.equal(offered.subType.required, false);
    assert.equal(offered.subType.choices.length, 9);
  });

  it('offers custom field ids and values when Cleo Board does not know the team', async () => {
    cleoBoard()
      .get('/teams/%7B%7B123__team%7D%7D/custom-fields')
      .query({ ticketType: 'Support' })
      .reply(404, { message: 'Nothing in the company has that key or id.' });
    const offered = byKey(await fields('creates', 'create_ticket', { team: '{{123__team}}', ticketType: 'Support' }));
    assert.equal(offered.customFields.dict, true);
  });

  it('picks the team, assignees and ticket type from lists', async () => {
    const offered = byKey(await fields('creates', 'create_ticket', {}));
    assert.equal(offered.team.dynamic, 'team_list.value.label');
    assert.equal(offered.assigneeIds.dynamic, 'person_list.id.label');
    assert.equal(offered.assigneeIds.list, true);
    assert.deepEqual(
      offered.ticketType.choices.map(c => [c.value, c.label]),
      [
        ['Investigation', 'Investigation'],
        ['ProductQuality', 'Product quality'],
        ['Feature', 'Feature'],
        ['Technical', 'Technical'],
        ['ActionItem', 'Action item'],
        ['Support', 'Support'],
      ],
    );
  });
});

describe('Update ticket', () => {
  it('sends only the fields filled in, assignees replacing everyone', async () => {
    const answer = ticket({ title: 'Ship it' });
    const sent = expectBody('patch', '/tickets/eng-142', 200, answer);
    const result = await perform('creates', 'update_ticket', {
      ticket: 'eng-142',
      title: 'Ship it',
      summary: '',
      ticketType: 'Technical',
      subType: 'TechDebt',
      assigneeIds: '0199a000-0000-7000-8000-000000000003,0199a000-0000-7000-8000-000000000004',
      customFields: { '0199a000-0000-7000-8000-0000000000c1': 'Acme' },
    });
    assert.deepEqual(result, answer);
    assert.deepEqual(sent, {
      title: 'Ship it',
      ticketType: 'Technical',
      subType: 'TechDebt',
      assigneeIds: ['0199a000-0000-7000-8000-000000000003', '0199a000-0000-7000-8000-000000000004'],
      customFields: [{ fieldId: '0199a000-0000-7000-8000-0000000000c1', value: 'Acme' }],
    });
  });

  it("offers the ticket's custom fields, none required, once its ticket key is typed", async () => {
    cleoBoard().get('/tickets/eng-142').reply(200, ticket({ teamKey: 'eng', ticketType: 'Feature', subType: 'MVP' }));
    cleoBoard()
      .get('/teams/eng/custom-fields')
      .query({ ticketType: 'Feature', subType: 'MVP' })
      .reply(200, { items: customFields.slice(0, 1), nextCursor: null });
    const offered = byKey(await fields('creates', 'update_ticket', { ticket: 'eng-142' }));
    assert.equal(offered[cf(customFields[0])].required, false);
    assert.equal(offered.customFields, undefined);
  });

  it('offers custom field ids and values when the ticket key is mapped', async () => {
    const offered = byKey(await fields('creates', 'update_ticket', {}));
    assert.equal(offered.customFields.dict, true);
  });
});

describe('Move ticket', () => {
  it('moves the ticket to the workflow status and custom status', async () => {
    const answer = ticket({ workflowStatus: 'InProgress', customStatus: 'Review' });
    const sent = expectBody('post', '/tickets/eng-142/move', 200, answer);
    const result = await perform('creates', 'move_ticket', {
      ticket: 'eng-142',
      workflowStatus: 'InProgress',
      customStatus: 'Review',
      discardReason: 'WontDo',
    });
    assert.deepEqual(result, answer);
    assert.deepEqual(sent, { workflowStatus: 'InProgress', customStatus: 'Review' });
  });

  it('sends the discard reason and note for Discarded', async () => {
    const sent = expectBody('post', '/tickets/eng-142/move', 200, ticket({ workflowStatus: 'Discarded' }));
    await perform('creates', 'move_ticket', {
      ticket: 'eng-142',
      workflowStatus: 'Discarded',
      discardReason: 'Duplicate',
      discardNote: 'Same as eng-140.',
    });
    assert.deepEqual(sent, { workflowStatus: 'Discarded', discardReason: 'Duplicate', discardNote: 'Same as eng-140.' });
  });

  it('refuses Discarded with no discard reason before calling', async () => {
    const error = await rejects(perform('creates', 'move_ticket', { ticket: 'eng-142', workflowStatus: 'Discarded' }));
    assert.equal(error.message, 'Pick a discard reason to move a ticket to Discarded.');
  });

  it('offers every workflow status but Transferring, and the discard reason only for Discarded', async () => {
    const offered = byKey(await fields('creates', 'move_ticket', { workflowStatus: 'Discarded' }));
    assert.deepEqual(
      offered.workflowStatus.choices.map(c => c.value),
      ['ColdStorage', 'Triage', 'Backlog', 'Selected', 'InProgress', 'Completed', 'Discarded'],
    );
    assert.equal(offered.discardReason.required, true);
    assert.deepEqual(
      offered.discardReason.choices.map(c => [c.value, c.label]),
      [
        ['WontDo', "Won't do"],
        ['Duplicate', 'Duplicate'],
      ],
    );
    const forBacklog = byKey(await fields('creates', 'move_ticket', { workflowStatus: 'Backlog' }));
    assert.equal(forBacklog.discardReason, undefined);
  });
});

describe('Add comment', () => {
  it('comments in the discussion section, as a reply, and answers with the comment', async () => {
    const comment = require('../lib/samples/comment');
    const sent = expectBody('post', '/tickets/eng-142/comments', 201, comment);
    const result = await perform('creates', 'add_comment', {
      ticket: 'eng-142',
      contentHtml: '<p>Deployed to staging.</p>',
      section: 'RAG',
      replyToCommentId: '0199a000-0000-7000-8000-000000000011',
    });
    assert.deepEqual(result, comment);
    assert.deepEqual(sent, {
      contentHtml: '<p>Deployed to staging.</p>',
      section: 'RAG',
      replyToCommentId: '0199a000-0000-7000-8000-000000000011',
    });
  });

  it('leaves the discussion section to Cleo Board, General, when empty', async () => {
    const sent = expectBody('post', '/tickets/eng-142/comments', 201, require('../lib/samples/comment'));
    await perform('creates', 'add_comment', { ticket: 'eng-142', contentHtml: '<p>Hi</p>', section: '' });
    assert.deepEqual(sent, { contentHtml: '<p>Hi</p>' });
  });
});

describe('Find ticket', () => {
  it('finds the ticket by its ticket key', async () => {
    const answer = ticket();
    cleoBoard().get('/tickets/chk-42').reply(200, answer);
    assert.deepEqual(await perform('searches', 'find_ticket', { ticket: 'chk-42' }), [answer]);
  });

  it('finds nothing, without an error, on 404', async () => {
    cleoBoard().get('/tickets/chk-404').reply(404, { message: 'Nothing in the company has that key or id.' });
    assert.deepEqual(await perform('searches', 'find_ticket', { ticket: 'chk-404' }), []);
  });

  it("shows Cleo Board's message on 403", async () => {
    cleoBoard().get('/tickets/chk-42').reply(403, { message: 'The token does not hold the pmt.read scope.' });
    const error = await rejects(perform('searches', 'find_ticket', { ticket: 'chk-42' }));
    assert.equal(error.message, 'The token does not hold the pmt.read scope.');
  });

  it('asks for a ticket key when none is given', async () => {
    const error = await rejects(perform('searches', 'find_ticket', { ticket: '' }));
    assert.equal(error.message, 'Give a ticket key, such as eng-142, or a ticket id.');
  });
});

describe('Add sub ticket', () => {
  it('adds the sub ticket and answers with it whole', async () => {
    const subTicket = require('../lib/samples/sub-ticket');
    const sent = expectBody('post', '/tickets/eng-142/sub-tickets', 201, subTicket);
    const result = await perform('creates', 'add_sub_ticket', {
      ticket: 'eng-142',
      title: 'Test guest checkout on staging',
      subTicketType: 'Testing',
      description: 'Pay once by card and once by wallet.',
      assigneeIds: ['0199a000-0000-7000-8000-000000000003'],
    });
    assert.deepEqual(result, subTicket);
    assert.deepEqual(sent, {
      title: 'Test guest checkout on staging',
      subTicketType: 'Testing',
      description: 'Pay once by card and once by wallet.',
      assigneeIds: ['0199a000-0000-7000-8000-000000000003'],
    });
  });

  it('leaves the sub ticket type to Cleo Board, Task, when empty, and empty fields out', async () => {
    const sent = expectBody('post', '/tickets/eng-142/sub-tickets', 201, require('../lib/samples/sub-ticket'));
    await perform('creates', 'add_sub_ticket', { ticket: 'eng-142', title: 'Book the room', subTicketType: '', description: '', assigneeIds: [] });
    assert.deepEqual(sent, { title: 'Book the room' });
  });

  it('offers every sub ticket type the contract has but Suggestion, which only agents make', async () => {
    const { openApi } = await contract();
    const offered = App.creates.add_sub_ticket.operation.inputFields.find(f => f.key === 'subTicketType').choices.map(c => c.value);
    assert.deepEqual(offered, openApi.components.schemas.SubTicketType.enum.filter(t => t !== 'Suggestion'));
  });
});

describe('Report repository deployment', () => {
  const reported = require('../lib/samples/repository-deployment');

  it('reports it and answers with it whole', async () => {
    const sent = expectBody('post', '/repository-deployments', 201, reported);
    const result = await perform('creates', 'report_repository_deployment', {
      team: 'chk',
      repository: ' acme/checkout ',
      commit: reported.commit,
      tickets: ['chk-42', 'chk-43'],
      pullRequests: '57, https://github.com/acme/checkout/pull/58',
      environment: 'eu',
      status: 'RolledBack',
      livePercentage: '0',
      title: 'Checkout 1.42.0',
      url: 'https://deploy.example.com/checkout/1.42.0',
      deployedAt: '2026-12-15T09:00:00+01:00',
    });
    assert.deepEqual(result, reported);
    assert.deepEqual(sent, {
      team: 'chk',
      repository: 'acme/checkout',
      commit: reported.commit,
      tickets: ['chk-42', 'chk-43'],
      pullRequests: ['57', 'https://github.com/acme/checkout/pull/58'],
      environment: 'eu',
      status: 'RolledBack',
      livePercentage: 0,
      title: 'Checkout 1.42.0',
      url: 'https://deploy.example.com/checkout/1.42.0',
      deployedAt: '2026-12-15T09:00:00+01:00',
    });
    const { openApi } = await contract();
    const takes = Object.keys(openApi.components.schemas.RepositoryDeploymentCreate.properties);
    assert.deepEqual(Object.keys(sent).sort(), takes.sort(), 'the action fills every field the call takes');
    assert.deepEqual(Object.keys(reported), Object.keys(openApi.components.schemas.RepositoryDeployment.properties));
  });

  it('leaves empty fields to Cleo Board: production, Success, 100 and now', async () => {
    const sent = expectBody('post', '/repository-deployments', 201, reported);
    await perform('creates', 'report_repository_deployment', {
      team: 'chk', repository: '', commit: ' ', tickets: ['chk-42'], pullRequests: [], environment: '', status: '', livePercentage: '', title: '', url: '', deployedAt: '',
    });
    assert.deepEqual(sent, { team: 'chk', tickets: ['chk-42'] });
  });

  it('refuses a live percentage that is not a whole number from 0 to 100', async () => {
    for (const livePercentage of ['half', '12.5', -1, 101]) {
      const error = await rejects(perform('creates', 'report_repository_deployment', { tickets: ['chk-42'], livePercentage }));
      assert.equal(error.message, 'Give the live percentage as a whole number from 0 to 100.');
    }
  });

  it("shows Cleo Board's message when it names nothing deployed", async () => {
    const message = 'It names no commit, pull request or ticket, so it moves nothing.';
    cleoBoard().post('/repository-deployments').reply(400, { message });
    const error = await rejects(perform('creates', 'report_repository_deployment', { team: 'chk' }));
    assert.equal(error.message, message);
  });

  it('offers every status the contract has', async () => {
    const { openApi } = await contract();
    const offered = App.creates.report_repository_deployment.operation.inputFields.find(f => f.key === 'status').choices.map(c => c.value);
    assert.deepEqual(offered, openApi.components.schemas.RepositoryDeploymentStatus.enum);
  });
});

describe('Find ticket by text', () => {
  it('finds tickets holding the text, in the order Cleo Board answers', async () => {
    const newest = ticket({ key: 'chk-9' });
    const older = ticket({ key: 'chk-2' });
    cleoBoard().get('/tickets').query({ search: 'guest checkout', limit: 25, team: 'chk' }).reply(200, { items: [newest, older], nextCursor: 'more' });
    const found = await perform('searches', 'find_ticket_by_text', { text: ' guest checkout ', team: 'chk' });
    assert.deepEqual(found.map(t => t.key), ['chk-9', 'chk-2']);
  });

  it('finds nothing, without an error, when no ticket holds it', async () => {
    cleoBoard().get('/tickets').query({ search: 'nothing', limit: 25 }).reply(200, { items: [], nextCursor: null });
    assert.deepEqual(await perform('searches', 'find_ticket_by_text', { text: 'nothing', team: '' }), []);
  });

  it('asks for the text rather than finding every ticket', async () => {
    const error = await rejects(perform('searches', 'find_ticket_by_text', { text: ' ' }));
    assert.equal(error.message, 'Give the text to look for.');
  });
});

describe('Find person by email', () => {
  const person = require('../lib/samples/person');

  it('finds the person by the email they sign in with', async () => {
    cleoBoard().get('/people').query({ email: 'ben@acme.test' }).reply(200, { items: [person], nextCursor: null });
    assert.deepEqual(await perform('searches', 'find_person_by_email', { email: ' ben@acme.test ' }), [person]);
  });

  it("shows Cleo Board's message when the connection may not read sign-in emails", async () => {
    const message = 'Finding a person by email needs View accounts in Cleo Board.';
    cleoBoard().get('/people').query({ email: 'ben@acme.test' }).reply(403, { message });
    const error = await rejects(perform('searches', 'find_person_by_email', { email: 'ben@acme.test' }));
    assert.equal(error.message, message);
  });

  it('asks for the email rather than finding everybody', async () => {
    const error = await rejects(perform('searches', 'find_person_by_email', { email: '' }));
    assert.equal(error.message, 'Give the email address the person signs in with.');
  });
});

describe('Find team', () => {
  const team = (key, name) => ({ ...require('../lib/samples/team'), id: `team-${name}`, key, name });

  it('puts the exact key first, then the exact name, from every page', async () => {
    cleoBoard().get('/teams').query({ search: 'ENG', limit: 100 }).reply(200, { items: [team('ceng', 'Core engine'), team('e2', 'Eng')], nextCursor: 'two' });
    cleoBoard().get('/teams').query({ search: 'ENG', limit: 100, cursor: 'two' }).reply(200, { items: [team('eng', 'Platform')], nextCursor: null });
    const found = await perform('searches', 'find_team', { text: 'ENG' });
    assert.deepEqual(found.map(t => t.name), ['Platform', 'Eng', 'Core engine']);
  });

  it('asks for a name or key when none is given', async () => {
    const error = await rejects(perform('searches', 'find_team', {}));
    assert.equal(error.message, "Give the team's name or key.");
  });
});
