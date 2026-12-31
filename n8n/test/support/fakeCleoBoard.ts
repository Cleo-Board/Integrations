// A Cleo Board that answers only the calls the contract publishes, with bodies shaped as the contract describes. Every
// call the package makes is recorded with the route it matched and the credential it used, so the tests can check
// all three. It also plays n8n's part around it: which statuses throw, and for OAuth2 the refresh after a 401.
import type { IDataObject, IHttpRequestOptions, INode } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

export const ADDRESS = 'https://cleo.test';
export const TOKEN = 'pmt_pat_test';

export const SIGN_IN_CREDENTIAL = 'cleoBoardOAuth2Api';
export const TOKEN_CREDENTIAL = 'cleoBoardApi';

export interface RecordedCall {
	method: string;
	template: string;
	path: string;
	params: Record<string, string>;
	qs: IDataObject;
	body: unknown;
	headers: IDataObject;
	credentialType: string;
	options: IHttpRequestOptions;
}

export interface Reply {
	statusCode: number;
	body?: unknown;
	headers?: IDataObject;
}

type Handler = (call: RecordedCall) => Reply;

interface Route {
	method: string;
	template: string;
	pattern: RegExp;
	names: string[];
}

/** Every call the package may make, as the contract names it. */
export const ROUTES: Array<{ method: string; template: string }> = [
	{ method: 'GET', template: '/me' },
	{ method: 'GET', template: '/teams' },
	{ method: 'GET', template: '/projects' },
	{ method: 'GET', template: '/people' },
	{ method: 'GET', template: '/teams/{team}/custom-fields' },
	{ method: 'GET', template: '/tickets' },
	{ method: 'POST', template: '/tickets' },
	{ method: 'GET', template: '/tickets/{ticket}' },
	{ method: 'PATCH', template: '/tickets/{ticket}' },
	{ method: 'POST', template: '/tickets/{ticket}/move' },
	{ method: 'POST', template: '/tickets/{ticket}/comments' },
	{ method: 'POST', template: '/tickets/{ticket}/sub-tickets' },
	{ method: 'POST', template: '/repository-deployments' },
	{ method: 'POST', template: '/webhooks' },
	{ method: 'GET', template: '/webhooks/{webhookId}' },
	{ method: 'DELETE', template: '/webhooks/{webhookId}' },
];

/** What every call must ask n8n for: the full response, with every status but 401 answered rather than thrown. */
export const EXPECTED_STATUS_HANDLING = { ignore: true, except: [401] };

const fakeNode: INode = {
	id: 'node-1',
	name: 'Cleo Board',
	type: 'n8n-nodes-cleoboard.cleoBoard',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

/** Named so n8n's NodeApiError reads it as an axios error, as it does a refused call in n8n. */
class AxiosError extends Error {
	constructor(readonly response: { status: number; headers: IDataObject; data: unknown }) {
		super(`Request failed with status code ${response.status}`);
	}
}

/** As n8n's OAuth2 client throws a refused token call: the mapped text, with Cleo Board's answer as body. */
class AuthError extends Error {
	readonly code = 'EAUTH';

	constructor(
		message: string,
		readonly body: IDataObject,
	) {
		super(message);
	}
}

/** What n8n throws for a call whose status it does not ignore: the axios error wrapped in a NodeApiError. */
export function thrownByN8n(reply: Reply): NodeApiError {
	return new NodeApiError(
		fakeNode,
		new AxiosError({
			status: reply.statusCode,
			headers: reply.headers ?? {},
			data: reply.body ?? '',
		}) as unknown as Error & { [key: string]: never },
	);
}

/** Whether n8n would throw this status instead of answering it, given the call's ignoreHttpStatusErrors. */
export function n8nThrows(options: IHttpRequestOptions, statusCode: number): boolean {
	const ignore = options.ignoreHttpStatusErrors;
	if (ignore === true) return false;
	if (typeof ignore === 'object' && ignore !== null) return ignore.except.includes(statusCode);
	return statusCode >= 400;
}

function compile(method: string, template: string): Route {
	const names: string[] = [];
	const source = template.replace(/\{([^}]+)\}/g, (_, name: string) => {
		names.push(name);
		return '([^/]+)';
	});
	return { method, template, pattern: new RegExp(`^${source}$`), names };
}

export class FakeCleoBoard {
	readonly calls: RecordedCall[] = [];

	/** How n8n's refresh of an OAuth2 token goes after a 401: renewed, or refused as invalid_grant. */
	refresh: 'renewed' | 'invalid_grant' = 'renewed';

	/** How many times n8n refreshed an OAuth2 token. */
	refreshes = 0;

