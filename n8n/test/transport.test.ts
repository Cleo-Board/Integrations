import { NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
	CONNECTION_ENDED,
	CONNECTION_REFUSED,
	normaliseAddress,
	TOKEN_REFUSED,
} from '../credentials/connection';
import {
	cleoBoardList,
	cleoBoardRequest,
	MAX_RETRY_WAIT_SECONDS,
	retryAfterSeconds,
} from '../nodes/CleoBoard/shared/transport';
import { fakeConnection, hookContext } from './support/contexts';
import { caller, FakeCleoBoard, refusal, teams } from './support/fakeCleoBoard';

vi.mock('n8n-workflow', async (importOriginal) => {
	const original = await importOriginal<typeof import('n8n-workflow')>();
	return { ...original, sleep: vi.fn(async () => undefined) };
});

function context(
	cleo: FakeCleoBoard,
	address?: string,
	authentication: 'oAuth2' | 'accessToken' = 'accessToken',
) {
	return hookContext(fakeConnection(cleo, address), { parameters: { authentication } });
}

async function refusedWith(promise: Promise<unknown>): Promise<NodeApiError> {
	const error = await promise.then(
		() => undefined,
		(e: unknown) => e,
	);
	expect(error).toBeInstanceOf(NodeApiError);
	return error as NodeApiError;
}

