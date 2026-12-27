import type { INodeProperties } from 'n8n-workflow';

import { REPOSITORY_DEPLOYMENT_STATUSES } from './shared/vocabulary';

// The Repository Deployment resource: telling Cleo Board that a company's own system deployed something.

const repositoryDeployment = { resource: ['repositoryDeployment'] };
const report = { show: { ...repositoryDeployment, operation: ['report'] } };

export const repositoryDeploymentOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: repositoryDeployment },
		options: [
			{
				name: 'Report',
				value: 'report',
				description:
					'Report a deployment your own system made, so the completed tickets in it go live',
				action: 'Report a repository deployment',
			},
		],
		default: 'report',
	},
];

export const repositoryDeploymentFields: INodeProperties[] = [
	{
		displayName: 'Team Name or ID',
		name: 'team',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getTeams' },
		default: '',
		displayOptions: report,
		description:
			'Only this team\'s tickets go live. Left empty, every team\'s do, which needs Manage inbound webhooks in Cleo Board. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
	},
	{
		displayName: 'Tickets',
		name: 'tickets',
		type: 'string',
		default: '',
		placeholder: 'eng-142, eng-143',
		displayOptions: report,
		description:
			'The keys of the tickets it carries, separated by commas, or an expression that gives a list. Up to 200.',
	},
	{
		displayName: 'Repository',
		name: 'repository',
		type: 'string',
		default: '',
		placeholder: 'acme/checkout',
		displayOptions: report,
		description:
			'The connected repository, or its web address. Needed for a commit, and for pull requests given by number.',
	},
	{
		displayName: 'Commit',
		name: 'commit',
		type: 'string',
		default: '',
		displayOptions: report,
		description:
			'The full ID of the deployed commit. The completed tickets whose pull requests it contains go live, when a live rule of the repository counts deployments reported by another system.',
	},
	{
		displayName: 'Pull Requests',
		name: 'pullRequests',
		type: 'string',
		default: '',
		displayOptions: report,
		description:
			'The pull requests it carries, by web address or by number in the repository, separated by commas, or an expression that gives a list. Up to 200.',
	},
	{
		displayName: 'Additional Fields',
		name: 'deploymentFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: report,
		options: [
			{
				displayName: 'Deployed At',
				name: 'deployedAt',
				type: 'dateTime',
				default: '',
				description:
					"When it was deployed, in the workflow's time zone unless it names one. Now when left empty.",
			},
			{
				displayName: 'Environment',
				name: 'environment',
				type: 'string',
				default: '',
				placeholder: 'production',
				description: 'Where it was deployed to. Production when left empty.',
			},
			{
				displayName: 'Live Percentage',
				name: 'livePercentage',
				type: 'number',
				typeOptions: { minValue: 0, maxValue: 100, numberPrecision: 0 },
				default: 100,
				description: 'The share of people it reached, from 0 to 100',
			},
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				options: REPOSITORY_DEPLOYMENT_STATUSES,
				default: 'Success',
				description: 'How it went. A failed one changes no ticket.',
			},
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				default: '',
				description: 'What it is called where it ran, such as a build number',
			},
			{
				displayName: 'Web Address',
				name: 'url',
				type: 'string',
				default: '',
				description: 'Its page where it ran. Kept only when it starts with https.',
			},
		],
	},
];
