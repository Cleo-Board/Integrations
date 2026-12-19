import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { getCustomFields, getPeople, getTeams } from './shared/listOptions';
import { cleoBoardRequest, segment } from './shared/transport';
import { ticketFields, ticketOperations } from './TicketDescription';

export class CleoBoard implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Cleo Board',
		name: 'cleoBoard',
		icon: { light: 'file:../../icons/cleoboard.svg', dark: 'file:../../icons/cleoboard.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Create, update, move, comment on and find Cleo Board tickets',
		defaults: {
			name: 'Cleo Board',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'cleoBoardOAuth2Api',
				required: true,
				displayOptions: { show: { authentication: ['oAuth2'] } },
			},
			{
				name: 'cleoBoardApi',
				required: true,
				displayOptions: { show: { authentication: ['accessToken'] } },
			},
		],
		properties: [
			{
				displayName: 'Authentication',
				name: 'authentication',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'OAuth2',
						value: 'oAuth2',
						description: 'Sign in with Cleo Board',
					},
					{
						name: 'Personal Access Token',
						value: 'accessToken',
						description: 'A personal access token made on Connected AI apps in Cleo Board',
					},
				],
				default: 'oAuth2',
			},
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [{ name: 'Ticket', value: 'ticket' }],
				default: 'ticket',
			},
			...ticketOperations,
			...ticketFields,
		],
	};

	methods = {
		loadOptions: {
			getTeams,
			getPeople,
			getCustomFields,
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			try {
				const operation = this.getNodeParameter('operation', itemIndex) as string;
				const answer = await runTicketOperation(this, operation, itemIndex);
				if (answer !== undefined) {
					returnData.push({ json: answer, pairedItem: { item: itemIndex } });
				}
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: (error as Error).message },
						pairedItem: { item: itemIndex },
					});
					continue;
				}
				if (error instanceof NodeApiError) {
					// Hands back the same error, already carrying Cleo Board's message and the item.
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex });
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex });
			}
		}

		return [returnData];
	}
}

/** Runs one operation for one item. Answers what Cleo Board sent, or undefined when Find found no ticket. */
async function runTicketOperation(
	context: IExecuteFunctions,
	operation: string,
	itemIndex: number,
): Promise<IDataObject | undefined> {
	switch (operation) {
		case 'create':
			return await createTicket(context, itemIndex);
		case 'update':
			return await updateTicket(context, itemIndex);
		case 'move':
			return await moveTicket(context, itemIndex);
		case 'addComment':
			return await addComment(context, itemIndex);
		case 'find':
			return await findTicket(context, itemIndex);
		default:
			throw new NodeOperationError(
				context.getNode(),
				`There is no operation called ${operation}.`,
				{
					itemIndex,
				},
			);
	}
}

async function createTicket(context: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const ticketType = context.getNodeParameter('ticketType', itemIndex) as string;
	const body: IDataObject = {
		team: requiredText(context, 'team', 'Choose the team that will own the ticket.', itemIndex),
		title: requiredText(context, 'title', 'Give the ticket a title.', itemIndex),
		ticketType,
	};
	if (['ProductQuality', 'Feature', 'Technical'].includes(ticketType)) {
		body.subType = context.getNodeParameter('subType', itemIndex) as string;
	}

	const additional = context.getNodeParameter('additionalFields', itemIndex, {}) as IDataObject;
	if (hasText(additional.summary)) body.summary = additional.summary;
	if (hasText(additional.descriptionHtml)) body.descriptionHtml = additional.descriptionHtml;
	const assignees = idList(additional.assigneeIds);
	if (assignees !== undefined && assignees.length > 0) body.assigneeIds = assignees;

	const customFields = customFieldValues(context, itemIndex);
	if (customFields.length > 0) body.customFields = customFields;

	const { body: created } = await cleoBoardRequest.call(context, {
		method: 'POST',
		path: '/tickets',
		body,
		itemIndex,
	});
	return created;
}

