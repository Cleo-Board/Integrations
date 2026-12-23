import type { INodeProperties } from 'n8n-workflow';

import {
	ALL_SUB_TYPES,
	DISCARD_REASONS,
	SUB_TICKET_TYPES,
	SUB_TYPES,
	TICKET_TYPES,
	WORKFLOW_STATUSES,
} from './shared/vocabulary';

const ticket = { resource: ['ticket'] };

export const ticketOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: ticket },
		options: [
			{
				name: 'Add Comment',
				value: 'addComment',
				description: 'Comment on a ticket',
				action: 'Add a comment to a ticket',
			},
			{
				name: 'Add Sub Ticket',
				value: 'addSubTicket',
				description: 'Add a sub ticket to a ticket',
				action: 'Add a sub ticket to a ticket',
			},
			{
				name: 'Create',
				value: 'create',
				description: "Create a ticket in a team's Triage",
				action: 'Create a ticket',
			},
			{
				name: 'Find',
				value: 'find',
				description: 'Find a ticket by its ticket key or ID',
				action: 'Find a ticket',
			},
			{
				name: 'Find by Text',
				value: 'findByText',
				description:
					'Find tickets by words in their title, summary or ticket key, the last changed first',
				action: 'Find tickets by text',
			},
			{
				name: 'Move',
				value: 'move',
				description: 'Move a ticket to another workflow status',
				action: 'Move a ticket',
			},
			{
				name: 'Update',
				value: 'update',
				description:
					"Change a ticket's title, summary, description, ticket type, assignees or custom fields",
				action: 'Update a ticket',
			},
		],
		default: 'create',
	},
];

const subTypeFields: INodeProperties[] = Object.entries(SUB_TYPES).map(([ticketType, options]) => ({
	displayName: 'Sub-Type',
	name: 'subType',
	type: 'options',
	required: true,
	options,
	default: String(options[0].value),
	displayOptions: { show: { ...ticket, operation: ['create'], ticketType: [ticketType] } },
	description: 'The kind of work within the ticket type',
}));

