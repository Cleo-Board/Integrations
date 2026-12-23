import type { IDataObject } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { CleoBoard } from '../nodes/CleoBoard/CleoBoard.node';
import { SUB_TICKET_TYPES } from '../nodes/CleoBoard/shared/vocabulary';
import { openApi, problems, requestSchema } from './support/contract';
import { executeContext, fakeConnection, loadOptionsContext } from './support/contexts';
import {
	comment,
	customFields,
	FakeCleoBoard,
	ids,
	people,
	refusal,
	ticket,
} from './support/fakeCleoBoard';

const cleoBoard = new CleoBoard();

async function run(cleo: FakeCleoBoard, ...items: IDataObject[]) {
	return await cleoBoard.execute.call(executeContext(fakeConnection(cleo), items));
}

describe('Create ticket', () => {
	it('creates a ticket with a sub-type, assignees and custom fields, and answers the ticket', async () => {
		const cleo = new FakeCleoBoard().on('POST', '/tickets', { statusCode: 201, body: ticket() });

		const [output] = await run(cleo, {
			operation: 'create',
			team: 'eng',
			title: ' Export invoices as CSV ',
			ticketType: 'Feature',
			subType: 'MVP',
			additionalFields: {
				summary: 'Finance wants invoices in a spreadsheet.',
				descriptionHtml: '<p>As CSV.</p>',
				assigneeIds: [ids.person, ids.otherPerson],
			},
			customFields: {
				field: [
					{ fieldId: ids.field, value: 'Acme' },
					{ fieldId: ids.requiredField, value: 4021 },
				],
			},
		});

		const [call] = cleo.callsTo('POST', '/tickets');
		expect(call.body).toEqual({
			team: 'eng',
			title: 'Export invoices as CSV',
			ticketType: 'Feature',
			subType: 'MVP',
			summary: 'Finance wants invoices in a spreadsheet.',
			descriptionHtml: '<p>As CSV.</p>',
			assigneeIds: [ids.person, ids.otherPerson],
			customFields: [
				{ fieldId: ids.field, value: 'Acme' },
				{ fieldId: ids.requiredField, value: '4021' },
			],
		});
		expect(problems(requestSchema('POST', '/tickets'), call.body)).toEqual([]);
		expect(output).toEqual([{ json: ticket(), pairedItem: { item: 0 } }]);
	});

	it('sends no sub-type for a ticket type that has none, and leaves out empty fields', async () => {
		const cleo = new FakeCleoBoard().on('POST', '/tickets', { statusCode: 201, body: ticket() });
		await run(cleo, {
			operation: 'create',
			team: 'eng',
			title: 'Look into slow exports',
			ticketType: 'Investigation',
			subType: 'MVP',
			additionalFields: { summary: '', assigneeIds: [] },
			customFields: {},
		});
		expect(cleo.calls[0].body).toEqual({
			team: 'eng',
			title: 'Look into slow exports',
			ticketType: 'Investigation',
		});
	});

	it('shows the message Cleo Board sent when it refuses', async () => {
		const message = 'Cost centre is Required on this ticket.';
		const cleo = new FakeCleoBoard().on('POST', '/tickets', {
			statusCode: 400,
			body: refusal(message),
		});
		const error = await run(cleo, {
			operation: 'create',
			team: 'eng',
			title: 'Export',
			ticketType: 'Support',
		}).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(NodeApiError);
		expect((error as NodeApiError).message).toBe(message);
		expect((error as NodeApiError).context.itemIndex).toBe(0);
	});
});

