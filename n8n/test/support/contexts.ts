// Mocked n8n contexts: just enough of IExecuteFunctions, IHookFunctions, ILoadOptionsFunctions and IWebhookFunctions
// for the nodes, with every HTTP call going to a fake Cleo Board (or, for the live test, to a real one).
import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	INode,
	INodeExecutionData,
	IWebhookFunctions,
} from 'n8n-workflow';
import { vi } from 'vitest';

import { ADDRESS, TOKEN, type FakeCleoBoard, type Reply } from './fakeCleoBoard';

export type Transport = (
	credentialType: string,
	options: IHttpRequestOptions,
) => Reply | Promise<Reply>;

export interface Connection {
	address?: string;
	token?: string;
	transport: Transport;
}

export const node: INode = {
	id: 'node-1',
	name: 'Cleo Board',
	type: 'n8n-nodes-cleoboard.cleoBoard',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

export function fakeConnection(cleo: FakeCleoBoard, address = ADDRESS): Connection {
	return { address, token: TOKEN, transport: (type, options) => cleo.handle(type, options) };
}

function base(connection: Connection) {
	const httpRequestWithAuthentication = vi.fn(async (type: string, options: IHttpRequestOptions) =>
		connection.transport(type, options),
	);
	return {
		getNode: () => node,
		getCredentials: vi.fn(async () => ({
			address: connection.address ?? ADDRESS,
			token: connection.token ?? TOKEN,
		})),
		logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
		helpers: {
			httpRequestWithAuthentication,
			returnJsonArray: (data: IDataObject | IDataObject[]) =>
				(Array.isArray(data) ? data : [data]).map((json) => ({ json })),
		},
	};
}

function parameterReader(parameters: IDataObject) {
	return (name: string, fallback?: unknown) => {
		if (name in parameters) return parameters[name];
		if (fallback !== undefined) return fallback;
		throw new Error(`Parameter ${name} is not set and has no fallback.`);
	};
}

/** An execute context with one set of parameters per input item. */
export function executeContext(
	connection: Connection,
	itemParameters: IDataObject[],
	{ continueOnFail = false, timezone = 'UTC' } = {},
) {
	const items: INodeExecutionData[] = itemParameters.map((_, i) => ({ json: { item: i } }));
	const context = {
		...base(connection),
		getInputData: () => items,
		getNodeParameter: (name: string, itemIndex: number, fallback?: unknown) =>
			parameterReader(itemParameters[itemIndex])(name, fallback),
		continueOnFail: () => continueOnFail,
		getTimezone: () => timezone,
	};
	return context as typeof context & IExecuteFunctions;
}

export interface HookOptions {
	parameters: IDataObject;
	staticData?: IDataObject;
	webhookUrl?: string;
}

/** A hook context, as n8n gives checkExists, create and delete. */
export function hookContext(connection: Connection, options: HookOptions) {
	const staticData = options.staticData ?? {};
	const context = {
		...base(connection),
		getNodeParameter: parameterReader(options.parameters),
		getNodeWebhookUrl: () => options.webhookUrl ?? 'https://n8n.test/webhook/abc/webhook',
		getWorkflowStaticData: () => staticData,
		staticData,
	};
	return context as typeof context & IHookFunctions;
}

/** A load options context, with the parameters of the node as it is being edited. */
export function loadOptionsContext(connection: Connection, current: IDataObject) {
	const context = {
		...base(connection),
		getCurrentNodeParameter: (name: string) => current[name],
		getNodeParameter: parameterReader(current),
	};
	return context as typeof context & ILoadOptionsFunctions;
}

export interface Delivery {
	staticData: IDataObject;
	headers: IDataObject;
	rawBody: string;
	/** Leave the raw body unread until the node asks for it, as n8n does for some requests. */
	lazyRawBody?: boolean;
}

/** A webhook context for one delivery, with a response that records what the node answered. */
export function webhookContext(connection: Connection, delivery: Delivery) {
	const request: { rawBody?: Buffer; readRawBody: () => Promise<void> } = {
		rawBody: delivery.lazyRawBody === true ? undefined : Buffer.from(delivery.rawBody, 'utf8'),
		readRawBody: vi.fn(async () => {
			request.rawBody = Buffer.from(delivery.rawBody, 'utf8');
		}),
	};
	const response = {
		statusCode: 200,
		sent: undefined as unknown,
		status: vi.fn((code: number) => {
			response.statusCode = code;
			return response;
		}),
		json: vi.fn((body: unknown) => {
			response.sent = body;
			return response;
		}),
		send: vi.fn((body: unknown) => {
			response.sent = body;
			return response;
		}),
		end: vi.fn(() => response),
	};
	const context = {
		...base(connection),
		getWorkflowStaticData: () => delivery.staticData,
		getHeaderData: () => delivery.headers,
		getBodyData: () => JSON.parse(delivery.rawBody) as IDataObject,
		getRequestObject: () => request,
		getResponseObject: () => response,
		request,
		response,
	};
	return context as typeof context & IWebhookFunctions;
}