describe('calls to the public API', () => {
	beforeEach(() => vi.mocked(sleep).mockClear());

	it.each([
		['accessToken', 'cleoBoardApi'],
		['oAuth2', 'cleoBoardOAuth2Api'],
	] as const)(
		'sends every call to {address}/api/public/v1 as JSON, through the %s credential',
		async (authentication, credentialType) => {
			const cleo = new FakeCleoBoard().on('GET', '/me', { statusCode: 200, body: caller });
			const ctx = context(cleo, undefined, authentication);

			const answer = await cleoBoardRequest.call(ctx, { method: 'GET', path: '/me' });

			expect(answer).toEqual({ statusCode: 200, body: caller });
			expect(ctx.helpers.httpRequestWithAuthentication).toHaveBeenCalledWith(
				credentialType,
				expect.objectContaining({
					url: 'https://cleo.test/api/public/v1/me',
					json: true,
					ignoreHttpStatusErrors: { ignore: true, except: [401] },
				}),
			);
			expect(ctx.getCredentials).toHaveBeenCalledWith(credentialType);
			expect(cleo.calls[0].credentialType).toBe(credentialType);
		},
	);

	it('signs in with Cleo Board when the node has no Authentication choice saved', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/me', { statusCode: 200, body: caller });
		await cleoBoardRequest.call(hookContext(fakeConnection(cleo), { parameters: {} }), {
			method: 'GET',
			path: '/me',
		});
		expect(cleo.calls[0].credentialType).toBe('cleoBoardOAuth2Api');
	});

	it.each([
		'https://cleo.test',
		'https://cleo.test/',
		'https://cleo.test//',
		'https://cleo.test/api/public/v1',
		'https://cleo.test/api/public/v1/',
		'  https://cleo.test/API/Public/v1  ',
	])('takes the public API address %j as it is pasted', async (address) => {
		const cleo = new FakeCleoBoard().on('GET', '/me', { statusCode: 200, body: caller });
		await cleoBoardRequest.call(context(cleo, address), { method: 'GET', path: '/me' });
		expect(cleo.calls[0].options.url).toBe('https://cleo.test/api/public/v1/me');
		expect(normaliseAddress(address)).toBe('https://cleo.test');
	});

	it.each(['http://cleo.test', 'cleo.test', 'https://', ''])(
		'refuses the public API address %j before calling',
		async (address) => {
			const cleo = new FakeCleoBoard();
			const error = await cleoBoardRequest
				.call(context(cleo, address), { method: 'GET', path: '/me' })
				.catch((e: unknown) => e);
			expect(error).toBeInstanceOf(NodeOperationError);
			expect((error as Error).message).toBe(
				'The public API address must start with https://, such as https://api.staging.cleoboard.com.',
			);
			expect(cleo.calls).toHaveLength(0);
		},
	);

	it('shows the message Cleo Board sent with a 400', async () => {
		const cleo = new FakeCleoBoard().on('POST', '/tickets', {
			statusCode: 400,
			body: refusal('There is no team with the key nope.', 'TeamNotFound'),
		});
		const error = await refusedWith(
			cleoBoardRequest.call(context(cleo), {
				method: 'POST',
				path: '/tickets',
				body: {},
				itemIndex: 2,
			}),
		);
		expect(error.message).toBe('There is no team with the key nope.');
		expect(error.httpCode).toBe('400');
		expect(error.description).toBe('Cleo Board error code: TeamNotFound');
		expect(error.context.itemIndex).toBe(2);
	});

	it('says the personal access token was not accepted on a 401, with nothing to refresh', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/me', {
			statusCode: 401,
			body: refusal('The token is missing, mistyped, expired or revoked.'),
		});
		const error = await refusedWith(
			cleoBoardRequest.call(context(cleo), { method: 'GET', path: '/me', itemIndex: 1 }),
		);
		expect(error.message).toBe(TOKEN_REFUSED);
		expect(error.message).toBe(
			'Cleo Board did not accept the token. It may be wrong, revoked or expired.',
		);
		expect(error.httpCode).toBe('401');
		expect(error.context.itemIndex).toBe(1);
		expect(cleo.refreshes).toBe(0);
		expect(cleo.calls).toHaveLength(1);
	});

	it('lets n8n refresh an OAuth2 token after a 401, and carries on', async () => {
		const cleo = new FakeCleoBoard().on(
			'GET',
			'/me',
			{ statusCode: 401, body: refusal('The token expired.') },
			{ statusCode: 200, body: caller },
		);
		const answer = await cleoBoardRequest.call(context(cleo, undefined, 'oAuth2'), {
			method: 'GET',
			path: '/me',
		});
		expect(answer.body).toEqual(caller);
		expect(cleo.refreshes).toBe(1);
		expect(cleo.calls).toHaveLength(2);
	});

	it('says the connection was not accepted when the refreshed token is refused too', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/me', {
			statusCode: 401,
			body: refusal('The connection was revoked.'),
		});
		const error = await refusedWith(
			cleoBoardRequest.call(context(cleo, undefined, 'oAuth2'), { method: 'GET', path: '/me' }),
		);
		expect(error.message).toBe(CONNECTION_REFUSED);
		expect(error.message).toBe(
			'Cleo Board did not accept the connection. It may have been revoked or expired.',
		);
		expect(error.httpCode).toBe('401');
		expect(cleo.refreshes).toBe(1);
	});

	it('says to connect again when Cleo Board refuses the refresh with invalid_grant', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/me', { statusCode: 401, body: '' });
		cleo.refresh = 'invalid_grant';
		const error = await refusedWith(
			cleoBoardRequest.call(context(cleo, undefined, 'oAuth2'), {
				method: 'GET',
				path: '/me',
				itemIndex: 3,
			}),
		);
		expect(error.message).toBe(CONNECTION_ENDED);
		expect(error.message).toBe('Cleo Board ended this connection. Connect again.');
		expect(error.context.itemIndex).toBe(3);
	});

	it('passes on an error that never reached Cleo Board', async () => {
		const ctx = hookContext(
			{
				transport: () => {
					throw new Error('getaddrinfo ENOTFOUND cleo.test');
				},
			},
			{ parameters: { authentication: 'accessToken' } },
		);
		const error = await refusedWith(cleoBoardRequest.call(ctx, { method: 'GET', path: '/me' }));
		// n8n words an address it cannot reach in its own way.
		expect(error.message).toMatch(/connection cannot be established/i);
	});

	it('shows the message Cleo Board sent with a 403', async () => {
		const message = 'The company switched the public API off.';
		const cleo = new FakeCleoBoard().on('GET', '/me', { statusCode: 403, body: refusal(message) });
		const error = await refusedWith(
			cleoBoardRequest.call(context(cleo), { method: 'GET', path: '/me' }),
		);
		expect(error.message).toBe(message);
		expect(error.httpCode).toBe('403');
	});

	it('reads a refusal that arrives as text', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/me', {
			statusCode: 409,
			body: JSON.stringify(refusal('Somebody else changed it at the same moment.')),
		});
		const error = await refusedWith(
			cleoBoardRequest.call(context(cleo), { method: 'GET', path: '/me' }),
		);
		expect(error.message).toBe('Somebody else changed it at the same moment.');
	});

	it("falls back to n8n's own words when a 5xx carries no message", async () => {
		const cleo = new FakeCleoBoard().on('GET', '/me', {
			statusCode: 503,
			body: '<html>Bad gateway</html>',
		});
		const error = await refusedWith(
			cleoBoardRequest.call(context(cleo), { method: 'GET', path: '/me' }),
		);
		expect(error.httpCode).toBe('503');
		expect(error.message).not.toBe('');
	});

	it('waits Retry-After on a 429 and tries once more', async () => {
		const cleo = new FakeCleoBoard().on(
			'GET',
			'/me',
			{ statusCode: 429, headers: { 'retry-after': '7' }, body: refusal('Over a rate limit.') },
			{ statusCode: 200, body: caller },
		);
		const answer = await cleoBoardRequest.call(context(cleo), { method: 'GET', path: '/me' });
		expect(answer.body).toEqual(caller);
		expect(sleep).toHaveBeenCalledTimes(1);
		expect(sleep).toHaveBeenCalledWith(7000);
		expect(cleo.calls).toHaveLength(2);
	});

	it('fails with the message when the retry after a 429 is refused too', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/me', {
			statusCode: 429,
			headers: { 'Retry-After': '2' },
			body: refusal('Over a rate limit. Wait 2 seconds.'),
		});
		const error = await refusedWith(
			cleoBoardRequest.call(context(cleo), { method: 'GET', path: '/me' }),
		);
		expect(error.message).toBe('Over a rate limit. Wait 2 seconds.');
		expect(error.httpCode).toBe('429');
		expect(sleep).toHaveBeenCalledTimes(1);
		expect(cleo.calls).toHaveLength(2);
	});

	it('answers a 404 only when asked to', async () => {
		const cleo = new FakeCleoBoard().on('GET', '/tickets/{ticket}', {
			statusCode: 404,
			body: refusal('Nothing in the company has that key or id.'),
		});
		const answer = await cleoBoardRequest.call(
			context(cleo),
			{ method: 'GET', path: '/tickets/eng-9' },
			true,
		);
		expect(answer.statusCode).toBe(404);
		const error = await refusedWith(
			cleoBoardRequest.call(context(cleo), { method: 'GET', path: '/tickets/eng-9' }),
		);
		expect(error.message).toBe('Nothing in the company has that key or id.');
	});

	it('follows nextCursor to read every page of a list', async () => {
		const cleo = new FakeCleoBoard().on(
			'GET',
			'/teams',
			{ statusCode: 200, body: { items: [teams[0]], nextCursor: 'page-2' } },
			{ statusCode: 200, body: { items: [teams[1]], nextCursor: null } },
		);
		const all = await cleoBoardList.call(context(cleo), '/teams');
		expect(all).toEqual(teams);
		expect(cleo.calls.map((c) => c.qs)).toEqual([{ limit: 100 }, { limit: 100, cursor: 'page-2' }]);
	});
});

describe('Retry-After', () => {
	it('reads seconds', () => {
		expect(retryAfterSeconds({ 'retry-after': '12' })).toBe(12);
		expect(retryAfterSeconds({ 'Retry-After': 3 })).toBe(3);
	});

	it('reads a date', () => {
		const now = Date.parse('2026-12-19T10:00:00Z');
		expect(retryAfterSeconds({ 'retry-after': 'Sat, 19 Dec 2026 10:00:30 GMT' }, now)).toBe(30);
	});

	it('waits a second when it is missing or unreadable', () => {
		expect(retryAfterSeconds(undefined)).toBe(1);
		expect(retryAfterSeconds({ 'retry-after': 'soon' })).toBe(1);
		expect(retryAfterSeconds({ 'retry-after': '0' })).toBe(1);
	});

	it(`waits at most ${MAX_RETRY_WAIT_SECONDS} seconds`, () => {
		expect(retryAfterSeconds({ 'retry-after': '3600' })).toBe(MAX_RETRY_WAIT_SECONDS);
	});
});