	private readonly routes = ROUTES.map((r) => compile(r.method, r.template));

	private readonly handlers = new Map<string, Handler[]>();

	/** Answers a route with the handler, once per call in order, the last one for every call after. */
	on(method: string, template: string, ...handlers: Array<Handler | Reply>): this {
		this.handlers.set(
			`${method} ${template}`,
			handlers.map((h) => (typeof h === 'function' ? h : () => h)),
		);
		return this;
	}

	/**
	 * What n8n's httpRequestWithAuthentication does with the call: answers every status the call ignores, and throws
	 * the rest. For OAuth2 it first refreshes the token after a 401 and sends the call once more, as n8n does.
	 */
	handle(credentialType: string, options: IHttpRequestOptions): Reply {
		if (credentialType !== SIGN_IN_CREDENTIAL && credentialType !== TOKEN_CREDENTIAL) {
			throw new Error(`Unexpected credential ${credentialType}`);
		}
		if (
			options.returnFullResponse !== true ||
			JSON.stringify(options.ignoreHttpStatusErrors) !== JSON.stringify(EXPECTED_STATUS_HANDLING)
		) {
			throw new Error('Calls must ask for the full response, with every status but 401 answered.');
		}
		let reply = this.answer(credentialType, options);
		if (
			n8nThrows(options, reply.statusCode) &&
			credentialType === SIGN_IN_CREDENTIAL &&
			reply.statusCode === 401
		) {
			this.refreshes++;
			if (this.refresh === 'invalid_grant') {
				const refused = new AuthError(
					'The provided authorization grant (e.g., authorization code, resource owner credentials) or refresh token is invalid, expired, revoked, does not match the redirection URI used in the authorization request, or was issued to another client.',
					{ error: 'invalid_grant' },
				);
				throw new NodeApiError(fakeNode, refused as unknown as Error & { [key: string]: never });
			}
			reply = this.answer(credentialType, options);
		}
		if (n8nThrows(options, reply.statusCode)) throw thrownByN8n(reply);
		return reply;
	}

	callsTo(method: string, template: string): RecordedCall[] {
		return this.calls.filter((c) => c.method === method && c.template === template);
	}

	private answer(credentialType: string, options: IHttpRequestOptions): Reply {
		const url = new URL(options.url);
		if (`${url.protocol}//${url.host}` !== ADDRESS || !url.pathname.startsWith('/api/public/v1/')) {
			throw new Error(`Unexpected address ${options.url}`);
		}
		const path = url.pathname.slice('/api/public/v1'.length);
		const method = (options.method ?? 'GET').toUpperCase();
		const route = this.routes.find((r) => r.method === method && r.pattern.test(path));
		if (route === undefined)
			throw new Error(`The fake Cleo Board has no route for ${method} ${path}`);
		const match = route.pattern.exec(path) as RegExpExecArray;
		const params = Object.fromEntries(
			route.names.map((name, i) => [name, decodeURIComponent(match[i + 1])]),
		);
		const call: RecordedCall = {
			method,
			template: route.template,
			path,
			params,
			qs: { ...Object.fromEntries(url.searchParams), ...(options.qs ?? {}) },
			body: options.body,
			headers: (options.headers ?? {}) as IDataObject,
			credentialType,
			options,
		};
		this.calls.push(call);

		const key = `${method} ${route.template}`;
		const handlers = this.handlers.get(key);
		if (handlers === undefined || handlers.length === 0)
			throw new Error(`No answer set up for ${key}`);
		const done = this.calls.filter((c) => `${c.method} ${c.template}` === key).length;
		const handler = handlers[Math.min(done - 1, handlers.length - 1)];
		const reply = handler(call);
		return { statusCode: reply.statusCode, headers: reply.headers ?? {}, body: reply.body ?? '' };
	}
}

export const ids = {
	company: '0b8f5a8e-3c55-4d0e-9a51-6f4f0d0c0001',
	person: '0b8f5a8e-3c55-4d0e-9a51-6f4f0d0c0002',
	otherPerson: '0b8f5a8e-3c55-4d0e-9a51-6f4f0d0c0003',
	team: '0b8f5a8e-3c55-4d0e-9a51-6f4f0d0c0004',
	projectTeam: '0b8f5a8e-3c55-4d0e-9a51-6f4f0d0c0005',
	project: '0b8f5a8e-3c55-4d0e-9a51-6f4f0d0c0006',
	phase: '0b8f5a8e-3c55-4d0e-9a51-6f4f0d0c0007',
	ticket: '0b8f5a8e-3c55-4d0e-9a51-6f4f0d0c0008',
	comment: '0b8f5a8e-3c55-4d0e-9a51-6f4f0d0c0009',
	field: '0b8f5a8e-3c55-4d0e-9a51-6f4f0d0c0010',
	requiredField: '0b8f5a8e-3c55-4d0e-9a51-6f4f0d0c0011',
	webhook: '0b8f5a8e-3c55-4d0e-9a51-6f4f0d0c0012',
	repositoryDeployment: '0b8f5a8e-3c55-4d0e-9a51-6f4f0d0c0013',
};