describe('Update ticket', () => {
	it('sends only the fields given, with assignees replacing everyone', async () => {
		const cleo = new FakeCleoBoard().on('PATCH', '/tickets/{ticket}', {
			statusCode: 200,
			body: ticket({ title: 'Export invoices and credit notes' }),
		});
		const [output] = await run(cleo, {
			operation: 'update',
			ticket: 'eng-142',
			updateFields: {
				title: 'Export invoices and credit notes',
				summary: '',
				ticketType: 'ProductQuality',
				subType: 'ChangeRequest',
				assigneeIds: [],
			},
			customFields: { field: [{ fieldId: ids.field, value: '' }] },
		});
		const [call] = cleo.calls;
		expect(call.params).toEqual({ ticket: 'eng-142' });
		expect(call.body).toEqual({
			title: 'Export invoices and credit notes',
			summary: '',
			ticketType: 'ProductQuality',
			subType: 'ChangeRequest',
			assigneeIds: [],
			customFields: [{ fieldId: ids.field, value: '' }],
		});
		expect(problems(requestSchema('PATCH', '/tickets/{ticket}'), call.body)).toEqual([]);
		expect(output[0].json.title).toBe('Export invoices and credit notes');
	});

	it('takes assignees given as text separated by commas', async () => {
		const cleo = new FakeCleoBoard().on('PATCH', '/tickets/{ticket}', {
			statusCode: 200,
			body: ticket(),
		});
		await run(cleo, {
			operation: 'update',
			ticket: 'eng-142',
			updateFields: { assigneeIds: `${ids.person}, ${ids.otherPerson}` },
			customFields: {},
		});
		expect(cleo.calls[0].body).toEqual({ assigneeIds: [ids.person, ids.otherPerson] });
	});

	it('says so before calling when nothing is to change', async () => {
		const cleo = new FakeCleoBoard();
		const error = await run(cleo, {
			operation: 'update',
			ticket: 'eng-142',
			updateFields: {},
			customFields: {},
		}).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect((error as Error).message).toBe('Add at least one field to change.');
		expect(cleo.calls).toHaveLength(0);
	});
});

describe('Move ticket', () => {
	it('moves a ticket to a workflow status and custom status', async () => {
		const cleo = new FakeCleoBoard().on('POST', '/tickets/{ticket}/move', {
			statusCode: 200,
			body: ticket({ workflowStatus: 'InProgress', customStatus: 'Review' }),
		});
		const [output] = await run(cleo, {
			operation: 'move',
			ticket: 'eng-142',
			workflowStatus: 'InProgress',
			discardReason: 'WontDo',
			moveOptions: { customStatus: ' Review ' },
		});
		expect(cleo.calls[0].body).toEqual({ workflowStatus: 'InProgress', customStatus: 'Review' });
		expect(problems(requestSchema('POST', '/tickets/{ticket}/move'), cleo.calls[0].body)).toEqual(
			[],
		);
		expect(output[0].json.workflowStatus).toBe('InProgress');
	});

	it('sends the discard reason and note when discarding', async () => {
		const cleo = new FakeCleoBoard().on('POST', '/tickets/{ticket}/move', {
			statusCode: 200,
			body: ticket({ workflowStatus: 'Discarded' }),
		});
		await run(cleo, {
			operation: 'move',
			ticket: 'eng-142',
			workflowStatus: 'Discarded',
			discardReason: 'Duplicate',
			moveOptions: { discardNote: 'Same as eng-99.' },
		});
		expect(cleo.calls[0].body).toEqual({
			workflowStatus: 'Discarded',
			discardReason: 'Duplicate',
			discardNote: 'Same as eng-99.',
		});
		expect(problems(requestSchema('POST', '/tickets/{ticket}/move'), cleo.calls[0].body)).toEqual(
			[],
		);
	});

	it('shows why Cleo Board refused the move', async () => {
		const message = 'eng-142 is blocked, so it cannot move to In Progress.';
		const cleo = new FakeCleoBoard().on('POST', '/tickets/{ticket}/move', {
			statusCode: 400,
			body: refusal(message),
		});
		await expect(
			run(cleo, {
				operation: 'move',
				ticket: 'eng-142',
				workflowStatus: 'InProgress',
				moveOptions: {},
			}),
		).rejects.toThrow(message);
	});
});

describe('Add comment', () => {
	it('comments in a discussion section as a reply, and answers the comment', async () => {
		const answer = comment({ section: 'RAG', replyToCommentId: ids.comment });
		const cleo = new FakeCleoBoard().on('POST', '/tickets/{ticket}/comments', {
			statusCode: 201,
			body: answer,
		});
		const [output] = await run(cleo, {
			operation: 'addComment',
			ticket: 'eng-142',
			comment: '<p>Shipped to staging.</p>',
			commentOptions: { section: 'RAG', replyToCommentId: ids.comment },
		});
		expect(cleo.calls[0].body).toEqual({
			contentHtml: '<p>Shipped to staging.</p>',
			section: 'RAG',
			replyToCommentId: ids.comment,
		});
		expect(
			problems(requestSchema('POST', '/tickets/{ticket}/comments'), cleo.calls[0].body),
		).toEqual([]);
		expect(output).toEqual([{ json: answer, pairedItem: { item: 0 } }]);
	});

	it('leaves the discussion section to Cleo Board (General) when empty', async () => {
		const cleo = new FakeCleoBoard().on('POST', '/tickets/{ticket}/comments', {
			statusCode: 201,
			body: comment(),
		});
		await run(cleo, {
			operation: 'addComment',
			ticket: 'eng-142',
			comment: '<p>Hi</p>',
			commentOptions: {},
		});
		expect(cleo.calls[0].body).toEqual({ contentHtml: '<p>Hi</p>' });
	});
});