async function updateTicket(context: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const ticket = ticketParameter(context, itemIndex);
	const fields = context.getNodeParameter('updateFields', itemIndex, {}) as IDataObject;
	const body: IDataObject = {};
	for (const name of ['title', 'summary', 'descriptionHtml', 'ticketType', 'subType']) {
		if (typeof fields[name] === 'string') body[name] = fields[name];
	}
	const assignees = idList(fields.assigneeIds);
	if (assignees !== undefined) body.assigneeIds = assignees;
	const customFields = customFieldValues(context, itemIndex);
	if (customFields.length > 0) body.customFields = customFields;

	if (Object.keys(body).length === 0) {
		throw new NodeOperationError(context.getNode(), 'Add at least one field to change.', {
			itemIndex,
		});
	}

	const { body: updated } = await cleoBoardRequest.call(context, {
		method: 'PATCH',
		path: `/tickets/${segment(ticket)}`,
		body,
		itemIndex,
	});
	return updated;
}

async function moveTicket(context: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const ticket = ticketParameter(context, itemIndex);
	const workflowStatus = context.getNodeParameter('workflowStatus', itemIndex) as string;
	const body: IDataObject = { workflowStatus };
	if (workflowStatus === 'Discarded') {
		body.discardReason = context.getNodeParameter('discardReason', itemIndex) as string;
	}
	const options = context.getNodeParameter('moveOptions', itemIndex, {}) as IDataObject;
	if (hasText(options.customStatus)) body.customStatus = options.customStatus.trim();
	if (hasText(options.discardNote)) body.discardNote = options.discardNote;

	const { body: moved } = await cleoBoardRequest.call(context, {
		method: 'POST',
		path: `/tickets/${segment(ticket)}/move`,
		body,
		itemIndex,
	});
	return moved;
}

async function addComment(context: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const ticket = ticketParameter(context, itemIndex);
	const body: IDataObject = {
		contentHtml: requiredText(context, 'comment', 'Write the comment.', itemIndex),
	};
	const options = context.getNodeParameter('commentOptions', itemIndex, {}) as IDataObject;
	if (hasText(options.section)) body.section = options.section.trim();
	if (hasText(options.replyToCommentId)) body.replyToCommentId = options.replyToCommentId.trim();

	const { body: comment } = await cleoBoardRequest.call(context, {
		method: 'POST',
		path: `/tickets/${segment(ticket)}/comments`,
		body,
		itemIndex,
	});
	return comment;
}

async function findTicket(
	context: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject | undefined> {
	const ticket = ticketParameter(context, itemIndex);
	const { statusCode, body } = await cleoBoardRequest.call(
		context,
		{ method: 'GET', path: `/tickets/${segment(ticket)}`, itemIndex },
		true,
	);
	// No ticket has that key or id: Find answers nothing rather than failing.
	return statusCode === 404 ? undefined : body;
}

function ticketParameter(context: IExecuteFunctions, itemIndex: number): string {
	return requiredText(context, 'ticket', 'Give the ticket key, such as eng-142.', itemIndex);
}

function requiredText(
	context: IExecuteFunctions,
	name: string,
	whenEmpty: string,
	itemIndex: number,
): string {
	const value = context.getNodeParameter(name, itemIndex, '');
	const text = typeof value === 'string' ? value.trim() : String(value ?? '').trim();
	if (text === '') throw new NodeOperationError(context.getNode(), whenEmpty, { itemIndex });
	return text;
}

/** The custom field values to send, always as text, as customFields: [{ fieldId, value }]. */
function customFieldValues(context: IExecuteFunctions, itemIndex: number): IDataObject[] {
	const collection = context.getNodeParameter('customFields', itemIndex, {}) as {
		field?: Array<{ fieldId?: unknown; value?: unknown }>;
	};
	const values: IDataObject[] = [];
	for (const entry of collection.field ?? []) {
		const fieldId = typeof entry.fieldId === 'string' ? entry.fieldId.trim() : '';
		if (fieldId === '') {
			throw new NodeOperationError(context.getNode(), 'Choose the custom field for every value.', {
				itemIndex,
			});
		}
		values.push({
			fieldId,
			value: entry.value === undefined || entry.value === null ? '' : String(entry.value),
		});
	}
	return values;
}

/** A list of ids from a multi-select or an expression: an array, or text separated by commas. */
function idList(value: unknown): string[] | undefined {
	if (value === undefined || value === null) return undefined;
	const raw = Array.isArray(value) ? value : String(value).split(',');
	return raw.map((id) => String(id).trim()).filter((id) => id !== '');
}

function hasText(value: unknown): value is string {
	return typeof value === 'string' && value.trim() !== '';
}