export const ticketFields: INodeProperties[] = [
	// Every operation but Create and Find by Text names the ticket.
	{
		displayName: 'Ticket Key',
		name: 'ticket',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'eng-142',
		displayOptions: {
			show: { ...ticket, operation: ['addComment', 'addSubTicket', 'find', 'move', 'update'] },
		},
		description: "The ticket key, such as eng-142, or the ticket's ID",
	},

	// Create
	{
		displayName: 'Team Name or ID',
		name: 'team',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getTeams' },
		required: true,
		default: '',
		displayOptions: { show: { ...ticket, operation: ['create'] } },
		description:
			'The team that will own the ticket, by its key or ID. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
	},
	{
		displayName: 'Title',
		name: 'title',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { ...ticket, operation: ['create'] } },
		description: 'What the ticket delivers, in a few words',
	},
	{
		displayName: 'Ticket Type',
		name: 'ticketType',
		type: 'options',
		required: true,
		options: TICKET_TYPES,
		default: 'Investigation',
		displayOptions: { show: { ...ticket, operation: ['create'] } },
		description: 'Why the ticket exists',
	},
	...subTypeFields,
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { ...ticket, operation: ['create'] } },
		options: [
			{
				displayName: 'Assignee Names or IDs',
				name: 'assigneeIds',
				type: 'multiOptions',
				typeOptions: { loadOptionsMethod: 'getPeople' },
				default: [],
				description:
					'The people to assign the ticket to. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Description',
				name: 'descriptionHtml',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				description: 'The description as HTML. Anything unsafe is taken out.',
			},
			{
				displayName: 'Summary',
				name: 'summary',
				type: 'string',
				default: '',
				description: 'A line or two of plain text saying what the ticket is about',
			},
		],
	},

	// Update
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { ...ticket, operation: ['update'] } },
		options: [
			{
				displayName: 'Assignee Names or IDs',
				name: 'assigneeIds',
				type: 'multiOptions',
				typeOptions: { loadOptionsMethod: 'getPeople' },
				default: [],
				description:
					'Everybody the ticket is assigned to from now on. People left out are unassigned, and none unassigns everybody. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Description',
				name: 'descriptionHtml',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				description: 'The description as HTML. Empty clears it.',
			},
			{
				displayName: 'Sub-Type',
				name: 'subType',
				type: 'options',
				options: ALL_SUB_TYPES,
				default: 'Defect',
				description:
					'The kind of work within the ticket type. Product Quality takes Defect or Change Request, Feature takes POC, MVP or Improvement, and Technical takes the Tech ones.',
			},
			{
				displayName: 'Summary',
				name: 'summary',
				type: 'string',
				default: '',
				description: 'Plain text. Empty clears it.',
			},
			{
				displayName: 'Ticket Type',
				name: 'ticketType',
				type: 'options',
				options: TICKET_TYPES,
				default: 'Investigation',
				description:
					'Why the ticket exists. Changing it to Product Quality, Feature or Technical needs a sub-type too.',
			},
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				default: '',
				description: 'What the ticket delivers, in a few words',
			},
		],
	},

	// Create and Update
	{
		displayName: 'Custom Fields',
		name: 'customFields',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Custom Field',
		default: {},
		displayOptions: { show: { ...ticket, operation: ['create', 'update'] } },
		description:
			'Values for the custom fields of the ticket. A Required custom field must have one when the ticket is created.',
		options: [
			{
				displayName: 'Custom Field',
				name: 'field',
				values: [
					{
						displayName: 'Custom Field Name or ID',
						name: 'fieldId',
						type: 'options',
						typeOptions: {
							loadOptionsMethod: 'getCustomFields',
							loadOptionsDependsOn: ['team', 'ticketType', 'subType', 'ticket'],
						},
						required: true,
						default: '',
						description:
							'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
					},
					{
						displayName: 'Value',
						name: 'value',
						type: 'string',
						default: '',
						description:
							'The value as text, written the way its field type is: 12.5, true or false, 2026-12-15, 2026-12-15T08:00:00Z, one of its options, or HTML. Empty clears it.',
					},
				],
			},
		],
	},

	// Move
	{
		displayName: 'Workflow Status',
		name: 'workflowStatus',
		type: 'options',
		required: true,
		options: WORKFLOW_STATUSES,
		default: 'Backlog',
		displayOptions: { show: { ...ticket, operation: ['move'] } },
		description:
			'The workflow status to move the ticket to. A blocked ticket, a full column or an open sub ticket can refuse the move.',
	},
	{
		displayName: 'Discard Reason',
		name: 'discardReason',
		type: 'options',
		required: true,
		options: DISCARD_REASONS,
		default: 'WontDo',
		displayOptions: { show: { ...ticket, operation: ['move'], workflowStatus: ['Discarded'] } },
		description: 'Why the work will not happen',
	},
	{
		displayName: 'Options',
		name: 'moveOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { ...ticket, operation: ['move'] } },
		options: [
			{
				displayName: 'Custom Status',
				name: 'customStatus',
				type: 'string',
				default: '',
				description:
					"One of the team's own columns inside the workflow status, by its label. Left empty, the ticket goes to the first one.",
			},
			{
				displayName: 'Discard Note',
				name: 'discardNote',
				type: 'string',
				default: '',
				description: 'More about why the ticket is discarded, as plain text. Only for Discarded.',
			},
		],
	},

	// Add comment
	{
		displayName: 'Comment',
		name: 'comment',
		type: 'string',
		typeOptions: { rows: 4 },
		required: true,
		default: '',
		displayOptions: { show: { ...ticket, operation: ['addComment'] } },
		description: 'The comment as HTML. Anything unsafe is taken out.',
	},
	{
		displayName: 'Options',
		name: 'commentOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { ...ticket, operation: ['addComment'] } },
		options: [
			{
				displayName: 'Discussion Section',
				name: 'section',
				type: 'string',
				default: '',
				placeholder: 'General',
				description: 'The discussion section to comment in. General when left empty.',
			},
			{
				displayName: 'Reply To Comment ID',
				name: 'replyToCommentId',
				type: 'string',
				default: '',
				description:
					'The ID of the comment to reply to. Left empty, the comment starts a new thread.',
			},
		],
	},

	// Add sub ticket
	{
		displayName: 'Title',
		name: 'subTicketTitle',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { ...ticket, operation: ['addSubTicket'] } },
		description: 'What has to be done, in a few words',
	},
	{
		displayName: 'Sub Ticket Type',
		name: 'subTicketType',
		type: 'options',
		options: SUB_TICKET_TYPES,
		default: 'Task',
		displayOptions: { show: { ...ticket, operation: ['addSubTicket'] } },
		description: 'What kind of small work it is',
	},
	{
		displayName: 'Additional Fields',
		name: 'subTicketFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { ...ticket, operation: ['addSubTicket'] } },
		options: [
			{
				displayName: 'Assignee Names or IDs',
				name: 'assigneeIds',
				type: 'multiOptions',
				typeOptions: { loadOptionsMethod: 'getPeople' },
				default: [],
				description:
					'The people to assign the sub ticket to. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Description',
				name: 'description',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				description: 'More about the work',
			},
		],
	},

	// Find by text
	{
		displayName: 'Text',
		name: 'text',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { ...ticket, operation: ['findByText'] } },
		description:
			'The title, summary or ticket key must hold this text as it is written here. Capitals do not matter.',
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		displayOptions: { show: { ...ticket, operation: ['findByText'] } },
		description: 'Max number of results to return',
	},
	{
		displayName: 'Options',
		name: 'findOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { ...ticket, operation: ['findByText'] } },
		options: [
			{
				displayName: 'Team Name or ID',
				name: 'team',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getTeams' },
				default: '',
				description:
					'Look only at the tickets of this team, by its key or ID. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
		],
	},
];
