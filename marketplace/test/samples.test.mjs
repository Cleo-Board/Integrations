import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { after, test } from 'node:test';
import { hasCall } from '../../scripts/contract.mjs';
import { CleoBoard, fromEnvironment } from '../cleo-board.mjs';
import { panelApp } from '../panel-app.mjs';
import { unassignedTickets } from '../private-app.mjs';
import { APP_ID, KEY_ID, standIn } from './stand-in.mjs';

const pem = { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } };
const running = [];
after(() => Promise.all(running.map(stop => stop())));

async function start(handle, keys = generateKeyPairSync('ec', { namedCurve: 'P-256', ...pem })) {
  const installs = [{ app_install_id: 'install-1', company_name: 'Acme' }, { app_install_id: 'install-2', company_name: 'Globex' }];
  const server = await standIn({ appPublicKey: keys.publicKey, installs, handle });
  running.push(server.stop);
  return { server, cleoBoard: new CleoBoard({ server: server.address, appId: APP_ID, keyId: KEY_ID, privateKey: keys.privateKey }) };
}

test('the calls the samples make are in the public API', () => {
  for (const [method, path] of [['GET', '/tickets'], ['GET', '/tickets/{ticket}/comments'], ['POST', '/tickets/{ticket}/comments']]) {
    assert.ok(hasCall(method, path), `${method} ${path}`);
  }
});

test('the private app reads every page in every company, with one token for each', async () => {
  const pages = {
    'Bearer token-for-install-1 /tickets?limit=100': { items: [{ key: 'eng-1', assigneeIds: [] }], nextCursor: 'two' },
    'Bearer token-for-install-1 /tickets?limit=100&cursor=two': { items: [{ key: 'eng-2', assigneeIds: [] }, { key: 'eng-3', assigneeIds: ['p'] }], nextCursor: null },
    'Bearer token-for-install-2 /tickets?limit=100': { items: [], nextCursor: null },
  };
  const { server, cleoBoard } = await start(({ url, token }) => ({ body: pages[`${token} ${url.replace('/api/public/v1', '')}`] }));

  assert.deepEqual(await unassignedTickets(cleoBoard), [{ company: 'Acme', tickets: ['eng-1', 'eng-2'] }, { company: 'Globex', tickets: [] }]);
  assert.deepEqual(server.calls, ['/oauth/app-installs', '/oauth/token', '/oauth/token']);
});

test('an RSA key works too, and a key Cleo Board does not have is refused', async () => {
  const rsa = generateKeyPairSync('rsa', { modulusLength: 2048, ...pem });
  const { server, cleoBoard } = await start(() => ({}), rsa);
  assert.equal((await cleoBoard.installs()).length, 2);

  const other = generateKeyPairSync('rsa', { modulusLength: 2048, ...pem });
  const stranger = new CleoBoard({ server: server.address, appId: APP_ID, keyId: KEY_ID, privateKey: other.privateKey });
  await assert.rejects(stranger.installs(), /invalid_client/);
});

test('a refusal from the public API says why', async () => {
  const { cleoBoard } = await start(() => ({ status: 403, body: { detail: 'A company owner blocked this app.' } }));
  await assert.rejects(cleoBoard.call('install-1', 'GET', '/tickets'), /403: A company owner blocked this app/);
});

test('a panel token is read only when Cleo Board signed it for this app and it is live', async () => {
  const { server, cleoBoard } = await start(() => ({}));
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  const [header, , signature] = server.panelToken().split('.');
  const forged = Buffer.from(JSON.stringify({ iss: server.address, aud: APP_ID, exp: 9e9, ticket_key: 'ceo-1' })).toString('base64url');

  assert.equal((await cleoBoard.readPanelToken(server.panelToken())).ticket_key, 'eng-7');
  const refused = {
    'another app': server.panelToken({ aud: 'app_other' }),
    'another server': server.panelToken({ iss: 'https://evil.example' }),
    'ran out': server.panelToken({ exp: Math.floor(Date.now() / 1000) - 60 }),
    'another kind of token': server.panelToken({}, { typ: 'at+jwt' }),
    'no signature': server.panelToken({}, { alg: 'none' }),
    'a key we do not know': server.panelToken({}, { kid: 'other' }),
    'signed by somebody else': server.panelToken({}, {}, other),
    'changed after signing': `${header}.${forged}.${signature}`,
    'nothing': '',
  };
  for (const [why, token] of Object.entries(refused)) {
    assert.equal(await cleoBoard.readPanelToken(token), null, why);
  }
});

test('the app panel says which pages may frame it, counts comments, and adds one as the app', async () => {
  const comments = [{ id: 'one' }];
  const { server, cleoBoard } = await start(({ method, url, token, body }) => {
    assert.equal(token, 'Bearer token-for-install-1');
    assert.match(url, /^\/api\/public\/v1\/tickets\/eng-7\/comments/);
    if (method === 'POST') {
      assert.deepEqual(Object.keys(body), ['contentHtml']);
      comments.push({ id: 'two' });
    }
    return { body: method === 'POST' ? comments.at(-1) : { items: comments, nextCursor: null } };
  });
  const app = panelApp({ cleoBoard, panelHost: 'https://panels.example', site: 'https://board.example' });
  await new Promise(done => app.listen(0, 'localhost', done));
  running.push(() => new Promise(done => app.close(done)));
  const at = path => `http://localhost:${app.address().port}${path}`;
  const headers = { Authorization: `Bearer ${server.panelToken()}` };

  const panel = await fetch(at('/ticket-panel'));
  assert.match(panel.headers.get('content-security-policy'), /frame-ancestors https:\/\/panels\.example https:\/\/board\.example$/);
  assert.match(await panel.text(), /cleoboard\.ready/);

  assert.equal((await fetch(at('/comments'))).status, 401);
  assert.equal(await (await fetch(at('/comments'), { headers })).text(), 'eng-7 has 1 comment.');
  assert.equal((await fetch(at('/comments'), { method: 'POST', headers })).status, 204);
  assert.equal(await (await fetch(at('/comments'), { headers })).text(), 'eng-7 has 2 comments.');
});

test('a missing setting is named', () => {
  assert.throws(() => fromEnvironment({ CLEO_BOARD_SERVER: 'https://x' }), /Not set: appId, keyId, privateKey/);
});
