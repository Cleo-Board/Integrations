import type { IDataObject, INodeProperties, INodePropertyOptions } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { CleoBoardTrigger } from '../nodes/CleoBoardTrigger/CleoBoardTrigger.node';
import { TRIGGERS } from '../nodes/CleoBoardTrigger/triggers';
import { problems, publicApiEvents, requestSchema } from './support/contract';
import {
	fakeConnection,
	hookContext,
	loadOptionsContext,
	webhookContext,
} from './support/contexts';
import { FakeCleoBoard, ids, projects, refusal, teams, webhook } from './support/fakeCleoBoard';
import { newSecret, sign, signedHeaders } from './support/sign';

const trigger = new CleoBoardTrigger();
const { checkExists, create, delete: remove } = trigger.webhookMethods.default;
const N8N_URL = 'https://n8n.test/webhook/abc/webhook';
const SECRET = newSecret();

function property(name: string, triggerOn?: string): INodeProperties {
	const found = trigger.description.properties.find(
		(p) =>
			p.name === name &&
			(triggerOn === undefined ||
				(p.displayOptions?.show?.triggerOn as string[] | undefined)?.includes(triggerOn)),
	);
	if (found === undefined) throw new Error(`No property ${name}`);
	return found;
}

function created(overrides: IDataObject = {}) {
	return { statusCode: 201, body: { ...webhook(overrides), signingSecret: SECRET } };
}

describe('the Trigger On choices', () => {
	const options = property('triggerOn').options as INodePropertyOptions[];

	it('offers the 3 dedicated triggers and the 10 family triggers of the design', () => {
		expect(options.map((o) => o.name)).toEqual([
			'New Ticket',
			'Ticket Workflow Status Changed',
			'New Comment',
			'Ticket Webhook Event',
			'Comment Webhook Event',
			'Project Webhook Event',
			'Portfolio Webhook Event',
			'Release Webhook Event',
			'Decision Webhook Event',
			'Approval Webhook Event',
			'Work Exchange Webhook Event',
			'Dependency Webhook Event',
			'Product Webhook Event',
		]);
	});

	it('describes each family trigger by its family and first webhook event', () => {
		const described = Object.fromEntries(options.map((o) => [o.value, o.description]));
		expect(described.ticketEvent).toBe(
			'Starts when a webhook event about tickets happens, such as ticket created',
		);
		expect(described.workExchangeEvent).toBe(
			'Starts when a webhook event about Work Exchange happens, such as transfer requested',
		);
		expect(described.decisionEvent).toBe(
			'Starts when a webhook event about decisions happens, such as reply added',
		);
	});

	it("offers each family's webhook events, all picked by default, and leaves out the ticket filter ones", () => {
		for (const choice of TRIGGERS.filter((t) => t.family !== undefined)) {
			const events = property('events', choice.value);
			const offered = (events.options as INodePropertyOptions[]).map((o) => o.value);
			const family = publicApiEvents(choice.family).map((e: { name: string }) => e.name);
			expect(offered).toEqual(family);
			expect(events.default).toEqual(family);
			expect(events.required).toBe(true);
		}
		const tickets = (property('events', 'ticketEvent').options as INodePropertyOptions[]).map(
			(o) => o.value,
		);
		expect(tickets).not.toContain('ticket.entered_filter');
		expect(tickets).not.toContain('ticket.left_filter');
	});
});

