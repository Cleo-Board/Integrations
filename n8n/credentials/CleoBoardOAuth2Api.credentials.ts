import type { Icon, ICredentialTestRequest, ICredentialType, INodeProperties } from 'n8n-workflow';

import {
	addressExpression,
	addressField,
	API_PATH,
	CONNECTION_REFUSED,
	PUBLIC_API_REFUSED,
	RESOURCE_PATH,
} from './connection';

/** The public client built into every Cleo Board server for n8n. It has no secret. */
export const OAUTH_CLIENT_ID = 'cleoboard-n8n';

/** Read, Write and Webhooks: what the nodes need, and all the consent page offers. */
export const OAUTH_SCOPES = ['pmt.read', 'pmt.write', 'pmt.webhooks'];

const address = addressExpression('$self["address"]');

/**
 * Sign in with Cleo Board: n8n's OAuth2 with PKCE against the public API address. Only the address is asked for.
 * The rest is fixed, because the client is built into Cleo Board.
 */
export class CleoBoardOAuth2Api implements ICredentialType {
	name = 'cleoBoardOAuth2Api';

	extends = ['oAuth2Api'];

	displayName = 'Cleo Board OAuth2 API';

	icon: Icon = { light: 'file:../icons/cleoboard.svg', dark: 'file:../icons/cleoboard.svg' };

	documentationUrl = 'https://github.com/Cleo-Board/Integrations/tree/main/n8n#credentials';

	properties: INodeProperties[] = [
		{ ...addressField },
		{
			displayName: 'Grant Type',
			name: 'grantType',
			type: 'hidden',
			default: 'pkce',
		},
		{
			displayName: 'Authorization URL',
			name: 'authUrl',
			type: 'hidden',
			default: `={{${address}}}/oauth/authorize`,
		},
		{
			displayName: 'Access Token URL',
			name: 'accessTokenUrl',
			type: 'hidden',
			default: `={{${address}}}/oauth/token`,
		},
		{
			displayName: 'Client ID',
			name: 'clientId',
			type: 'hidden',
			default: OAUTH_CLIENT_ID,
		},
		{
			displayName: 'Client Secret',
			name: 'clientSecret',
			type: 'hidden',
			typeOptions: { password: true },
			default: '',
		},
		{
			displayName: 'Scope',
			name: 'scope',
			type: 'hidden',
			default: OAUTH_SCOPES.join(' '),
		},
		{
			displayName: 'Auth URI Query Parameters',
			name: 'authQueryParameters',
			type: 'hidden',
			default: `={{"resource=" + ${address} + "${RESOURCE_PATH}"}}`,
		},
		{
			// A public client sends its client id in the body of the token call, not as a Basic header.
			displayName: 'Authentication',
			name: 'authentication',
			type: 'hidden',
			default: 'body',
		},
	];

	test: ICredentialTestRequest = {
		request: {
			baseURL: `={{${addressExpression('$credentials.address')}}}${API_PATH}`,
			url: '/me',
			method: 'GET',
		},
		rules: [
			{ type: 'responseCode', properties: { value: 401, message: CONNECTION_REFUSED } },
			{ type: 'responseCode', properties: { value: 403, message: PUBLIC_API_REFUSED } },
		],
	};
}
