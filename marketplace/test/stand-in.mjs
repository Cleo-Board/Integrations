// A stand-in for Cleo Board: it checks assertions as the server does, and signs app panel tokens.
import { createServer } from 'node:http';
import { createPublicKey, generateKeyPairSync, randomUUID, sign, verify } from 'node:crypto';

const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const decode = part => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

export const APP_ID = 'app_sample';
export const KEY_ID = 'key-1';

/** Starts it. `appPublicKey` is what the app publisher pasted on Your apps, and `handle` answers public API calls. */
export async function standIn({ appPublicKey, installs, handle }) {
  const signing = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const used = new Set();
  const calls = [];

  const server = createServer(async (request, response) => {
    const send = (status, body) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    let body = '';
    for await (const chunk of request) body += chunk;

    if (request.url === '/oauth/jwks') {
      return send(200, { keys: [{ ...signing.publicKey.export({ format: 'jwk' }), kid: 'site-key', alg: 'RS256', use: 'sig' }] });
    }
    if (request.url.startsWith('/oauth/')) {
      const form = new URLSearchParams(body);
      if (!isValid(form.get('client_assertion'), address())) {
        return send(401, { error: 'invalid_client', error_description: 'The client assertion is not valid.' });
      }
      calls.push(request.url);
      return request.url === '/oauth/app-installs'
        ? send(200, { app_installs: installs })
        : send(200, { access_token: `token-for-${form.get('app_install_id')}`, token_type: 'Bearer', expires_in: 3600 });
    }

    const answer = handle({ method: request.method, url: request.url, token: request.headers.authorization, body: body ? JSON.parse(body) : null });
    return send(answer.status ?? 200, answer.body);
  });

  function isValid(assertion, issuer) {
    const [header, payload, signature] = (assertion ?? '').split('.');
    const { alg, kid } = decode(header);
    const claims = decode(payload);
    const key = createPublicKey(appPublicKey);
    const isSigned = verify('sha256', Buffer.from(`${header}.${payload}`), key.asymmetricKeyType === 'ec' ? { key, dsaEncoding: 'ieee-p1363' } : key, Buffer.from(signature, 'base64url'));
    const isNew = !used.has(claims.jti);
    used.add(claims.jti);
    return isSigned && isNew && kid === KEY_ID && alg === (key.asymmetricKeyType === 'ec' ? 'ES256' : 'RS256')
      && claims.iss === APP_ID && claims.sub === APP_ID && claims.aud === `${issuer}/oauth/token` && claims.exp - claims.iat <= 300;
  }

  const address = () => `http://localhost:${server.address().port}`;
  await new Promise(done => server.listen(0, 'localhost', done));

  /** An app panel token, as Cleo Board makes it. Anything in `changes` replaces a claim, and `header` a header. */
  const panelToken = (changes = {}, header = {}, key = signing.privateKey) => {
    const now = Math.floor(Date.now() / 1000);
    const text = `${encode({ alg: 'RS256', typ: 'app-panel+jwt', kid: 'site-key', ...header })}.${encode({
      iss: address(), aud: APP_ID, sub: randomUUID(), iat: now, exp: now + 300, company_id: randomUUID(), app_install_id: 'install-1', ticket_id: randomUUID(), ticket_key: 'eng-7', ...changes,
    })}`;
    return `${text}.${sign('sha256', Buffer.from(text), key).toString('base64url')}`;
  };

  return { address: address(), calls, panelToken, stop: () => new Promise(done => server.close(done)) };
}
