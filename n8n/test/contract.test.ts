import type { INodePropertyOptions } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { CleoBoardApi } from '../credentials/CleoBoardApi.credentials';
import {
	DISCARD_REASONS,
	REPOSITORY_DEPLOYMENT_STATUSES,
	TICKET_TYPES,
	WORKFLOW_STATUSES,
} from '../nodes/CleoBoard/shared/vocabulary';
import { CleoBoardTrigger } from '../nodes/CleoBoardTrigger/CleoBoardTrigger.node';
import bundledEvents from '../nodes/CleoBoardTrigger/events.json';
import { TRIGGERS } from '../nodes/CleoBoardTrigger/triggers';
import { events, hasCall, openApi, problems, responseSchema, scopesFor } from './support/contract';
import {
	caller,
	comment,
	customFields,
	people,
	projects,
	repositoryDeployment,
	ROUTES,
	teams,
	ticket,
	webhook,
} from './support/fakeCleoBoard';

type CatalogEvent = { name: string; family: string; publicApi: boolean };

describe('the calls the package makes', () => {
	it.each(ROUTES)('$method $template is published by the public API', ({ method, template }) => {
		expect(hasCall(method, template)).toBe(true);
	});

	it('includes the credential test call', () => {
		const test = new CleoBoardApi().test;
		expect(test.request.method).toBe('GET');
		expect(hasCall('GET', test.request.url as string)).toBe(true);
	});

	it('needs the Webhooks scope only for the webhook calls', () => {
		for (const { method, template } of ROUTES) {
			const webhookCall = template.startsWith('/webhooks');
			expect(scopesFor(method, template).includes('pmt.webhooks')).toBe(webhookCall);
		}
	});
});

describe('the webhook events the trigger offers', () => {
	const trigger = new CleoBoardTrigger();
	const offered = [
		...TRIGGERS.flatMap((t) => (t.event === undefined ? [] : [t.event])),
		...trigger.description.properties
			.filter((p) => p.name === 'events')
			.flatMap((p) => (p.options as INodePropertyOptions[]).map((o) => String(o.value))),
	];

	it('offers 13 triggers: 3 dedicated and one per family', () => {
		expect(TRIGGERS).toHaveLength(13);
		const families = [...new Set((events as CatalogEvent[]).map((e) => e.family))];
		expect(TRIGGERS.flatMap((t) => (t.family === undefined ? [] : [t.family])).sort()).toEqual(
			families.sort(),
		);
	});

	it.each(offered.map((name) => [name]))(
		'%s is in contract/events.json with publicApi: true',
		(name) => {
			const event = (events as CatalogEvent[]).find((e) => e.name === name);
			expect(event, `${name} is not in the contract`).toBeDefined();
			expect(event?.publicApi).toBe(true);
		},
	);

	it('offers every webhook event a webhook made through the public API can be sent', () => {
		const publicApi = (events as CatalogEvent[]).filter((e) => e.publicApi).map((e) => e.name);
		expect(new Set(offered)).toEqual(new Set(publicApi));
	});

	it('bundles a copy of contract/events.json that equals it', () => {
		expect(bundledEvents).toEqual(events);
	});
});

describe('the values the package sends', () => {
	const schemas = openApi.components.schemas;
	const values = (options: INodePropertyOptions[]) => options.map((o) => o.value);

	it('names ticket types as the contract does', () => {
		expect(values(TICKET_TYPES)).toEqual(schemas.TicketType.enum);
	});

	it('offers every workflow status but Transferring', () => {
		expect(values(WORKFLOW_STATUSES).sort()).toEqual(
			(schemas.WorkflowStatus.enum as string[]).filter((s) => s !== 'Transferring').sort(),
		);
	});

	it('names discard reasons as the contract does', () => {
		expect(values(DISCARD_REASONS)).toEqual(schemas.DiscardReasonType.enum);
	});

	it('names repository deployment statuses as the contract does', () => {
		expect(values(REPOSITORY_DEPLOYMENT_STATUSES)).toEqual(
			schemas.RepositoryDeploymentStatus.enum,
		);
	});
});

describe("the fake Cleo Board's answers", () => {
	const page = (items: unknown[]) => ({ items, nextCursor: null });

	it.each([
		['GET', '/me', 200, caller],
		['GET', '/teams', 200, page(teams)],
		['GET', '/projects', 200, page(projects)],
		['GET', '/people', 200, page(people)],
		['GET', '/teams/{team}/custom-fields', 200, page(customFields)],
		['POST', '/tickets', 201, ticket()],
		['GET', '/tickets/{ticket}', 200, ticket()],
		['PATCH', '/tickets/{ticket}', 200, ticket()],
		['POST', '/tickets/{ticket}/move', 200, ticket()],
		['POST', '/tickets/{ticket}/comments', 201, comment()],
		['POST', '/repository-deployments', 201, repositoryDeployment()],
		['POST', '/webhooks', 201, { ...webhook(), signingSecret: 'whsec_x' }],
		['GET', '/webhooks/{webhookId}', 200, webhook()],
	])('%s %s %i is shaped as the contract says', (method, template, status, body) => {
		expect(problems(responseSchema(method, template, status), body)).toEqual([]);
	});

	it('answers a refusal shaped as the contract says', () => {
		expect(
			problems(responseSchema('POST', '/tickets', 400), { message: 'No.', errorCode: 'X' }),
		).toEqual([]);
	});
});
