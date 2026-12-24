import type {
	IDataObject,
	IHookFunctions,
	INodeProperties,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { getProjects, getTeams } from '../CleoBoard/shared/listOptions';
import { cleoBoardRequest, segment } from '../CleoBoard/shared/transport';
import { verifySignature } from './signature';
import {
	eventOptions,
	FAMILY_TRIGGERS,
	familyEvents,
	triggerFor,
	triggerOptions,
	type TriggerChoice,
} from './triggers';

/** The platform's name at the start of every webhook this node makes, such as "n8n: New ticket". */
export const PLATFORM = 'n8n';

const eventProperties: INodeProperties[] = FAMILY_TRIGGERS.map((trigger) => ({
	displayName: 'Webhook Events',
	name: 'events',
	type: 'multiOptions',
	required: true,
	options: eventOptions(trigger.family as string),
	default: [...familyEvents(trigger.family as string).map((event) => event.name)],
	displayOptions: { show: { triggerOn: [trigger.value] } },
	description: 'The webhook events that start the workflow',
}));

export class CleoBoardTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Cleo Board Trigger',
		name: 'cleoBoardTrigger',
		icon: { light: 'file:../../icons/cleoboard.svg', dark: 'file:../../icons/cleoboard.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["triggerOn"]}}',
		description: 'Starts the workflow when Cleo Board sends a webhook event',
		defaults: {
			name: 'Cleo Board Trigger',
		},
		inputs: [],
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
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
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
				displayName: 'Trigger On',
				name: 'triggerOn',
				type: 'options',
				required: true,
				noDataExpression: true,
				options: triggerOptions(),
				default: 'newTicket',
			},
			...eventProperties,
			{
				displayName: 'Belongs To',
				name: 'belongsTo',
				type: 'options',
				required: true,
				noDataExpression: true,
				options: [
					{
						name: 'Company',
						value: 'company',
						description:
							'Webhook events about the whole company. Needs Manage webhooks in Cleo Board.',
					},
					{
						name: 'Team',
						value: 'team',
						description: 'Webhook events about one team. Needs the right to edit the team.',
					},
					{
						name: 'Project',
						value: 'project',
						description: 'Webhook events about one project. Needs the right to edit the project.',
					},
					{
						name: 'Org Unit',
						value: 'orgUnit',
						description:
							'Webhook events about one org unit and those below it. Needs the right to edit the org unit.',
					},
				],
				default: 'company',
				description:
					'What the webhook belongs to, so it is sent only webhook events about it. Making one for the company needs Manage webhooks in Cleo Board, and one for a team, project or org unit needs the right to edit it.',
			},
			{
				displayName: 'Team Name or ID',
				name: 'team',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getTeams' },
				required: true,
				default: '',
				displayOptions: { show: { belongsTo: ['team'] } },
				description:
					'The team the webhook belongs to, by its key or ID. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Project Name or ID',
				name: 'project',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getProjects' },
				required: true,
				default: '',
				displayOptions: { show: { belongsTo: ['project'] } },
				description:
					'The project the webhook belongs to. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Org Unit Alias',
				name: 'orgUnit',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'platform',
				displayOptions: { show: { belongsTo: ['orgUnit'] } },
				description: "The org unit's alias, as its page address in Cleo Board shows it",
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Include Comment Text',
						name: 'includeCommentText',
						type: 'boolean',
						default: false,
						description: "Whether webhook events carry a comment's text",
					},
					{
						displayName: 'Include Ticket Descriptions',
						name: 'includeDescription',
						type: 'boolean',
						default: false,
						description:
							"Whether webhook events carry a ticket's description. Leave it off to send less out of the company.",
					},
				],
			},
		],
	};

	methods = {
		loadOptions: {
			getTeams,
			getProjects,
		},
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const webhookData = this.getWorkflowStaticData('node');
				if (typeof webhookData.webhookId !== 'string') return false;

				const { statusCode, body } = await cleoBoardRequest.call(
					this,
					{ method: 'GET', path: `/webhooks/${segment(webhookData.webhookId)}` },
					true,
				);
				if (statusCode === 404) {
					// Deleted in Cleo Board, or deleted by Cleo Board when the token was revoked.
					forget(webhookData);
					return false;
				}
				if (body.url !== this.getNodeWebhookUrl('default')) {
					// It sends to this node's other address (test or production), so leave it be and make another.
					forget(webhookData);
					return false;
				}
				return true;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const trigger = chosenTrigger(this);
				const options = this.getNodeParameter('options', {}) as IDataObject;
				const body: IDataObject = {
					url: this.getNodeWebhookUrl('default'),
					events: chosenEvents(this, trigger),
					name: `${PLATFORM}: ${trigger.webhookName}`,
					...belongsTo(this),
					includeDescription: options.includeDescription === true,
					includeCommentText: options.includeCommentText === true,
				};

				const { body: created } = await cleoBoardRequest.call(this, {
					method: 'POST',
					path: '/webhooks',
					body,
				});
				if (typeof created.id !== 'string' || typeof created.signingSecret !== 'string') {
					throw new NodeOperationError(
						this.getNode(),
						'Cleo Board made the webhook but did not answer with its id and signing secret.',
					);
				}

				const webhookData = this.getWorkflowStaticData('node');
				webhookData.webhookId = created.id;
				webhookData.signingSecret = created.signingSecret;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const webhookData = this.getWorkflowStaticData('node');
				if (typeof webhookData.webhookId === 'string') {
					// A 404 is success: Cleo Board deletes these webhooks itself when the token is revoked, when its
					// person is removed, and when a webhook event is answered 410 Gone.
					await cleoBoardRequest.call(
						this,
						{ method: 'DELETE', path: `/webhooks/${segment(webhookData.webhookId)}` },
						true,
					);
				}
				forget(webhookData);
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const webhookData = this.getWorkflowStaticData('node');
		const request = this.getRequestObject();
		if (request.rawBody === undefined && typeof request.readRawBody === 'function') {
			await request.readRawBody();
		}

		const headers = this.getHeaderData();
		const verdict = verifySignature({
			secret: webhookData.signingSecret,
			id: headers['webhook-id'],
			timestamp: headers['webhook-timestamp'],
			signature: headers['webhook-signature'],
			rawBody: request.rawBody,
			nowSeconds: Math.floor(Date.now() / 1000),
		});
		if (!verdict.ok) {
			this.getResponseObject().status(401).json({ message: verdict.reason });
			return { noWebhookResponse: true };
		}

		const body = this.getBodyData();
		if (body.type === 'ping') {
			// The Send test button on the company's webhook pages, not a webhook event.
			return {};
		}
		return { workflowData: [this.helpers.returnJsonArray(body)] };
	}
}

