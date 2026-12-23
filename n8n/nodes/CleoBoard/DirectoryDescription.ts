import type { INodeProperties } from 'n8n-workflow';

// The Person and Team resources: finding who or what to name on a ticket.

const person = { resource: ['person'] };
const team = { resource: ['team'] };

export const directoryOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: person },
		options: [
			{
				name: 'Find by Email',
				value: 'findByEmail',
				description: 'Find the person who signs in to Cleo Board with an email address',
				action: 'Find a person by email',
			},
		],
		default: 'findByEmail',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: team },
		options: [
			{
				name: 'Find',
				value: 'find',
				description: 'Find teams by their name or key, an exact match first',
				action: 'Find a team',
			},
		],
		default: 'find',
	},
];

export const directoryFields: INodeProperties[] = [
	{
		displayName: 'Email',
		name: 'email',
		type: 'string',
		placeholder: 'name@email.com',
		required: true,
		default: '',
		displayOptions: { show: { ...person, operation: ['findByEmail'] } },
		description:
			'The whole email address the person signs in with. The person whose credential this is needs the View accounts permission.',
	},
	{
		displayName: 'Team Name or Key',
		name: 'teamText',
		type: 'string',
		placeholder: 'eng',
		required: true,
		default: '',
		displayOptions: { show: { ...team, operation: ['find'] } },
		description: 'All or part of the name or key. Capitals do not matter.',
	},
];
