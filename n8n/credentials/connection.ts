// What both Cleo Board credentials share: the public API address field, how it is tidied, and the sentences a
// refused connection is shown as. The transport tidies the address the same way, so the credential test and the
// nodes call the same place.
import type { INodeProperties } from 'n8n-workflow';

/** Every call goes to {address}/api/public/v1/... */
export const API_PATH = '/api/public/v1';

/** What an OAuth token is asked for, as resource={address}/api/public. Without it the token is for the MCP server. */
export const RESOURCE_PATH = '/api/public';

export const ADDRESS_EXAMPLE = 'https://api.staging.cleoboard.com';

/** Said when Cleo Board answers 401 to a personal access token. */
export const TOKEN_REFUSED =
	'Cleo Board did not accept the token. It may be wrong, revoked or expired.';

/** Said when Cleo Board answers 401 to a connection made by signing in with Cleo Board. */
export const CONNECTION_REFUSED =
	'Cleo Board did not accept the connection. It may have been revoked or expired.';

/** Said when Cleo Board refuses to renew a connection (invalid_grant), so the person must connect again. */
export const CONNECTION_ENDED = 'Cleo Board ended this connection. Connect again.';

/**
 * Said when a credential test is answered 403. A credential test cannot show the message Cleo Board sent, so this
 * names the usual reason: the company switched the public API off. The nodes show Cleo Board's own message.
 */
export const PUBLIC_API_REFUSED =
	'Cleo Board refused access. The company may have switched the public API off on its Public API page under Connected apps.';

/** The Public API Address field, asked for first by both credentials. */
export const addressField: INodeProperties = {
	displayName: 'Public API Address',
	name: 'address',
	type: 'string',
	required: true,
	default: '',
	placeholder: ADDRESS_EXAMPLE,
	description:
		"Where Cleo Board's public API answers, starting https://. It is not the address you open Cleo Board at.",
	hint: "Shown in Cleo Board's Information Center under Public API, such as https://api.staging.cleoboard.com/api/public/v1.",
};

/**
 * The public API address without spaces, trailing slashes or a trailing /api/public/v1, so the address the
 * Information Center shows can be pasted as it is.
 */
export function normaliseAddress(raw: unknown): string {
	return String(raw ?? '')
		.trim()
		.replace(/\/+$/, '')
		.replace(/\/api\/public\/v1$/i, '')
		.replace(/\/+$/, '');
}

/** The same tidying as an n8n expression over one credential field, such as $credentials.address or $self["address"]. */
export function addressExpression(field: string): string {
	return `String(${field} || "").trim().replace(/\\/+$/, "").replace(/\\/api\\/public\\/v1$/i, "").replace(/\\/+$/, "")`;
}