describe('Find ticket', () => {
	it('answers the ticket', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/tickets/{ticket}', {
			statusCode: 200,
			body: ticket(),
		});
		const [output] = await run(cleo, { operation: 'find', ticket: ids.ticket });
		expect(cleo.calls[0].params).toEqual({ ticket: ids.ticket });
		expect(output).toEqual([{ json: ticket(), pairedItem: { item: 0 } }]);
	});

	it('answers no items, not an error, when no ticket has the key', async () => {
		const cleo = new FakeCleoBoard().on(
			'GET',
			'/tickets/{ticket}',
			{ statusCode: 404, body: refusal('Nothing in the company has that key or id.') },
			{ statusCode: 200, body: ticket() },
		);
		const [output] = await run(
			cleo,
			{ operation: 'find', ticket: 'eng-9999' },
			{ operation: 'find', ticket: 'eng-142' },
		);
		expect(output).toEqual([{ json: ticket(), pairedItem: { item: 1 } }]);
	});

	it('puts the ticket key into the path safely', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/tickets/{ticket}', {
			statusCode: 200,
			body: ticket(),
		});
		await run(cleo, { operation: 'find', ticket: 'eng/142?x' });
		expect(cleo.calls[0].path).toBe('/tickets/eng%2F142%3Fx');
		expect(cleo.calls[0].params).toEqual({ ticket: 'eng/142?x' });
	});
});

describe('Add sub ticket', () => {
	const subTicket = {
		id: ids.comment,
		ticketId: ids.ticket,
		title: 'Test on staging',
		description: '',
		subTicketType: 'Testing',
		workflowStatus: 'Selected',
		assigneeIds: [ids.person],
		createdById: ids.person,
		createdAt: '2026-12-15T08:00:00Z',
	};

	it('adds the sub ticket, and answers it', async () => {
		const cleo = new FakeCleoBoard().on('POST', '/tickets/{ticket}/sub-tickets', {
			statusCode: 201,
			body: subTicket,
		});
		const [output] = await run(cleo, {
			operation: 'addSubTicket',
			ticket: 'eng-142',
			subTicketTitle: ' Test on staging ',
			subTicketType: 'Testing',
			subTicketFields: { description: '', assigneeIds: [ids.person] },
		});
		const [call] = cleo.calls;
		expect(call.params).toEqual({ ticket: 'eng-142' });
		expect(call.body).toEqual({
			title: 'Test on staging',
			subTicketType: 'Testing',
			assigneeIds: [ids.person],
		});
		expect(problems(requestSchema('POST', '/tickets/{ticket}/sub-tickets'), call.body)).toEqual([]);
		expect(output).toEqual([{ json: subTicket, pairedItem: { item: 0 } }]);
	});

	it('offers every sub ticket type but Suggestion, which only agents make', () => {
		const schema = openApi.components.schemas.SubTicketType as { enum: string[] };
		expect(SUB_TICKET_TYPES.map((t) => t.value).sort()).toEqual(
			schema.enum.filter((t) => t !== 'Suggestion').sort(),
		);
	});
});

