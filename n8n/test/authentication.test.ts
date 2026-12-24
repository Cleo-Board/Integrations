// Both ways to connect, through everything the nodes do: every ticket operation, every list, and the trigger's
// switch on, check and switch off. Each call must go through the credential the node's Authentication choice names.
import type {
	IDataObject,
	INodeCredentialDescription,
	INodeProperties,
	INodeTypeDescription,
} from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import packageJson from '../package.json';
import { CleoBoard } from '../nodes/CleoBoard/CleoBoard.node';
import { CleoBoardTrigger } from '../nodes/CleoBoardTrigger/CleoBoardTrigger.node';
import { hasCall } from './support/contract';
import {
	executeContext,
	fakeConnection,
	hookContext,
	loadOptionsContext,
} from './support/contexts';
import {
	comment,
	customFields,
	FakeCleoBoard,
	ids,
	people,
	projects,
	teams,
	ticket,
	webhook,
} from './support/fakeCleoBoard';
import { newSecret } from './support/sign';

const WAYS = [
	['oAuth2', 'cleoBoardOAuth2Api'],
	['accessToken', 'cleoBoardApi'],
] as const;

const N8N_URL = 'https://n8n.test/webhook/abc/webhook';

/** A Cleo Board that answers every call the nodes make. */
function answeringCleoBoard(): FakeCleoBoard {
	const page = (items: unknown[]) => ({ statusCode: 200, body: { items, nextCursor: null } });
	return new FakeCleoBoard()
		.on('GET', '/teams', page(teams))
		.on('GET', '/projects', page(projects))
		.on('GET', '/people', page(people))
		.on('GET', '/teams/{team}/custom-fields', page(customFields))
		.on('POST', '/tickets', { statusCode: 201, body: ticket() })
		.on('GET', '/tickets/{ticket}', { statusCode: 200, body: ticket() })
		.on('PATCH', '/tickets/{ticket}', { statusCode: 200, body: ticket() })
		.on('POST', '/tickets/{ticket}/move', { statusCode: 200, body: ticket() })
		.on('POST', '/tickets/{ticket}/comments', { statusCode: 201, body: comment() })
		.on('POST', '/webhooks', {
			statusCode: 201,
			body: { ...webhook({ url: N8N_URL }), signingSecret: newSecret() },
		})
		.on('GET', '/webhooks/{webhookId}', { statusCode: 200, body: webhook({ url: N8N_URL }) })
		.on('DELETE', '/webhooks/{webhookId}', { statusCode: 204 });
}

function expectEveryCallThrough(cleo: FakeCleoBoard, credentialType: string) {
	expect(cleo.calls.length).toBeGreaterThan(0);
	for (const call of cleo.calls) {
		expect(call.credentialType, `${call.method} ${call.template}`).toBe(credentialType);
		expect(hasCall(call.method, call.template)).toBe(true);
	}
}

describe.each([
	['Cleo Board', new CleoBoard().description],
	['Cleo Board Trigger', new CleoBoardTrigger().description],
])('the %s node', (_, description: INodeTypeDescription) => {
	it('starts with the Authentication choice, signing in with Cleo Board by default', () => {
		const [first] = description.properties as INodeProperties[];
		expect(first.name).toBe('authentication');
		expect(first.default).toBe('oAuth2');
		expect(first.options?.map((o) => ('value' in o ? o.value : undefined))).toEqual([
			'oAuth2',
			'accessToken',
		]);
	});

	it('shows each credential only for its own Authentication choice', () => {
		const credentials = description.credentials as INodeCredentialDescription[];
		expect(
			credentials.map((c) => [c.name, c.required, c.displayOptions?.show?.authentication]),
		).toEqual([
			['cleoBoardOAuth2Api', true, ['oAuth2']],
			['cleoBoardApi', true, ['accessToken']],
		]);
	});
});

it('lists both credentials in the package for n8n to load', () => {
	expect(packageJson.n8n.credentials).toEqual([
		'dist/credentials/CleoBoardApi.credentials.js',
		'dist/credentials/CleoBoardOAuth2Api.credentials.js',
	]);
});

describe.each(WAYS)('connected with %s', (authentication, credentialType) => {
	it('runs every ticket operation through its credential', async () => {
		const cleo = answeringCleoBoard();
		const items: IDataObject[] = [
			{ operation: 'create', team: 'eng', title: 'Export', ticketType: 'Support' },
			{
				operation: 'update',
				ticket: 'eng-142',
				updateFields: { title: 'Export invoices' },
				customFields: {},
			},
			{ operation: 'move', ticket: 'eng-142', workflowStatus: 'Selected', moveOptions: {} },
			{ operation: 'addComment', ticket: 'eng-142', comment: '<p>Hi</p>', commentOptions: {} },
			{ operation: 'find', ticket: 'eng-142' },
		].map((parameters) => ({ authentication, ...parameters }));
		const ctx = executeContext(fakeConnection(cleo), items);

		const [output] = await new CleoBoard().execute.call(ctx);

		expect(output).toHaveLength(5);
		expect(cleo.calls.map((c) => `${c.method} ${c.template}`)).toEqual([
			'POST /tickets',
			'PATCH /tickets/{ticket}',
			'POST /tickets/{ticket}/move',
			'POST /tickets/{ticket}/comments',
			'GET /tickets/{ticket}',
		]);
		expectEveryCallThrough(cleo, credentialType);
		expect(ctx.getCredentials).toHaveBeenCalledWith(credentialType);
	});

	it('fills every list through its credential', async () => {
		const cleo = answeringCleoBoard();
		const action = new CleoBoard().methods.loadOptions;
		const trigger = new CleoBoardTrigger().methods.loadOptions;
		const ctx = loadOptionsContext(fakeConnection(cleo), {
			authentication,
			operation: 'create',
			team: 'eng',
			ticketType: 'Feature',
			subType: 'MVP',
		});
		expect(await action.getTeams.call(ctx)).toHaveLength(2);
		expect(await action.getPeople.call(ctx)).toHaveLength(2);
		expect(await action.getCustomFields.call(ctx)).toHaveLength(2);
		expect(await trigger.getProjects.call(ctx)).toHaveLength(1);
		expectEveryCallThrough(cleo, credentialType);
	});

	it('switches the trigger on, checks it and switches it off through its credential', async () => {
		const cleo = answeringCleoBoard();
		const { checkExists, create, delete: remove } = new CleoBoardTrigger().webhookMethods.default;
		const ctx = hookContext(fakeConnection(cleo), {
			parameters: { authentication, triggerOn: 'newTicket', belongsTo: 'company', options: {} },
			webhookUrl: N8N_URL,
		});

		expect(await create.call(ctx)).toBe(true);
		expect(ctx.staticData.webhookId).toBe(ids.webhook);
		expect(await checkExists.call(ctx)).toBe(true);
		expect(await remove.call(ctx)).toBe(true);
		expect(ctx.staticData).toEqual({});

		expect(cleo.calls.map((c) => `${c.method} ${c.template}`)).toEqual([
			'POST /webhooks',
			'GET /webhooks/{webhookId}',
			'DELETE /webhooks/{webhookId}',
		]);
		expectEveryCallThrough(cleo, credentialType);
	});
});