describe('switching the trigger on', () => {
	it('makes a webhook for New ticket and keeps its id and signing secret', async () => {
		const cleo = new FakeCleoBoard().on('POST', '/webhooks', created());
		const ctx = hookContext(fakeConnection(cleo), {
			parameters: { triggerOn: 'newTicket', belongsTo: 'company', options: {} },
			webhookUrl: N8N_URL,
		});

		await expect(create.call(ctx)).resolves.toBe(true);

		const [call] = cleo.callsTo('POST', '/webhooks');
		expect(call.body).toEqual({
			url: N8N_URL,
			events: ['ticket.created'],
			name: 'n8n: New ticket',
			includeDescription: false,
			includeCommentText: false,
		});
		expect(problems(requestSchema('POST', '/webhooks'), call.body)).toEqual([]);
		expect(ctx.staticData).toEqual({ webhookId: ids.webhook, signingSecret: SECRET });
	});

	it.each([
		['ticketStatusChanged', ['ticket.status_changed'], 'n8n: Ticket workflow status changed'],
		['newComment', ['comment.created'], 'n8n: New comment'],
	])('asks for the one webhook event of %s', async (triggerOn, events, name) => {
		const cleo = new FakeCleoBoard().on('POST', '/webhooks', created());
		await create.call(
			hookContext(fakeConnection(cleo), {
				parameters: { triggerOn, belongsTo: 'company', options: {} },
			}),
		);
		expect(cleo.calls[0].body).toMatchObject({ events, name });
	});

	it('sends the picked webhook events of a family trigger, the team and both switches', async () => {
		const cleo = new FakeCleoBoard().on('POST', '/webhooks', created());
		const ctx = hookContext(fakeConnection(cleo), {
			parameters: {
				triggerOn: 'releaseEvent',
				events: ['release.go_no_go_recorded', 'release.status_changed'],
				belongsTo: 'team',
				team: 'eng',
				options: { includeDescription: true, includeCommentText: true },
			},
		});
		await create.call(ctx);
		const body = cleo.calls[0].body;
		expect(body).toEqual({
			url: N8N_URL,
			events: ['release.go_no_go_recorded', 'release.status_changed'],
			name: 'n8n: Release webhook event',
			team: 'eng',
			includeDescription: true,
			includeCommentText: true,
		});
		expect(problems(requestSchema('POST', '/webhooks'), body)).toEqual([]);
	});

	it.each([
		['project', { project: ids.project }],
		['orgUnit', { orgUnit: 'platform' }],
	])('makes it belong to a %s', async (belongsTo, owner) => {
		const cleo = new FakeCleoBoard().on('POST', '/webhooks', created());
		await create.call(
			hookContext(fakeConnection(cleo), {
				parameters: {
					triggerOn: 'projectEvent',
					events: ['project.created'],
					belongsTo,
					...owner,
					options: {},
				},
			}),
		);
		const body = cleo.calls[0].body as IDataObject;
		expect(body).toMatchObject(owner);
		expect(['team', 'project', 'orgUnit'].filter((k) => k in body)).toEqual(Object.keys(owner));
	});

	it('says so before calling when no webhook event is picked', async () => {
		const cleo = new FakeCleoBoard();
		const error = await create
			.call(
				hookContext(fakeConnection(cleo), {
					parameters: { triggerOn: 'ticketEvent', events: [], belongsTo: 'company', options: {} },
				}),
			)
			.catch((e: unknown) => e);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect((error as Error).message).toBe('Pick at least one webhook event.');
		expect(cleo.calls).toHaveLength(0);
	});

	it('says so before calling when the team it belongs to is missing', async () => {
		const cleo = new FakeCleoBoard();
		const error = await create
			.call(
				hookContext(fakeConnection(cleo), {
					parameters: { triggerOn: 'newTicket', belongsTo: 'team', team: ' ', options: {} },
				}),
			)
			.catch((e: unknown) => e);
		expect((error as Error).message).toBe('Choose the team the webhook belongs to.');
		expect(cleo.calls).toHaveLength(0);
	});

	it.each([
		[400, 'This token has made 25 webhooks, the most one token may make.'],
		[403, 'The token does not hold the Webhooks scope.'],
	])('shows the message Cleo Board sent with a %i', async (statusCode, message) => {
		const cleo = new FakeCleoBoard().on('POST', '/webhooks', {
			statusCode,
			body: refusal(message),
		});
		const ctx = hookContext(fakeConnection(cleo), {
			parameters: { triggerOn: 'newTicket', belongsTo: 'company', options: {} },
		});
		const error = await create.call(ctx).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(NodeApiError);
		expect((error as Error).message).toBe(message);
		expect(ctx.staticData).toEqual({});
	});
});

