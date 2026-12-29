// What a marketplace app needs from Cleo Board, with nothing to install: prove who the app is, find where it is installed,
// get a token for one app install, and check the token an app panel is opened with.
import { createPrivateKey, createPublicKey, randomUUID, sign, verify } from 'node:crypto';

const ASSERTION_TYPE = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer';
/** A clock may be this far out. */
const CLOCK_SKEW_SECONDS = 30;

const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const decode = part => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

export class CleoBoard {
  #tokens = new Map();
  #keys = null;

  /**
   * `server` is Cleo Board's address, `appId` and `keyId` are on the Your apps page, and `privateKey` is the PEM that
   * stays on your server.
   */
  constructor({ server, appId, keyId, privateKey }) {
    this.server = server.replace(/\/$/, '');
    this.appId = appId;
    this.keyId = keyId;
    this.privateKey = createPrivateKey(privateKey);
  }

  /** Every company the app is installed in, with the scopes it holds there. */
  async installs() {
    return (await this.#post('/oauth/app-installs', {})).app_installs;
  }

  /** Calls the public API as one app install, such as `call(installId, 'GET', '/tickets')`. */
  async call(appInstallId, method, path, body) {
    const response = await fetch(`${this.server}/api/public/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${await this.token(appInstallId)}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 401) {
      this.#tokens.delete(appInstallId);
    }
    if (!response.ok) {
      const problem = await response.json().catch(() => ({}));
      throw new Error(`${method} ${path} answered ${response.status}: ${problem.detail ?? problem.title ?? 'no reason given'}`);
    }
    return response.status === 204 ? null : response.json();
  }

  /** A token lasts an hour, so one is kept until a minute before it runs out. */
  async token(appInstallId) {
    const kept = this.#tokens.get(appInstallId);
    if (kept && kept.until > Date.now()) {
      return kept.value;
    }
    const answer = await this.#post('/oauth/token', { grant_type: 'client_credentials', app_install_id: appInstallId });
    this.#tokens.set(appInstallId, { value: answer.access_token, until: Date.now() + (answer.expires_in - 60) * 1000 });
    return answer.access_token;
  }

  /**
   * Who is looking at what, from the token an app panel was given. Null for a token that Cleo Board did not sign for this
   * app, or that ran out. Anybody can send your server a token, so never read one without this.
   */
  async readPanelToken(token) {
    try {
      const [header, payload, signature, ...rest] = token.split('.');
      const { alg, kid, typ } = decode(header);
      if (rest.length > 0 || typ !== 'app-panel+jwt' || alg !== 'RS256') {
        return null;
      }
      const key = await this.#signingKey(kid);
      if (!key || !verify('sha256', Buffer.from(`${header}.${payload}`), key, Buffer.from(signature, 'base64url'))) {
        return null;
      }
      const claims = decode(payload);
      const isLive = claims.exp > Date.now() / 1000 - CLOCK_SKEW_SECONDS;
      return isLive && claims.iss === this.server && claims.aud === this.appId ? claims : null;
    } catch {
      return null;
    }
  }

  async #signingKey(kid) {
    if (!this.#keys?.has(kid)) {
      const response = await fetch(`${this.server}/oauth/jwks`);
      const { keys } = await response.json();
      this.#keys = new Map(keys.map(key => [key.kid, createPublicKey({ key, format: 'jwk' })]));
    }
    return this.#keys.get(kid);
  }

  /** Says who the app is. It works once and for five minutes at most, so each request gets a new one. */
  #assertion() {
    const isEc = this.privateKey.asymmetricKeyType === 'ec';
    const now = Math.floor(Date.now() / 1000);
    const text = `${encode({ alg: isEc ? 'ES256' : 'RS256', typ: 'JWT', kid: this.keyId })}.${encode({
      iss: this.appId, sub: this.appId, aud: `${this.server}/oauth/token`, jti: randomUUID(), iat: now, exp: now + 120,
    })}`;
    const key = isEc ? { key: this.privateKey, dsaEncoding: 'ieee-p1363' } : this.privateKey;
    return `${text}.${sign('sha256', Buffer.from(text), key).toString('base64url')}`;
  }

  async #post(path, fields) {
    const response = await fetch(this.server + path, {
      method: 'POST',
      body: new URLSearchParams({ client_id: this.appId, client_assertion_type: ASSERTION_TYPE, client_assertion: this.#assertion(), ...fields }),
    });
    const answer = await response.json();
    if (!response.ok) {
      throw new Error(`${answer.error}: ${answer.error_description}`);
    }
    return answer;
  }
}

/** The app's settings, from the environment, so no key is ever written into a file here. */
export function fromEnvironment(env = process.env) {
  const settings = { server: env.CLEO_BOARD_SERVER, appId: env.CLEO_BOARD_APP_ID, keyId: env.CLEO_BOARD_KEY_ID, privateKey: env.CLEO_BOARD_PRIVATE_KEY };
  const missing = Object.entries(settings).filter(([, value]) => !value).map(([name]) => name);
  if (missing.length > 0) {
    throw new Error(`Not set: ${missing.join(', ')}. See README.md for the environment variables.`);
  }
  return new CleoBoard(settings);
}
