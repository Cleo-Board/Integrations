import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

import {
	addressExpression,
	addressField,
	API_PATH,
	PUBLIC_API_REFUSED,
	TOKEN_REFUSED,
} from './connection';

/** Connecting with a personal access token, made on Connected AI apps in Cleo Board. */
export class CleoBoardApi implements ICredentialType {
	name = 'cleoBoardApi';

	displayName = 'Cleo Board API';

	icon: Icon = { light: 'file:../icons/cleoboard.svg', dark: 'file:../icons/cleoboard.svg' };

	documentationUrl = 'https://github.com/Cleo-Board/Integrations/tree/main/n8n#credentials';

	properties: INodeProperties[] = [
		{ ...addressField },
		{
			displayName: 'Personal Access Token',
			name: 'token',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			placeholder: 'pmt_pat_...',
			hint: 'Make one on Connected AI apps in Cleo Board, with the Read, Write and Webhooks scopes.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.token}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: `={{${addressExpression('$credentials.address')}}}${API_PATH}`,
			url: '/me',
			method: 'GET',
		},
		rules: [
			{ type: 'responseCode', properties: { value: 401, message: TOKEN_REFUSED } },
			{ type: 'responseCode', properties: { value: 403, message: PUBLIC_API_REFUSED } },
		],
	};
}
