import type {
	IAuthenticateGeneric,
	IAuthenticateRuleResponseCode,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { CleoBoardApi } from '../credentials/CleoBoardApi.credentials';
import {
	CleoBoardOAuth2Api,
	OAUTH_CLIENT_ID,
	OAUTH_SCOPES,
} from '../credentials/CleoBoardOAuth2Api.credentials';
import { CONNECTION_REFUSED, PUBLIC_API_REFUSED, TOKEN_REFUSED } from '../credentials/connection';
import { cleoBoardRequest } from '../nodes/CleoBoard/shared/transport';
import { openApi } from './support/contract';
import { fakeConnection, hookContext } from './support/contexts';
import { evaluate } from './support/expression';
import { caller, FakeCleoBoard, refusal } from './support/fakeCleoBoard';

const tokenCredential = new CleoBoardApi();
const oauthCredential = new CleoBoardOAuth2Api();

const STAGING = 'https://api.staging.cleoboard.com';

/** The ways the Information Center's address may be pasted, all meaning the same public API. */
const PASTED = [
	STAGING,
	`${STAGING}/`,
	`${STAGING}/api/public/v1`,
	`  ${STAGING}/api/public/v1/  `,
];

/** What the contract publishes for signing in: the OAuth addresses and the resource a token is asked for. */
const oauthScheme = openApi.components.securitySchemes.oauth;
const oauthFlow = oauthScheme.flows.authorizationCode;
const AUTHORIZE_PATH = new URL(oauthFlow.authorizationUrl as string).pathname;
const TOKEN_PATH = new URL(oauthFlow.tokenUrl as string).pathname;
const RESOURCE_PATH = new URL(
	(/resource=(\S+?)(?=\s|$)/.exec(oauthScheme.description as string) as RegExpExecArray)[1],
).pathname;

function property(credential: ICredentialType, name: string): INodeProperties {
	const found = credential.properties.find((p) => p.name === name);
	if (found === undefined) throw new Error(`No property ${name}`);
	return found;
}

describe('the Public API Address both credentials ask for first', () => {
	it.each([
		['personal access token', tokenCredential],
		['OAuth2', oauthCredential],
	])('is the first field of the %s credential, with the design hint', (_, credential) => {
		const [address] = credential.properties;
		expect(address).toMatchObject({
			displayName: 'Public API Address',
			name: 'address',
			type: 'string',
			required: true,
			default: '',
			placeholder: 'https://api.staging.cleoboard.com',
			hint: "Shown in Cleo Board's Information Center under Public API, such as https://api.staging.cleoboard.com/api/public/v1.",
		});
	});

	it.each([
		['personal access token', tokenCredential],
		['OAuth2', oauthCredential],
	])('is tidied the same way by the %s credential test', (_, credential) => {
		const test = credential.test as ICredentialTestRequest;
		expect(test.request.url).toBe('/me');
		expect(test.request.method).toBe('GET');
		for (const address of PASTED) {
			expect(evaluate(test.request.baseURL, { $credentials: { address } })).toBe(
				`${STAGING}/api/public/v1`,
			);
		}
	});
});

describe('the personal access token credential', () => {
	it('asks for a personal access token kept secret', () => {
		expect(tokenCredential.name).toBe('cleoBoardApi');
		expect(property(tokenCredential, 'token')).toMatchObject({
			type: 'string',
			required: true,
			typeOptions: { password: true },
			hint: 'Make one on Connected AI apps in Cleo Board, with the Read, Write and Webhooks scopes.',
		});
	});

	it('sends the token as a bearer token', () => {
		expect((tokenCredential.authenticate as IAuthenticateGeneric).properties.headers).toEqual({
			Authorization: '=Bearer {{$credentials.token}}',
		});
	});

	it('says why a 401 or a 403 failed the credential test', () => {
		const rules = tokenCredential.test.rules as IAuthenticateRuleResponseCode[];
		expect(rules.map((r) => [r.properties.value, r.properties.message])).toEqual([
			[401, 'Cleo Board did not accept the token. It may be wrong, revoked or expired.'],
			[403, PUBLIC_API_REFUSED],
		]);
	});
});

describe('the OAuth2 credential (sign in with Cleo Board)', () => {
	const self = (address: string) => ({ $self: { address } });

	it("extends n8n's OAuth2 credential with PKCE, as the public client cleoboard-n8n", () => {
		expect(oauthCredential.name).toBe('cleoBoardOAuth2Api');
		expect(oauthCredential.displayName).toContain('OAuth2');
		expect(oauthCredential.extends).toEqual(['oAuth2Api']);
		expect(property(oauthCredential, 'grantType').default).toBe('pkce');
		expect(property(oauthCredential, 'clientId').default).toBe('cleoboard-n8n');
		expect(OAUTH_CLIENT_ID).toBe('cleoboard-n8n');
		expect(property(oauthCredential, 'clientSecret').default).toBe('');
		expect(property(oauthCredential, 'authentication').default).toBe('body');
	});

	it('asks only for the address: everything else is fixed and hidden', () => {
		const shown = oauthCredential.properties.filter((p) => p.type !== 'hidden').map((p) => p.name);
		expect(shown).toEqual(['address']);
	});

	it('authorizes and fetches tokens at the addresses the contract publishes, under the public API address', () => {
		expect(AUTHORIZE_PATH).toBe('/oauth/authorize');
		expect(TOKEN_PATH).toBe('/oauth/token');
		for (const address of PASTED) {
			expect(evaluate(property(oauthCredential, 'authUrl').default, self(address))).toBe(
				`${STAGING}${AUTHORIZE_PATH}`,
			);
			expect(evaluate(property(oauthCredential, 'accessTokenUrl').default, self(address))).toBe(
				`${STAGING}${TOKEN_PATH}`,
			);
		}
	});

	it('asks for a token for the public API, with the resource the contract names', () => {
		expect(RESOURCE_PATH).toBe('/api/public');
		for (const address of PASTED) {
			const query = new URLSearchParams(
				evaluate(property(oauthCredential, 'authQueryParameters').default, self(address)),
			);
			expect([...query.keys()]).toEqual(['resource']);
			expect(query.get('resource')).toBe(`${STAGING}${RESOURCE_PATH}`);
		}
	});

	it('asks for the Read, Write and Webhooks scopes, every tier the contract offers', () => {
		const scope = String(property(oauthCredential, 'scope').default);
		expect(scope).toBe('pmt.read pmt.write pmt.webhooks');
		expect(scope.split(' ')).toEqual(OAUTH_SCOPES);
		// The narrow scopes, such as tickets:read, are for marketplace apps.
		const tiers = Object.keys(oauthFlow.scopes).filter((name) => name.startsWith('pmt.'));
		expect(OAUTH_SCOPES.slice().sort()).toEqual(tiers.sort());
	});

	it('says why a 401 or a 403 failed the credential test', () => {
		const rules = oauthCredential.test.rules as IAuthenticateRuleResponseCode[];
		expect(rules.map((r) => [r.properties.value, r.properties.message])).toEqual([
			[401, 'Cleo Board did not accept the connection. It may have been revoked or expired.'],
			[403, PUBLIC_API_REFUSED],
		]);
		expect(rules[0].properties.message).toBe(CONNECTION_REFUSED);
	});
});

describe('the credential test call', () => {
	it.each(['accessToken', 'oAuth2'])(
		'answers who a %s connection acts as',
		async (authentication) => {
			const cleo = new FakeCleoBoard().on('GET', '/me', { statusCode: 200, body: caller });
			const { body } = await cleoBoardRequest.call(
				hookContext(fakeConnection(cleo), { parameters: { authentication } }),
				{ method: 'GET', path: '/me' },
			);
			expect(`${String(body.name)} at ${String(body.companyName)}`).toBe('Ada Lovelace at Amazoom');
		},
	);

	it.each([
		['accessToken', 401, TOKEN_REFUSED],
		['oAuth2', 401, CONNECTION_REFUSED],
		['accessToken', 403, 'The company switched the public API off.'],
		['oAuth2', 403, 'The company switched the public API off.'],
	])(
		'refuses a %s connection answered %i with the agreed message',
		async (authentication, statusCode, shown) => {
			const cleo = new FakeCleoBoard().on('GET', '/me', {
				statusCode,
				body: refusal('The company switched the public API off.'),
			});
			await expect(
				cleoBoardRequest.call(
					hookContext(fakeConnection(cleo), { parameters: { authentication } }),
					{
						method: 'GET',
						path: '/me',
					},
				),
			).rejects.toThrow(shown);
		},
	);
});
