'use strict';

// Sign in with Cleo Board: OAuth 2 with PKCE, through the public client every Cleo Board server has for this app.
// Zapier asks for the public API address first, sends the person to Cleo Board to sign in and pick the company, makes
// the PKCE verifier and challenge itself, and refreshes the access token when the public API answers 401.

const { CONNECTION_ENDED, OAUTH, call, expired, publicApiAddress, requestTokens } = require('./api');

// A public client, so there is no client secret. CLIENT_ID, set with zapier-platform env:set, replaces the id.
const DEFAULT_CLIENT_ID = 'cleoboard-zapier';
const clientId = () => process.env.CLIENT_ID || DEFAULT_CLIENT_ID;

const resourceFor = address => `${address}${OAUTH.resourcePath}`;

const query = params =>
  Object.entries(params)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value == null ? '' : String(value))}`)
    .join('&');

/** Where Zapier sends the browser to sign in. Zapier adds code_challenge and code_challenge_method (enablePkce). */
function authorizeUrl(z, bundle) {
  const address = publicApiAddress(z, bundle.inputData);
  const params = {
    response_type: 'code',
    client_id: clientId(),
    redirect_uri: bundle.inputData.redirect_uri,
    state: bundle.inputData.state,
    scope: OAUTH.scopes.join(' '),
    resource: resourceFor(address),
  };
  return `${address}${OAUTH.authorizePath}?${query(params)}`;
}

/** Swaps the code Cleo Board sent back for the first access token and refresh token. */
async function getAccessToken(z, bundle) {
  const address = publicApiAddress(z, { address: bundle.inputData.address || (bundle.authData || {}).address });
  const tokens = await requestTokens(z, address, {
    grant_type: 'authorization_code',
    code: bundle.inputData.code,
    code_verifier: bundle.inputData.code_verifier,
    redirect_uri: bundle.inputData.redirect_uri,
    client_id: clientId(),
    resource: resourceFor(address),
  });
  return { access_token: tokens.access_token, refresh_token: tokens.refresh_token };
}

/**
 * A new access token. Every refresh answers a new refresh token and stops the old one, so the new one is returned for
 * Zapier to keep. A refresh token that was refused, revoked or unused for 30 days ends the connection.
 */
async function refreshAccessToken(z, bundle) {
  const authData = bundle.authData || {};
  const address = publicApiAddress(z, authData);
  if (!authData.refresh_token) {
    throw expired(z, CONNECTION_ENDED);
  }
  const tokens = await requestTokens(
    z,
    address,
    {
      grant_type: 'refresh_token',
      refresh_token: authData.refresh_token,
      client_id: clientId(),
      resource: resourceFor(address),
    },
    { refreshing: true },
  );
  return { access_token: tokens.access_token, refresh_token: tokens.refresh_token || authData.refresh_token };
}

module.exports = {
  DEFAULT_CLIENT_ID,
  authentication: {
    type: 'oauth2',
    fields: [
      {
        key: 'address',
        label: 'Public API address',
        required: true,
        type: 'string',
        helpText:
          "Shown in Cleo Board's Information Center under Public API, such as https://api.staging.cleoboard.com/api/public/v1.",
      },
    ],
    oauth2Config: {
      authorizeUrl,
      getAccessToken,
      refreshAccessToken,
      autoRefresh: true,
      enablePkce: true,
    },
    // GET /me answers who the connection acts as. A 403 shows Cleo Board's message, such as the public API being off.
    test: async z => (await call(z, 'getMe')).data,
    connectionLabel: (z, bundle) => `${bundle.inputData.name} at ${bundle.inputData.companyName}`,
  },
};
