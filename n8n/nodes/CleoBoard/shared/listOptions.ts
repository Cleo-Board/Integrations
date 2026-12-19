import type { IDataObject, ILoadOptionsFunctions, INodePropertyOptions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { cleoBoardList, cleoBoardRequest, segment } from './transport';

const byName = (a: INodePropertyOptions, b: INodePropertyOptions) => a.name.localeCompare(b.name);

/** Teams from GET /teams, shown by name and key. The value is the team's key, or its id when it has none. */
export async function getTeams(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const teams = await cleoBoardList.call(this, '/teams');
	return teams
		.map((team) => {
			const key = typeof team.key === 'string' && team.key !== '' ? team.key : undefined;
			return {
				name: key === undefined ? String(team.name) : `${String(team.name)} (${key})`,
				value: key ?? String(team.id),
				description:
					typeof team.summary === 'string' && team.summary !== '' ? team.summary : undefined,
			};
		})
		.sort(byName);
}

/** Projects from GET /projects. The value is the project's id. */
export async function getProjects(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const projects = await cleoBoardList.call(this, '/projects');
	return projects
		.map((project) => ({
			name:
				typeof project.key === 'string' && project.key !== ''
					? `${String(project.name)} (${project.key})`
					: String(project.name),
			value: String(project.id),
			description:
				typeof project.summary === 'string' && project.summary !== '' ? project.summary : undefined,
		}))
		.sort(byName);
}

/** People from GET /people, shown by name and alias. The value is the person's id, which assignees are named by. */
export async function getPeople(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const people = await cleoBoardList.call(this, '/people');
	return people
		.map((person) => ({
			name:
				typeof person.alias === 'string' && person.alias !== ''
					? `${String(person.name)} (@${person.alias})`
					: String(person.name),
			value: String(person.id),
			description: typeof person.role === 'string' && person.role !== '' ? person.role : undefined,
		}))
		.sort(byName);
}

/**
 * The custom fields a ticket carries, from GET /teams/{team}/custom-fields. Create ticket names the team, ticket type
 * and sub-type itself. Update ticket reads them from the ticket, unless it changes the ticket type.
 */
export async function getCustomFields(
	this: ILoadOptionsFunctions,
): Promise<INodePropertyOptions[]> {
	const operation = this.getCurrentNodeParameter('operation') as string | undefined;
	let team: string;
	let ticketType: string;
	let subType: string | undefined;

	if (operation === 'update') {
		const ticketKey = literal(this.getCurrentNodeParameter('ticket'));
		if (ticketKey === undefined) {
			throw new NodeOperationError(
				this.getNode(),
				'Type a ticket key first to list its custom fields, or give the custom field id as an expression.',
			);
		}
		const { body: ticket } = await cleoBoardRequest.call(this, {
			method: 'GET',
			path: `/tickets/${segment(ticketKey)}`,
		});
		const updateFields = (this.getCurrentNodeParameter('updateFields') ?? {}) as IDataObject;
		team =
			typeof ticket.teamKey === 'string' && ticket.teamKey !== ''
				? ticket.teamKey
				: String(ticket.teamId);
		ticketType = literal(updateFields.ticketType) ?? String(ticket.ticketType);
		subType =
			literal(updateFields.subType) ??
			(typeof ticket.subType === 'string' && literal(updateFields.ticketType) === undefined
				? ticket.subType
				: undefined);
	} else {
		const chosenTeam = literal(this.getCurrentNodeParameter('team'));
		if (chosenTeam === undefined) {
			throw new NodeOperationError(
				this.getNode(),
				'Choose a team first to list its custom fields.',
			);
		}
		team = chosenTeam;
		ticketType = literal(this.getCurrentNodeParameter('ticketType')) ?? 'Investigation';
		subType = literal(this.getCurrentNodeParameter('subType'));
	}

	const qs: IDataObject = { ticketType };
	if (subType !== undefined) qs.subType = subType;
	const { body } = await cleoBoardRequest.call(this, {
		method: 'GET',
		path: `/teams/${segment(team)}/custom-fields`,
		qs,
	});
	const fields = Array.isArray(body.items) ? (body.items as IDataObject[]) : [];
	return fields
		.map((field) => ({
			name: field.isRequired === true ? `${String(field.name)} (required)` : String(field.name),
			value: String(field.id),
			description: describeField(field),
		}))
		.sort(byName);
}

/** How a value of each field type is written, as the contract's CustomField.fieldType says. */
const WRITTEN_AS: Record<string, string> = {
	Number: 'Write it as a number, such as 12.5.',
	Checkbox: 'Write it as true or false.',
	Date: 'Write it as a date, such as 2026-12-15.',
	DateTime: 'Write it as a UTC date and time, such as 2026-12-15T08:00:00Z.',
	Html: 'Write it as HTML.',
};

function describeField(field: IDataObject): string {
	const parts: string[] = [];
	if (typeof field.description === 'string' && field.description !== '')
		parts.push(field.description);
	parts.push(`Field type: ${String(field.fieldType)}.`);
	if (Array.isArray(field.options) && field.options.length > 0) {
		parts.push(`One of: ${(field.options as string[]).join(', ')}.`);
	}
	const writtenAs = WRITTEN_AS[String(field.fieldType)];
	if (writtenAs !== undefined) parts.push(writtenAs);
	return parts.join(' ');
}

/** A parameter's value when it is plain text, or undefined when it is empty or an expression not yet resolved. */
function literal(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const trimmed = value.trim();
	if (trimmed === '' || trimmed.startsWith('=')) return undefined;
	return trimmed;
}
