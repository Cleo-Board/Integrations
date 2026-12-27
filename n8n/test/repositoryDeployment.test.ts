import type { IDataObject } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { CleoBoard } from '../nodes/CleoBoard/CleoBoard.node';
import { toUtc } from '../nodes/CleoBoard/shared/dates';
import { openApi, problems, requestSchema } from './support/contract';
import { executeContext, fakeConnection } from './support/contexts';
import { FakeCleoBoard, refusal, repositoryDeployment } from './support/fakeCleoBoard';

const cleoBoard = new CleoBoard();
const PATH = '/repository-deployments';
const COMMIT = '4f2a9c1d7e6b8a3f5c0d9e8b7a6f5e4d3c2b1a09';

const accepting = () =>
	new FakeCleoBoard().on('POST', PATH, { statusCode: 201, body: repositoryDeployment() });

async function report(cleo: FakeCleoBoard, parameters: IDataObject, timezone = 'UTC') {
	const item = { resource: 'repositoryDeployment', operation: 'report', ...parameters };
	return await cleoBoard.execute.call(executeContext(fakeConnection(cleo), [item], { timezone }));
}

describe('Report a repository deployment', () => {
	it('sends every field the call takes, and answers the repository deployment', async () => {
		const cleo = accepting();
		const [output] = await report(
			cleo,
			{
				team: 'eng',
				repository: ' acme/checkout ',
				commit: COMMIT,
				tickets: 'eng-142, eng-143',
				pullRequests: [57, 'https://github.com/acme/checkout/pull/58'],
				deploymentFields: {
					environment: 'eu',
					status: 'RolledBack',
					livePercentage: 0,
					title: 'Checkout 1.42.0',
					url: 'https://deploy.example.com/checkout/1.42.0',
					deployedAt: '2026-12-15T08:00:00',
				},
			},
			'Europe/Berlin',
		);
		const [call] = cleo.callsTo('POST', PATH);
		expect(call.body).toEqual({
			team: 'eng',
			repository: 'acme/checkout',
			commit: COMMIT,
			tickets: ['eng-142', 'eng-143'],
			pullRequests: ['57', 'https://github.com/acme/checkout/pull/58'],
			environment: 'eu',
			status: 'RolledBack',
			livePercentage: 0,
			title: 'Checkout 1.42.0',
			url: 'https://deploy.example.com/checkout/1.42.0',
			deployedAt: '2026-12-15T07:00:00.000Z',
		});
		expect(problems(requestSchema('POST', PATH), call.body)).toEqual([]);
		const schema = openApi.components.schemas.RepositoryDeploymentCreate as {
			properties: Record<string, unknown>;
		};
		expect(Object.keys(call.body as IDataObject).sort()).toEqual(
			Object.keys(schema.properties).sort(),
		);
		expect(output).toEqual([{ json: repositoryDeployment(), pairedItem: { item: 0 } }]);
	});

	it('leaves empty fields to Cleo Board: production, Success, 100 and now', async () => {
		const cleo = accepting();
		await report(cleo, {
			team: 'eng',
			repository: '',
			commit: '',
			tickets: ['eng-142'],
			pullRequests: '',
			deploymentFields: { environment: '', title: '', url: '', deployedAt: '' },
		});
		expect(cleo.calls[0].body).toEqual({ team: 'eng', tickets: ['eng-142'] });
	});

	it.each(['half', 12.5, -1, 101])('refuses a live percentage of %s', async (livePercentage) => {
		const cleo = accepting();
		const parameters = { tickets: 'eng-142', deploymentFields: { livePercentage } };
		const error = await report(cleo, parameters).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect((error as Error).message).toBe(
			'Give the live percentage as a whole number from 0 to 100.',
		);
		expect(cleo.calls).toEqual([]);
	});

	it('refuses a time it cannot read', async () => {
		const parameters = { tickets: 'eng-142', deploymentFields: { deployedAt: 'yesterday' } };
		const error = await report(accepting(), parameters).catch((e: unknown) => e);
		expect((error as Error).message).toBe(
			'Give when it was deployed as a date and time, such as 2026-12-15T08:00:00Z.',
		);
	});

	it("shows Cleo Board's message when it names nothing deployed", async () => {
		const message = 'It names no commit, pull request or ticket, so it moves nothing.';
		const cleo = new FakeCleoBoard().on('POST', PATH, { statusCode: 400, body: refusal(message) });
		const error = await report(cleo, { team: 'eng' }).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(NodeApiError);
		expect((error as NodeApiError).message).toBe(message);
	});
});

describe('a date and time as UTC', () => {
	it.each([
		['2026-12-15T08:00:00Z', 'Europe/Berlin', '2026-12-15T08:00:00.000Z'],
		['2026-12-15T08:00:00.000+05:30', 'UTC', '2026-12-15T02:30:00.000Z'],
		['2026-07-15T08:00:00', 'America/New_York', '2026-07-15T12:00:00.000Z'],
		['2026-12-15 08:00:00', 'America/New_York', '2026-12-15T13:00:00.000Z'],
		['2026-12-15', 'Asia/Tokyo', '2026-12-14T15:00:00.000Z'],
		// Either side of Berlin's clocks going forward at 01:00 UTC on 29 March 2026.
		['2026-03-29T01:30:00', 'Europe/Berlin', '2026-03-29T00:30:00.000Z'],
		['2026-03-29T03:30:00', 'Europe/Berlin', '2026-03-29T01:30:00.000Z'],
	])('%s in %s is %s', (value, timeZone, utc) => {
		expect(toUtc(value, timeZone)).toBe(utc);
	});

	it('answers nothing for text that is no date', () => {
		expect(toUtc('yesterday', 'UTC')).toBeUndefined();
	});
});