describe('checking the webhook exists', () => {
	it('answers false without calling when it has made none', async () => {
		const cleo = new FakeCleoBoard();
		const ctx = hookContext(fakeConnection(cleo), { parameters: {} });
		await expect(checkExists.call(ctx)).resolves.toBe(false);
		expect(cleo.calls).toHaveLength(0);
	});

	it('answers true when Cleo Board still has it, sending to this address', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/webhooks/{webhookId}', {
			statusCode: 200,
			body: webhook(),
		});
		const ctx = hookContext(fakeConnection(cleo), {
			parameters: {},
			staticData: { webhookId: ids.webhook, signingSecret: 'whsec_x' },
			webhookUrl: N8N_URL,
		});
		await expect(checkExists.call(ctx)).resolves.toBe(true);
		expect(cleo.calls[0].params).toEqual({ webhookId: ids.webhook });
		expect(ctx.staticData.webhookId).toBe(ids.webhook);
	});

	it('answers false and forgets it when Cleo Board answers 404', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/webhooks/{webhookId}', {
			statusCode: 404,
			body: refusal('Nothing in the company has that key or id.'),
		});
		const ctx = hookContext(fakeConnection(cleo), {
			parameters: {},
			staticData: { webhookId: ids.webhook, signingSecret: 'whsec_x' },
		});
		await expect(checkExists.call(ctx)).resolves.toBe(false);
		expect(ctx.staticData).toEqual({});
	});

	it("answers false when it sends to this node's other address", async () => {
		const cleo = new FakeCleoBoard().on('GET', '/webhooks/{webhookId}', {
			statusCode: 200,
			body: webhook({ url: 'https://n8n.test/webhook-test/abc/webhook' }),
		});
		const ctx = hookContext(fakeConnection(cleo), {
			parameters: {},
			staticData: { webhookId: ids.webhook, signingSecret: 'whsec_x' },
			webhookUrl: N8N_URL,
		});
		await expect(checkExists.call(ctx)).resolves.toBe(false);
		expect(cleo.callsTo('DELETE', '/webhooks/{webhookId}')).toHaveLength(0);
	});
});

describe('switching the trigger off', () => {
	it('deletes the webhook and forgets it', async () => {
		const cleo = new FakeCleoBoard().on('DELETE', '/webhooks/{webhookId}', { statusCode: 204 });
		const ctx = hookContext(fakeConnection(cleo), {
			parameters: {},
			staticData: { webhookId: ids.webhook, signingSecret: 'whsec_x' },
		});
		await expect(remove.call(ctx)).resolves.toBe(true);
		expect(cleo.calls[0].params).toEqual({ webhookId: ids.webhook });
		expect(ctx.staticData).toEqual({});
	});

	it('takes a 404 as success', async () => {
		const cleo = new FakeCleoBoard().on('DELETE', '/webhooks/{webhookId}', {
			statusCode: 404,
			body: refusal('This token made no webhook with that id.'),
		});
		const ctx = hookContext(fakeConnection(cleo), {
			parameters: {},
			staticData: { webhookId: ids.webhook, signingSecret: 'whsec_x' },
		});
		await expect(remove.call(ctx)).resolves.toBe(true);
		expect(ctx.staticData).toEqual({});
	});

	it('calls nothing when it made no webhook', async () => {
		const cleo = new FakeCleoBoard();
		await expect(remove.call(hookContext(fakeConnection(cleo), { parameters: {} }))).resolves.toBe(
			true,
		);
		expect(cleo.calls).toHaveLength(0);
	});

	it('shows any other refusal and keeps the webhook to try again', async () => {
		const cleo = new FakeCleoBoard().on('DELETE', '/webhooks/{webhookId}', {
			statusCode: 403,
			body: refusal('The company switched the public API off.'),
		});
		const ctx = hookContext(fakeConnection(cleo), {
			parameters: {},
			staticData: { webhookId: ids.webhook, signingSecret: 'whsec_x' },
		});
		await expect(remove.call(ctx)).rejects.toThrow('The company switched the public API off.');
		expect(ctx.staticData.webhookId).toBe(ids.webhook);
	});
});