describe('Find by text', () => {
	const page = (keys: string[], nextCursor: string | null) => ({
		statusCode: 200,
		body: { items: keys.map((key) => ticket({ key })), nextCursor },
	});

	it('reads pages up to the limit, and pairs every ticket with its item', async () => {
		const cleo = new FakeCleoBoard().on(
			'GET',
			'/tickets',
			page(['eng-9', 'eng-8'], 'two'),
			page(['eng-7'], 'three'),
		);
		const [output] = await run(cleo, {
			operation: 'findByText',
			text: ' refund ',
			limit: 3,
			findOptions: { team: 'eng' },
		});
		expect(cleo.calls.map((c) => c.qs)).toEqual([
			{ search: 'refund', team: 'eng', limit: 3 },
			{ search: 'refund', team: 'eng', limit: 1, cursor: 'two' },
		]);
		expect(output.map((o) => o.json.key)).toEqual(['eng-9', 'eng-8', 'eng-7']);
		expect(output.map((o) => o.pairedItem)).toEqual([{ item: 0 }, { item: 0 }, { item: 0 }]);
	});

	it('answers no items when no ticket holds the text, and asks for the text when it is empty', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/tickets', page([], null));
		expect(await run(cleo, { operation: 'findByText', text: 'nothing', limit: 50 })).toEqual([[]]);
		await expect(run(cleo, { operation: 'findByText', text: ' ' })).rejects.toThrow(
			'Give the text to look for.',
		);
		expect(cleo.calls).toHaveLength(1);
	});
});

describe('Find a person or a team', () => {
	it('finds the person by the email they sign in with', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/people', {
			statusCode: 200,
			body: { items: [people[0]], nextCursor: null },
		});
		const [output] = await run(cleo, {
			resource: 'person',
			operation: 'findByEmail',
			email: ' ada@acme.test ',
		});
		expect(cleo.calls[0].qs).toEqual({ email: 'ada@acme.test', limit: 100 });
		expect(output.map((o) => o.json)).toEqual([people[0]]);
	});

	it('shows why Cleo Board refused to look up an email', async () => {
		const message = 'Finding a person by email needs View accounts in Cleo Board.';
		const cleo = new FakeCleoBoard().on('GET', '/people', {
			statusCode: 403,
			body: refusal(message),
		});
		const error = await run(cleo, {
			resource: 'person',
			operation: 'findByEmail',
			email: 'ada@acme.test',
		}).catch((e: unknown) => e);
		expect((error as NodeApiError).message).toBe(message);
		expect((error as NodeApiError).context.itemIndex).toBe(0);
	});

	it('puts the team with exactly that key first, then exactly that name', async () => {
		const team = (key: string, name: string) => ({ id: key, key, name, summary: '' });
		const cleo = new FakeCleoBoard().on('GET', '/teams', {
			statusCode: 200,
			body: {
				items: [team('ceng', 'Core engine'), team('e2', 'Eng'), team('eng', 'Platform')],
				nextCursor: null,
			},
		});
		const [output] = await run(cleo, { resource: 'team', operation: 'find', teamText: 'ENG' });
		expect(cleo.calls[0].qs).toEqual({ search: 'ENG', limit: 100 });
		expect(output.map((o) => o.json.name)).toEqual(['Platform', 'Eng', 'Core engine']);
	});
});

describe('several items and failures', () => {
	it('runs each item and pairs every answer with its item', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/tickets/{ticket}', {
			statusCode: 200,
			body: ticket(),
		});
		const [output] = await run(
			cleo,
			{ operation: 'find', ticket: 'eng-1' },
			{ operation: 'find', ticket: 'eng-2' },
		);
		expect(output.map((o) => o.pairedItem)).toEqual([{ item: 0 }, { item: 1 }]);
		expect(cleo.calls.map((c) => c.params.ticket)).toEqual(['eng-1', 'eng-2']);
	});

	it('carries on with the error as data when the node is set to continue on fail', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/tickets/{ticket}', {
			statusCode: 403,
			body: refusal('You may not read this ticket.'),
		});
		const [output] = await cleoBoard.execute.call(
			executeContext(fakeConnection(cleo), [{ operation: 'find', ticket: 'eng-1' }], {
				continueOnFail: true,
			}),
		);
		expect(output).toEqual([
			{ json: { error: 'You may not read this ticket.' }, pairedItem: { item: 0 } },
		]);
	});

	it.each([
		['accessToken', 'Cleo Board did not accept the token. It may be wrong, revoked or expired.'],
		['oAuth2', 'Cleo Board did not accept the connection. It may have been revoked or expired.'],
	])('says a %s connection was not accepted on a 401', async (authentication, message) => {
		const cleo = new FakeCleoBoard().on('GET', '/tickets/{ticket}', {
			statusCode: 401,
			body: refusal('No.'),
		});
		await expect(run(cleo, { authentication, operation: 'find', ticket: 'eng-1' })).rejects.toThrow(
			message,
		);
	});
});

