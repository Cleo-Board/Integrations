import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { jsonParse, NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';

import {
	ADDRESS_EXAMPLE,
	API_PATH,
	CONNECTION_ENDED,
	CONNECTION_REFUSED,
	normaliseAddress,
	TOKEN_REFUSED,
} from '../../../credentials/connection';

/** The two ways to connect, as the Authentication choice on both nodes names them. */
export type Authentication = 'oAuth2' | 'accessToken';

/** The credential each way to connect uses. */
export function credentialTypeFor(authentication: Authentication): string {
	return authentication === 'accessToken' ? 'cleoBoardApi' : 'cleoBoardOAuth2Api';
}

/** The longest a call waits on a 429 before its one retry, whatever Retry-After asks. */
export const MAX_RETRY_WAIT_SECONDS = 60;

/**
 * Every status comes back as an answer except 401, which is thrown. n8n refreshes an OAuth2 token only when a call
 * throws a 401, then sends the call again. A personal access token has nothing to refresh, so its 401 is simply shown.
 */
export const STATUS_HANDLING = { ignore: true as const, except: [401] };

export type CleoBoardContext = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions;

export interface CleoBoardCall {
	method: IHttpRequestMethods;
	/** The path after /api/public/v1, such as /tickets/eng-142/move. */
	path: string;
	qs?: IDataObject;
	body?: IDataObject;
	itemIndex?: number;
}

export interface CleoBoardAnswer {
	statusCode: number;
	body: IDataObject;
}

interface FullResponse {
	statusCode: number;
	headers?: IDataObject;
	body?: unknown;
}

/** Puts a ticket key, id or other value into a path safely. */
export function segment(value: string): string {
	return encodeURIComponent(value.trim());
}

/** Which way the node connects. */
export function authenticationOf(context: CleoBoardContext): Authentication {
	const value =
		'getInputData' in context
			? context.getNodeParameter('authentication', 0, 'oAuth2')
			: context.getNodeParameter('authentication', 'oAuth2');
	return value === 'accessToken' ? 'accessToken' : 'oAuth2';
}

/** The public API address from the credential, tidied and checked, plus /api/public/v1. */
export async function apiBase(this: CleoBoardContext): Promise<string> {
	const credentials = await this.getCredentials(credentialTypeFor(authenticationOf(this)));
	const address = normaliseAddress(credentials.address);
	if (!/^https:\/\/[^/]/i.test(address)) {
		throw new NodeOperationError(
			this.getNode(),
			`The public API address must start with https://, such as ${ADDRESS_EXAMPLE}.`,
		);
	}
	return `${address}${API_PATH}`;
}

/**
 * Makes one call to the public API with the node's credential. A 429 waits the seconds in Retry-After and tries once
 * more. Answers 2xx, and 404 when notFoundIsAnswer is set. Anything else throws a NodeApiError carrying the message
 * Cleo Board sent, or the agreed sentence for a refused connection.
 */
export async function cleoBoardRequest(
	this: CleoBoardContext,
	call: CleoBoardCall,
	notFoundIsAnswer = false,
): Promise<CleoBoardAnswer> {
	const authentication = authenticationOf(this);
	const options: IHttpRequestOptions = {
		method: call.method,
		url: `${await apiBase.call(this)}${call.path}`,
		headers: { Accept: 'application/json' },
		json: true,
		returnFullResponse: true,
		ignoreHttpStatusErrors: STATUS_HANDLING,
	};
	if (call.qs !== undefined) options.qs = call.qs;
	if (call.body !== undefined) options.body = call.body;

	let response = await send(this, authentication, options, call.itemIndex);
	if (response.statusCode === 429) {
		await sleep(retryAfterSeconds(response.headers) * 1000);
		response = await send(this, authentication, options, call.itemIndex);
	}

	const body = asObject(response.body);
	if (response.statusCode >= 200 && response.statusCode < 300) {
		return { statusCode: response.statusCode, body };
	}
	if (notFoundIsAnswer && response.statusCode === 404) {
		return { statusCode: 404, body };
	}
	throw refusal(this, response.statusCode, body, call.itemIndex, authentication);
}

/** Reads a list call's pages, following nextCursor, until there are no more or it has as many items as asked for. */
export async function cleoBoardList(
	this: CleoBoardContext,
	path: string,
	qs: IDataObject = {},
	{ most = Infinity, itemIndex }: { most?: number; itemIndex?: number } = {},
): Promise<IDataObject[]> {
	const items: IDataObject[] = [];
	let cursor: string | undefined;
	// A guard against a cursor that never ends: 100 pages of 100 is far beyond any company.
	for (let page = 0; page < 100; page++) {
		const pageQs: IDataObject = { ...qs, limit: Math.min(100, most - items.length) };
		if (cursor !== undefined) pageQs.cursor = cursor;
		const { body } = await cleoBoardRequest.call(this, {
			method: 'GET',
			path,
			qs: pageQs,
			itemIndex,
		});
		if (Array.isArray(body.items)) items.push(...(body.items as IDataObject[]));
		cursor =
			typeof body.nextCursor === 'string' && body.nextCursor !== '' ? body.nextCursor : undefined;
		if (cursor === undefined || items.length >= most) break;
	}
	return items;
}

/** The seconds to wait on a 429: Retry-After as seconds or as a date, at least 1 and at most 60. */
export function retryAfterSeconds(headers: IDataObject | undefined, now = Date.now()): number {
	const raw = headerValue(headers, 'retry-after');
	let seconds = Number(raw);
	if (raw === undefined || raw.trim() === '' || !Number.isFinite(seconds)) {
		const date = raw === undefined ? NaN : Date.parse(raw);
		seconds = Number.isFinite(date) ? Math.ceil((date - now) / 1000) : 1;
	}
	return Math.min(Math.max(seconds, 1), MAX_RETRY_WAIT_SECONDS);
}

/** The error a refused call becomes: Cleo Board's own message, or the agreed sentence for a refused connection. */
export function refusal(
	context: CleoBoardContext,
	statusCode: number,
	body: IDataObject,
	itemIndex?: number,
	authentication: Authentication = 'accessToken',
): NodeApiError {
	const sent =
		typeof body.message === 'string' && body.message.trim() !== '' ? body.message : undefined;
	const message = statusCode === 401 ? refusedSentence(authentication) : sent;
	return new NodeApiError(context.getNode(), body as JsonObject, {
		message,
		description:
			typeof body.errorCode === 'string' && body.errorCode !== ''
				? `Cleo Board error code: ${body.errorCode}`
				: undefined,
		httpCode: String(statusCode),
		itemIndex,
	});
}

function refusedSentence(authentication: Authentication): string {
	return authentication === 'oAuth2' ? CONNECTION_REFUSED : TOKEN_REFUSED;
}

async function send(
	context: CleoBoardContext,
	authentication: Authentication,
	options: IHttpRequestOptions,
	itemIndex: number | undefined,
): Promise<FullResponse> {
	let response: FullResponse;
	try {
		response = (await context.helpers.httpRequestWithAuthentication.call(
			context,
			credentialTypeFor(authentication),
			options,
		)) as FullResponse;
	} catch (error) {
		throw thrownRefusal(context, error, authentication, itemIndex);
	}
	return {
		statusCode: Number(response.statusCode),
		headers: response.headers,
		body: response.body,
	};
}

/**
 * What a thrown call becomes. n8n throws a 401 (after trying to refresh an OAuth2 token), a refused refresh, and
 * anything that never reached Cleo Board, each wrapped in a NodeApiError with the original error as its cause.
 */
function thrownRefusal(
	context: CleoBoardContext,
	error: unknown,
	authentication: Authentication,
	itemIndex: number | undefined,
): Error {
	if (authentication === 'oAuth2' && someInChain(error, isInvalidGrant)) {
		return new NodeApiError(
			context.getNode(),
			{ error: 'invalid_grant' },
			{ message: CONNECTION_ENDED, itemIndex },
		);
	}
	if (someInChain(error, isUnauthorised)) {
		return new NodeApiError(
			context.getNode(),
			{ statusCode: 401 },
			{ message: refusedSentence(authentication), httpCode: '401', itemIndex },
		);
	}
	if (error instanceof NodeApiError || error instanceof NodeOperationError) return error;
	return new NodeApiError(context.getNode(), error as JsonObject, { itemIndex });
}

/** Whether the error, or any error it was caused by, passes the check. */
function someInChain(error: unknown, check: (link: IDataObject) => boolean): boolean {
	let link: unknown = error;
	for (let depth = 0; depth < 6 && typeof link === 'object' && link !== null; depth++) {
		if (check(link as IDataObject)) return true;
		link = (link as IDataObject).cause;
	}
	return false;
}

function isUnauthorised(link: IDataObject): boolean {
	const response = link.response as IDataObject | undefined;
	return [link.httpCode, link.statusCode, link.status, response?.status].some(
		(code) => String(code) === '401',
	);
}

/** n8n's OAuth2 client throws an AuthError whose body is Cleo Board's answer, such as { error: 'invalid_grant' }. */
function isInvalidGrant(link: IDataObject): boolean {
	const body = asObject(link.body);
	const data = asObject((link.context as IDataObject | undefined)?.data);
	return (
		body.error === 'invalid_grant' ||
		data.error === 'invalid_grant' ||
		link.error === 'invalid_grant'
	);
}

function asObject(body: unknown): IDataObject {
	if (body === undefined || body === null || body === '') return {};
	if (typeof body === 'string') {
		const parsed = jsonParse<unknown>(body, { fallbackValue: { message: undefined } });
		return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
			? (parsed as IDataObject)
			: {};
	}
	if (typeof body === 'object' && !Array.isArray(body)) return body as IDataObject;
	return {};
}

function headerValue(headers: IDataObject | undefined, name: string): string | undefined {
	if (headers === undefined) return undefined;
	const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
	if (key === undefined) return undefined;
	const value = headers[key];
	if (Array.isArray(value)) return value.length > 0 ? String(value[0]) : undefined;
	return value === undefined || value === null ? undefined : String(value);
}