export const caller = {
	companyId: ids.company,
	companyName: 'Amazoom',
	personId: ids.person,
	agentId: null,
	appInstallId: null,
	name: 'Ada Lovelace',
	via: 'n8n',
	scopes: ['pmt.read', 'pmt.write', 'pmt.webhooks'],
};

export const teams = [
	{
		id: ids.team,
		key: 'eng',
		name: 'Engineering',
		summary: 'Builds the product.',
		isProjectTeam: false,
	},
	{ id: ids.projectTeam, key: null, name: 'Checkout rebuild', summary: '', isProjectTeam: true },
];

export const projects = [
	{
		id: ids.project,
		key: 'checkout-rebuild',
		name: 'Checkout rebuild',
		summary: '',
		startDate: '2026-11-02',
		endDate: null,
		phases: [{ id: ids.phase, name: 'Discovery' }],
	},
];

export const people = [
	{ id: ids.person, alias: 'al', name: 'Ada Lovelace', role: 'Engineer' },
	{ id: ids.otherPerson, alias: 'gh', name: 'Grace Hopper', role: '' },
];

export const customFields = [
	{
		id: ids.field,
		name: 'Customer',
		description: 'Who asked for it.',
		fieldType: 'DropDown',
		options: ['Acme', 'Globex'],
		isRequired: false,
	},
	{
		id: ids.requiredField,
		name: 'Cost centre',
		description: '',
		fieldType: 'Text',
		options: [],
		isRequired: true,
	},
];

export function ticket(overrides: IDataObject = {}): IDataObject {
	return {
		id: ids.ticket,
		key: 'eng-142',
		title: 'Export invoices as CSV',
		summary: 'Finance wants invoices in a spreadsheet.',
		descriptionHtml: '<p>As CSV.</p>',
		ticketType: 'Feature',
		subType: 'MVP',
		teamId: ids.team,
		teamKey: 'eng',
		workflowStatus: 'Triage',
		customStatus: null,
		livePercentage: 0,
		assigneeIds: [ids.person],
		parents: [],
		customFields: [{ fieldId: ids.field, name: 'Customer', value: 'Acme' }],
		createdById: ids.person,
		createdAt: '2026-12-18T09:00:00Z',
		closedById: null,
		closedAt: null,
		updatedAt: '2026-12-18T09:00:00Z',
		url: `${ADDRESS}/tickets/eng-142`,
		...overrides,
	};
}

export function comment(overrides: IDataObject = {}): IDataObject {
	return {
		id: ids.comment,
		ticketId: ids.ticket,
		section: 'General',
		contentHtml: '<p>Shipped to staging.</p>',
		replyToCommentId: null,
		createdById: ids.person,
		via: 'n8n',
		createdAt: '2026-12-18T10:00:00Z',
		editedAt: null,
		isRemoved: false,
		...overrides,
	};
}

export function repositoryDeployment(overrides: IDataObject = {}): IDataObject {
	return {
		id: ids.repositoryDeployment,
		teamId: ids.team,
		repository: 'acme/checkout',
		commit: '4f2a9c1d7e6b8a3f5c0d9e8b7a6f5e4d3c2b1a09',
		environment: 'production',
		status: 'Success',
		livePercentage: 100,
		title: 'Checkout 1.42.0',
		url: 'https://deploy.example.com/checkout/1.42.0',
		deployedAt: '2026-12-18T09:00:00Z',
		receivedAt: '2026-12-18T09:00:04Z',
		problem: null,
		ticketKeys: [],
		...overrides,
	};
}

export function webhook(overrides: IDataObject = {}): IDataObject {
	return {
		id: ids.webhook,
		name: 'n8n: New ticket',
		url: 'https://n8n.test/webhook/abc/webhook',
		events: ['ticket.created'],
		belongsTo: { type: 'Company', id: null, name: 'Amazoom' },
		includeDescription: false,
		includeCommentText: false,
		schemaVersion: 1,
		isEnabled: true,
		createdAtUtc: '2026-12-18T09:00:00Z',
		...overrides,
	};
}

export function refusal(message: string, errorCode?: string): IDataObject {
	return errorCode === undefined ? { message } : { message, errorCode };
}
