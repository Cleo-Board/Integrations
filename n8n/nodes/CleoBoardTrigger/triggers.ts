import type { INodePropertyOptions } from 'n8n-workflow';

import catalog from './events.json';

/** One webhook event from the bundled copy of contract/events.json. */
export interface CatalogEvent {
	name: string;
	family: string;
	label: string;
	description: string;
	publicApi: boolean;
}

/** What the Trigger On parameter offers. */
export interface TriggerChoice {
	/** The parameter value saved in workflows. Never change it. */
	value: string;
	/** The option n8n shows, in title case as n8n names options. */
	name: string;
	/** The trigger's name in Cleo Board's words, for the webhook's name on the company's webhook pages. */
	webhookName: string;
	description: string;
	/** The one webhook event a dedicated trigger asks for. */
	event?: string;
	/** The family whose webhook events a family trigger offers. */
	family?: string;
}

export const EVENTS: CatalogEvent[] = catalog as CatalogEvent[];

/** A family's webhook events that a webhook made through the public API can be sent. */
export function familyEvents(family: string): CatalogEvent[] {
	return EVENTS.filter((event) => event.family === family && event.publicApi);
}

const DEDICATED: TriggerChoice[] = [
	{
		value: 'newTicket',
		name: 'New Ticket',
		webhookName: 'New ticket',
		event: 'ticket.created',
		description: "Starts when a ticket is created on a team's board",
	},
	{
		value: 'ticketStatusChanged',
		name: 'Ticket Workflow Status Changed',
		webhookName: 'Ticket workflow status changed',
		event: 'ticket.status_changed',
		description: 'Starts when a ticket moves to another workflow status',
	},
	{
		value: 'newComment',
		name: 'New Comment',
		webhookName: 'New comment',
		event: 'comment.created',
		description: 'Starts when somebody comments on a ticket, project or decision',
	},
];

const FAMILIES: Array<Omit<TriggerChoice, 'description'> & { family: string; about: string }> = [
	{
		value: 'ticketEvent',
		name: 'Ticket Webhook Event',
		webhookName: 'Ticket webhook event',
		family: 'Tickets',
		about: 'tickets',
	},
	{
		value: 'commentEvent',
		name: 'Comment Webhook Event',
		webhookName: 'Comment webhook event',
		family: 'Comments',
		about: 'comments',
	},
	{
		value: 'projectEvent',
		name: 'Project Webhook Event',
		webhookName: 'Project webhook event',
		family: 'Projects',
		about: 'projects',
	},
	{
		value: 'portfolioEvent',
		name: 'Portfolio Webhook Event',
		webhookName: 'Portfolio webhook event',
		family: 'Portfolios',
		about: 'portfolios',
	},
	{
		value: 'releaseEvent',
		name: 'Release Webhook Event',
		webhookName: 'Release webhook event',
		family: 'Releases',
		about: 'releases',
	},
	{
		value: 'decisionEvent',
		name: 'Decision Webhook Event',
		webhookName: 'Decision webhook event',
		family: 'Decisions',
		about: 'decisions',
	},
	{
		value: 'approvalEvent',
		name: 'Approval Webhook Event',
		webhookName: 'Approval webhook event',
		family: 'Approvals',
		about: 'approvals',
	},
	{
		value: 'workExchangeEvent',
		name: 'Work Exchange Webhook Event',
		webhookName: 'Work Exchange webhook event',
		family: 'Work exchange',
		about: 'Work Exchange',
	},
	{
		value: 'dependencyEvent',
		name: 'Dependency Webhook Event',
		webhookName: 'Dependency webhook event',
		family: 'Dependencies',
		about: 'dependencies',
	},
	{
		value: 'productEvent',
		name: 'Product Webhook Event',
		webhookName: 'Product webhook event',
		family: 'Products',
		about: 'products',
	},
];

/** The 3 dedicated triggers, then the 10 family triggers, as docs/design.md lists them. */
export const TRIGGERS: TriggerChoice[] = [
	...DEDICATED,
	...FAMILIES.map(({ about, ...choice }) => {
		const first = familyEvents(choice.family)[0];
		const example = first === undefined ? '' : `, such as ${lowerFirst(first.label)}`;
		return {
			...choice,
			description: `Starts when a webhook event about ${about} happens${example}`,
		};
	}),
];

export const FAMILY_TRIGGERS: TriggerChoice[] = TRIGGERS.filter((t) => t.family !== undefined);

export function triggerFor(value: string): TriggerChoice | undefined {
	return TRIGGERS.find((t) => t.value === value);
}

export function triggerOptions(): INodePropertyOptions[] {
	return TRIGGERS.map((t) => ({ name: t.name, value: t.value, description: t.description }));
}

export function eventOptions(family: string): INodePropertyOptions[] {
	return familyEvents(family).map((event) => ({
		name: event.label,
		value: event.name,
		description: event.description,
	}));
}

function lowerFirst(label: string): string {
	return label.charAt(0).toLowerCase() + label.slice(1);
}
