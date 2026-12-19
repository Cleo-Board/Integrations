// Runs against a real Cleo Board only when CLEOBOARD_ADDRESS and CLEOBOARD_TOKEN are set (vitest.config.mjs hands
// them in). It reads, and makes and deletes one webhook. With CLEOBOARD_TEAM set too, it also creates a ticket on that
// team, changes it, comments on it and discards it as Won't do.
import type { IDataObject, IHttpRequestOptions } from 'n8n-workflow';
import { describe, expect, inject, it } from 'vitest';

import { CleoBoard } from '../nodes/CleoBoard/CleoBoard.node';
import { cleoBoardRequest } from '../nodes/CleoBoard/shared/transport';
import { CleoBoardTrigger } from '../nodes/CleoBoardTrigger/CleoBoardTrigger.node';
import {
	type Connection,
	executeContext,
	hookContext,
	loadOptionsContext,
} from './support/contexts';
import { n8nThrows, thrownByN8n } from './support/fakeCleoBoard';

declare module 'vitest' {
	export interface ProvidedContext {
		cleoboardAddress: string;
		cleoboardToken: string;
		cleoboardTeam: string;
	}
}

const address = inject('cleoboardAddress');
const token = inject('cleoboardToken');
const team = inject('cleoboardTeam');

/** The live test connects with a personal access token: signing in with Cleo Board needs a browser. */
const BY_TOKEN: IDataObject = { authentication: 'accessToken' };

function liveConnection(): Connection {
	return {
		address,
		token,
		transport: async (_type: string, options: IHttpRequestOptions) => {
			const url = new URL(options.url);
			for (const [key, value] of Object.entries(options.qs ?? {})) {
				if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
			}
			const headers: Record<string, string> = {
				...(options.headers as Record<string, string>),
				Authorization: `Bearer ${token}`,
			};
			if (options.body !== undefined) headers['Content-Type'] = 'application/json';
			const response = await fetch(url, {
				method: options.method ?? 'GET',
				headers,
				body: options.body === undefined ? undefined : JSON.stringify(options.body),
			});
			const text = await response.text();
			let body: unknown = text;
			try {
				body = text === '' ? '' : JSON.parse(text);
			} catch {
				body = text;
			}
			const reply = {
				statusCode: response.status,
				headers: Object.fromEntries(response.headers),
				body,
			};
			// As n8n does, throw the statuses the call does not ask to have answered.
			if (n8nThrows(options, reply.statusCode)) throw thrownByN8n(reply);
			return reply;
		},
	};
}

describe.skipIf(address === '' || token === '')(
	'against a real Cleo Board',
	{ timeout: 60_000 },
	() => {
		const connection = liveConnection();

		it('tests the connection with GET /me', async () => {
			const { body } = await cleoBoardRequest.call(
				hookContext(connection, { parameters: BY_TOKEN }),
				{
					method: 'GET',
					path: '/me',
				},
			);
			expect(typeof body.companyName).toBe('string');
			expect(typeof body.name).toBe('string');
		});

		it('lists teams, projects and people', async () => {
			const cleoBoard = new CleoBoard();
			const trigger = new CleoBoardTrigger();
			const ctx = loadOptionsContext(connection, BY_TOKEN);
			const teams = await cleoBoard.methods.loadOptions.getTeams.call(ctx);
			const people = await cleoBoard.methods.loadOptions.getPeople.call(ctx);
			const projects = await trigger.methods.loadOptions.getProjects.call(ctx);
			expect(teams.length).toBeGreaterThan(0);
			expect(people.length).toBeGreaterThan(0);
			expect(Array.isArray(projects)).toBe(true);
		});

		it('makes, finds and deletes a webhook', async () => {
			const { checkExists, create, delete: remove } = new CleoBoardTrigger().webhookMethods.default;
			const webhookUrl = 'https://example.com/n8n-nodes-cleoboard-live-test';
			const parameters: IDataObject =
				team === ''
					? { ...BY_TOKEN, triggerOn: 'newTicket', belongsTo: 'company', options: {} }
					: { ...BY_TOKEN, triggerOn: 'newTicket', belongsTo: 'team', team, options: {} };
			const ctx = hookContext(connection, { parameters, webhookUrl });

			expect(await create.call(ctx)).toBe(true);
			const id = ctx.staticData.webhookId as string;
			expect(String(ctx.staticData.signingSecret)).toMatch(/^whsec_/);
			try {
				expect(await checkExists.call(ctx)).toBe(true);
			} finally {
				expect(await remove.call(ctx)).toBe(true);
			}
			ctx.staticData.webhookId = id;
			expect(await checkExists.call(ctx)).toBe(false);
			expect(
				await remove.call(
					hookContext(connection, { parameters: BY_TOKEN, staticData: { webhookId: id } }),
				),
			).toBe(true);
		});

		it('answers no items for a ticket that does not exist', async () => {
			const [output] = await new CleoBoard().execute.call(
				executeContext(connection, [
					{ ...BY_TOKEN, operation: 'find', ticket: 'no-such-team-999999' },
				]),
			);
			expect(output).toEqual([]);
		});

		it.skipIf(team === '')(
			'creates, changes, comments on, finds and discards a ticket',
			async () => {
				const cleoBoard = new CleoBoard();
				const runOne = async (parameters: IDataObject) =>
					(
						await cleoBoard.execute.call(
							executeContext(connection, [{ ...BY_TOKEN, ...parameters }]),
						)
					)[0][0].json;

				const created = await runOne({
					operation: 'create',
					team,
					title: 'n8n live test ticket, safe to discard',
					ticketType: 'Investigation',
					additionalFields: { summary: 'Made by the n8n node tests.' },
					customFields: {},
				});
				const key = String(created.key);
				expect(created.workflowStatus).toBe('Triage');

				const updated = await runOne({
					operation: 'update',
					ticket: key,
					updateFields: { summary: 'Changed by the n8n node tests.' },
					customFields: {},
				});
				expect(updated.summary).toBe('Changed by the n8n node tests.');

				const comment = await runOne({
					operation: 'addComment',
					ticket: key,
					comment: '<p>A comment from the n8n node tests.</p>',
					commentOptions: {},
				});
				expect(comment.section).toBe('General');

				const found = await runOne({ operation: 'find', ticket: key });
				expect(found.id).toBe(created.id);

				const moved = await runOne({
					operation: 'move',
					ticket: key,
					workflowStatus: 'Discarded',
					discardReason: 'WontDo',
					moveOptions: { discardNote: 'Made by the n8n node tests.' },
				});
				expect(moved.workflowStatus).toBe('Discarded');
			},
		);
	},
);