describe('receiving a webhook event', () => {
	const secret = newSecret();
	const event = {
		id: 'evt_01JFQ8',
		type: 'ticket.created',
		schemaVersion: 1,
		timestamp: '2026-12-19T09:00:00Z',
		companyId: ids.company,
		data: { ticket: { id: ids.ticket, key: 'eng-142', title: 'Export invoices as CSV' } },
	};
	const rawBody = JSON.stringify(event);

	function deliver(
		headers: IDataObject,
		body = rawBody,
		staticData: IDataObject = { webhookId: ids.webhook, signingSecret: secret },
	) {
		return webhookContext(fakeConnection(new FakeCleoBoard()), {
			staticData,
			headers,
			rawBody: body,
		});
	}

	it('passes on the whole body of a correctly signed webhook event', async () => {
		const ctx = deliver(signedHeaders(secret, rawBody));
		const result = await trigger.webhook.call(ctx);
		expect(result.workflowData).toEqual([[{ json: event }]]);
		expect(ctx.response.status).not.toHaveBeenCalled();
	});

	it('reads the raw body when n8n has not read it yet', async () => {
		const ctx = webhookContext(fakeConnection(new FakeCleoBoard()), {
			staticData: { signingSecret: secret },
			headers: signedHeaders(secret, rawBody),
			rawBody,
			lazyRawBody: true,
		});
		const result = await trigger.webhook.call(ctx);
		expect(ctx.request.readRawBody).toHaveBeenCalled();
		expect(result.workflowData).toBeDefined();
	});

	it('accepts the body when any one of several signatures matches', async () => {
		const headers = signedHeaders(secret, rawBody);
		headers['webhook-signature'] = `v1,bm90LXRoaXMtb25l ${headers['webhook-signature']}`;
		const result = await trigger.webhook.call(deliver(headers));
		expect(result.workflowData).toBeDefined();
	});

	it('refuses a bad signature with 401 and starts nothing', async () => {
		const ctx = deliver(signedHeaders(newSecret(), rawBody));
		const result = await trigger.webhook.call(ctx);
		expect(result).toEqual({ noWebhookResponse: true });
		expect(ctx.response.status).toHaveBeenCalledWith(401);
		expect(ctx.response.sent).toEqual({
			message: 'The webhook-signature matches no signature of this body.',
		});
	});

	it('refuses a body changed after signing', async () => {
		const headers = signedHeaders(secret, rawBody);
		const changed = rawBody.replace('eng-142', 'eng-143');
		const ctx = deliver(headers, changed);
		await trigger.webhook.call(ctx);
		expect(ctx.response.statusCode).toBe(401);
	});

	it('refuses a timestamp more than five minutes from now', async () => {
		const old = Math.floor(Date.now() / 1000) - 301;
		const ctx = deliver(signedHeaders(secret, rawBody, old));
		await trigger.webhook.call(ctx);
		expect(ctx.response.statusCode).toBe(401);
		expect(ctx.response.sent).toEqual({
			message: 'The webhook-timestamp is more than five minutes from now.',
		});

		const nearlyOld = Math.floor(Date.now() / 1000) - 240;
		const fine = await trigger.webhook.call(deliver(signedHeaders(secret, rawBody, nearlyOld)));
		expect(fine.workflowData).toBeDefined();
	});

	it('refuses a webhook event with no signature headers', async () => {
		const ctx = deliver({});
		await trigger.webhook.call(ctx);
		expect(ctx.response.statusCode).toBe(401);
	});

	it('refuses everything when it holds no signing secret', async () => {
		const ctx = deliver(signedHeaders(secret, rawBody), rawBody, {});
		await trigger.webhook.call(ctx);
		expect(ctx.response.statusCode).toBe(401);
	});

	it('drops the ping the Send test button sends', async () => {
		const ping = JSON.stringify({ ...event, type: 'ping', data: {} });
		const timestamp = Math.floor(Date.now() / 1000);
		const ctx = deliver(
			{
				'webhook-id': 'msg_ping',
				'webhook-timestamp': String(timestamp),
				'webhook-signature': `v1,${sign(secret, 'msg_ping', timestamp, ping)}`,
			},
			ping,
		);
		const result = await trigger.webhook.call(ctx);
		expect(result).toEqual({});
		expect(ctx.response.status).not.toHaveBeenCalled();
	});
});

describe('the trigger lists', () => {
	it('lists teams by name and key, valued by key or by id when a team has none', async () => {
		const cleo = new FakeCleoBoard().on(
			'GET',
			'/teams',
			{ statusCode: 200, body: { items: [teams[0]], nextCursor: 'next' } },
			{ statusCode: 200, body: { items: [teams[1]], nextCursor: null } },
		);
		const options = await trigger.methods.loadOptions.getTeams.call(
			loadOptionsContext(fakeConnection(cleo), {}),
		);
		expect(options).toEqual([
			{ name: 'Checkout rebuild', value: ids.projectTeam, description: undefined },
			{ name: 'Engineering (eng)', value: 'eng', description: 'Builds the product.' },
		]);
		expect(cleo.calls).toHaveLength(2);
	});

	it('lists projects valued by id', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/projects', {
			statusCode: 200,
			body: { items: projects, nextCursor: null },
		});
		const options = await trigger.methods.loadOptions.getProjects.call(
			loadOptionsContext(fakeConnection(cleo), {}),
		);
		expect(options).toEqual([
			{ name: 'Checkout rebuild (checkout-rebuild)', value: ids.project, description: undefined },
		]);
	});
});
