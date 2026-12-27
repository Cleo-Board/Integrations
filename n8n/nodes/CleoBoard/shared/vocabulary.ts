import type { INodePropertyOptions } from 'n8n-workflow';

// The values Cleo Board's public API takes, with the names n8n shows. n8n shows option names in title case.

export const TICKET_TYPES: INodePropertyOptions[] = [
	{ name: 'Investigation', value: 'Investigation' },
	{ name: 'Product Quality', value: 'ProductQuality' },
	{ name: 'Feature', value: 'Feature' },
	{ name: 'Technical', value: 'Technical' },
	{ name: 'Action Item', value: 'ActionItem' },
	{ name: 'Support', value: 'Support' },
];

/** The sub-types of each ticket type that has them. The other ticket types take none. */
export const SUB_TYPES: Record<string, INodePropertyOptions[]> = {
	ProductQuality: [
		{ name: 'Defect', value: 'Defect' },
		{ name: 'Change Request', value: 'ChangeRequest' },
	],
	Feature: [
		{ name: 'POC', value: 'POC' },
		{ name: 'MVP', value: 'MVP' },
		{ name: 'Improvement', value: 'Improvement' },
	],
	Technical: [
		{ name: 'Tech Other', value: 'TechOther' },
		{ name: 'Tech Foundations', value: 'TechFoundations' },
		{ name: 'Tech Debt', value: 'TechDebt' },
		{ name: 'Tech Investment', value: 'TechInvestment' },
	],
};

/** Every sub-type, for Update ticket, where the ticket type may not change. */
export const ALL_SUB_TYPES: INodePropertyOptions[] = Object.values(SUB_TYPES).flat();

/** Every sub ticket type a person can pick. Suggestion is made by agents only, so it is never offered. */
export const SUB_TICKET_TYPES: INodePropertyOptions[] = [
	{ name: 'Bug', value: 'Bug' },
	{ name: 'Collaboration', value: 'Collaboration' },
	{ name: 'Development', value: 'Development' },
	{ name: 'Documentation', value: 'Documentation' },
	{ name: 'Investigation', value: 'Investigation' },
	{ name: 'Review', value: 'Review' },
	{ name: 'Solution Design', value: 'SolutionDesign' },
	{ name: 'Task', value: 'Task' },
	{ name: 'Testing', value: 'Testing' },
];

/** The workflow statuses a ticket can be moved to. Transferring is set by a ticket transfer, so it is never offered. */
export const WORKFLOW_STATUSES: INodePropertyOptions[] = [
	{ name: 'Cold Storage', value: 'ColdStorage' },
	{ name: 'Triage', value: 'Triage' },
	{ name: 'Backlog', value: 'Backlog' },
	{ name: 'Selected', value: 'Selected' },
	{ name: 'In Progress', value: 'InProgress' },
	{ name: 'Completed', value: 'Completed' },
	{ name: 'Discarded', value: 'Discarded' },
];

/** How a repository deployment went. */
export const REPOSITORY_DEPLOYMENT_STATUSES: INodePropertyOptions[] = [
	{ name: 'Success', value: 'Success' },
	{ name: 'Failure', value: 'Failure' },
	{ name: 'Rolled Back', value: 'RolledBack' },
];

export const DISCARD_REASONS: INodePropertyOptions[] = [
	{ name: "Won't Do", value: 'WontDo' },
	{ name: 'Duplicate', value: 'Duplicate' },
];