function chosenTrigger(context: IHookFunctions): TriggerChoice {
	const value = context.getNodeParameter('triggerOn') as string;
	const trigger = triggerFor(value);
	if (trigger === undefined) {
		throw new NodeOperationError(context.getNode(), `There is no trigger called ${value}.`);
	}
	return trigger;
}

function chosenEvents(context: IHookFunctions, trigger: TriggerChoice): string[] {
	if (trigger.event !== undefined) return [trigger.event];
	const events = context.getNodeParameter('events', []) as string[];
	if (!Array.isArray(events) || events.length === 0) {
		throw new NodeOperationError(context.getNode(), 'Pick at least one webhook event.');
	}
	return events;
}

/** The one thing the webhook belongs to: the team, project or org unit, or nothing for the whole company. */
function belongsTo(context: IHookFunctions): IDataObject {
	const owner = context.getNodeParameter('belongsTo', 'company') as string;
	if (owner === 'company') return {};
	const value = String(context.getNodeParameter(owner, '') ?? '').trim();
	if (value === '') {
		const what = owner === 'orgUnit' ? "the org unit's alias" : `the ${owner}`;
		throw new NodeOperationError(context.getNode(), `Choose ${what} the webhook belongs to.`);
	}
	return { [owner]: value };
}

function forget(webhookData: IDataObject): void {
	delete webhookData.webhookId;
	delete webhookData.signingSecret;
}