describe('the action lists', () => {
	it('lists people by name and alias, valued by id', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/people', {
			statusCode: 200,
			body: { items: people, nextCursor: null },
		});
		const options = await cleoBoard.methods.loadOptions.getPeople.call(
			loadOptionsContext(fakeConnection(cleo), {}),
		);
		expect(options).toEqual([
			{ name: 'Ada Lovelace (@al)', value: ids.person, description: 'Engineer' },
			{ name: 'Grace Hopper (@gh)', value: ids.otherPerson, description: undefined },
		]);
	});

	it("lists a new ticket's custom fields for its team, ticket type and sub-type", async () => {
		const cleo = new FakeCleoBoard().on('GET', '/teams/{team}/custom-fields', {
			statusCode: 200,
			body: { items: customFields, nextCursor: null },
		});
		const options = await cleoBoard.methods.loadOptions.getCustomFields.call(
			loadOptionsContext(fakeConnection(cleo), {
				operation: 'create',
				team: 'eng',
				ticketType: 'ProductQuality',
				subType: 'Defect',
			}),
		);
		expect(cleo.calls[0].params).toEqual({ team: 'eng' });
		expect(cleo.calls[0].qs).toEqual({ ticketType: 'ProductQuality', subType: 'Defect' });
		expect(options).toEqual([
			{
				name: 'Cost centre (required)',
				value: ids.requiredField,
				description: 'Field type: Text.',
			},
			{
				name: 'Customer',
				value: ids.field,
				description: 'Who asked for it. Field type: DropDown. One of: Acme, Globex.',
			},
		]);
	});

	it('says how to write a value of each field type that has a format', async () => {
		const field = (id: string, name: string, fieldType: string) => ({
			id,
			name,
			description: '',
			fieldType,
			options: [],
			isRequired: false,
		});
		const cleo = new FakeCleoBoard().on('GET', '/teams/{team}/custom-fields', {
			statusCode: 200,
			body: {
				items: [
					field('00000000-0000-4000-8000-0000000000a1', 'Approved', 'Checkbox'),
					field('00000000-0000-4000-8000-0000000000a2', 'Due', 'Date'),
					field('00000000-0000-4000-8000-0000000000a3', 'Hours', 'Number'),
					field('00000000-0000-4000-8000-0000000000a4', 'Starts', 'DateTime'),
				],
				nextCursor: null,
			},
		});
		const options = await cleoBoard.methods.loadOptions.getCustomFields.call(
			loadOptionsContext(fakeConnection(cleo), {
				operation: 'create',
				team: 'eng',
				ticketType: 'Support',
			}),
		);
		expect(options.map((o) => o.description)).toEqual([
			'Field type: Checkbox. Write it as true or false.',
			'Field type: Date. Write it as a date, such as 2026-12-15.',
			'Field type: Number. Write it as a number, such as 12.5.',
			'Field type: DateTime. Write it as a UTC date and time, such as 2026-12-15T08:00:00Z.',
		]);
		expect(cleo.calls[0].qs).toEqual({ ticketType: 'Support' });
	});

	it("lists an existing ticket's custom fields from its team and ticket type", async () => {
		const cleo = new FakeCleoBoard()
			.on('GET', '/tickets/{ticket}', { statusCode: 200, body: ticket() })
			.on('GET', '/teams/{team}/custom-fields', {
				statusCode: 200,
				body: { items: customFields, nextCursor: null },
			});
		await cleoBoard.methods.loadOptions.getCustomFields.call(
			loadOptionsContext(fakeConnection(cleo), {
				operation: 'update',
				ticket: 'eng-142',
				updateFields: {},
			}),
		);
		expect(cleo.calls.map((c) => c.template)).toEqual([
			'/tickets/{ticket}',
			'/teams/{team}/custom-fields',
		]);
		expect(cleo.calls[1].params).toEqual({ team: 'eng' });
		expect(cleo.calls[1].qs).toEqual({ ticketType: 'Feature', subType: 'MVP' });
	});

	it('asks for a ticket key when the ticket is an expression', async () => {
		const cleo = new FakeCleoBoard();
		await expect(
			cleoBoard.methods.loadOptions.getCustomFields.call(
				loadOptionsContext(fakeConnection(cleo), {
					operation: 'update',
					ticket: '={{ $json.key }}',
				}),
			),
		).rejects.toThrow(
			'Type a ticket key first to list its custom fields, or give the custom field id as an expression.',
		);
		expect(cleo.calls).toHaveLength(0);
	});
});
