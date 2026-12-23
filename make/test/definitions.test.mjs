// Every definition file parses, is named in makecomapp.json, and is what the generator would write.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse, printParseErrorCode } from 'jsonc-parser';
import { ALT_CONNECTION, CONNECTION, generatedFiles } from '../scripts/generate.mjs';
import { appDir, appFiles, codeFiles, manifest } from './helpers.mjs';

test('every definition file parses as JSON with comments', () => {
  const json = appFiles().filter(f => /\.(jsonc|json)$/.test(f));
  assert.ok(json.length > 100, `only ${json.length} definition files found`);
  for (const file of json) {
    const errors = [];
    parse(readFileSync(join(appDir, file), 'utf8'), errors, { allowTrailingComma: false, disallowComments: false });
    assert.deepEqual(errors.map(e => printParseErrorCode(e.error)), [], `${file} does not parse`);
  }
});

test('every file is LF with no byte order mark', () => {
  for (const file of appFiles()) {
    const bytes = readFileSync(join(appDir, file));
    assert.ok(!(bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf), `${file} starts with a byte order mark`);
    assert.ok(!bytes.includes(0x0d), `${file} has a carriage return`);
  }
});

test('makecomapp.json names every file in src, and every file it names exists', () => {
  const named = new Set(codeFiles().map(f => f.path));
  named.add('makecomapp.json');
  for (const path of named) assert.ok(existsSync(join(appDir, path)), `makecomapp.json names ${path}, which is missing`);
  const strays = appFiles().filter(f => !named.has(f));
  assert.deepEqual(strays, [], 'files in src that makecomapp.json does not name are never deployed');
});

test('every component has the code files the Make Apps SDK extension gives its kind', () => {
  const expected = {
    basic: ['communication', 'params'],
    oauth: ['common', 'communication', 'defaultScope', 'installDirectives', 'installSpec', 'params', 'scopeList'],
    webhook: ['attach', 'communication', 'detach', 'params', 'requiredScope', 'update'],
    rpc: ['communication', 'params'],
    instant_trigger: ['communication', 'interface', 'mappableParams', 'samples', 'staticParams'],
    action: ['communication', 'interface', 'mappableParams', 'samples', 'scope', 'staticParams'],
    search: ['communication', 'interface', 'mappableParams', 'samples', 'scope', 'staticParams'],
    universal: ['communication', 'interface', 'mappableParams', 'samples', 'scope', 'staticParams'],
  };
  for (const [type, components] of Object.entries(manifest.components)) {
    for (const [id, component] of Object.entries(components)) {
      const kind = type === 'module' ? component.moduleType : type === 'connection' ? component.connectionType : type;
      const keys = Object.entries(component.codeFiles).filter(([, p]) => p).map(([k]) => k).sort();
      assert.deepEqual(keys, expected[kind], `${type} ${id}`);
    }
  }
});

test('there are two connections: Sign in with Cleo Board first, and a personal access token', () => {
  assert.deepEqual(
    Object.entries(manifest.components.connection).map(([id, c]) => [id, c.label, c.connectionType]),
    [
      [CONNECTION, 'Sign in with Cleo Board', 'oauth'],
      [ALT_CONNECTION, 'Personal access token', 'basic'],
    ],
  );
});

test('every module, webhook and RPC takes either connection, and every instant trigger is joined to a webhook', () => {
  // Make refuses a module whose RPCs do not offer the same connections, so all of them offer the same two.
  const offers = component => [component.connection, component.altConnection];
  for (const type of ['module', 'webhook', 'rpc']) {
    for (const [id, component] of Object.entries(manifest.components[type])) {
      assert.deepEqual(offers(component), [CONNECTION, ALT_CONNECTION], `${type} ${id}`);
    }
  }
  for (const [id, m] of Object.entries(manifest.components.module)) {
    if (m.moduleType === 'instant_trigger') assert.ok(manifest.components.webhook[m.webhook], `module ${id} names no webhook`);
    assert.match(id, /^[a-zA-Z][0-9a-zA-Z]+[0-9a-zA-Z]$/, `module ${id} is not a name Make takes`);
  }
});

test("the OAuth connection's communication has the file name the extension gives it", () => {
  const oauth = manifest.components.connection[CONNECTION];
  assert.match(oauth.codeFiles.communication, /\.oauth-communication\.iml\.jsonc$/);
  assert.match(oauth.codeFiles.common, /\.common\.json$/);
});

test('the generated files are up to date', () => {
  for (const [path, text] of Object.entries(generatedFiles())) {
    const current = existsSync(join(appDir, path)) ? readFileSync(join(appDir, path), 'utf8') : undefined;
    assert.equal(current, text, `src/${path} is not what scripts/generate.mjs writes: run npm run generate`);
  }
});

test('running the generator again changes nothing', () => {
  const script = join(appDir, '..', 'scripts', 'generate.mjs');
  execFileSync(process.execPath, [script, '--check'], { stdio: 'pipe' });
});

test('every rpc:// reference names an RPC of the app', () => {
  const rpcs = new Set(Object.keys(manifest.components.rpc));
  for (const file of codeFiles().filter(f => f.path.endsWith('.jsonc'))) {
    const text = readFileSync(join(appDir, file.path), 'utf8');
    for (const [, name] of text.matchAll(/rpc:\/\/(?:app%23[^/]+\/)?([A-Za-z0-9_-]+)/g)) {
      assert.ok(rpcs.has(name), `${file.path} names rpc://${name}, which the app does not have`);
    }
  }
});

test('every IML function the app uses is one the test interpreter runs', async () => {
  const { functionsUsed, knownFunctions } = await import('./harness/iml.mjs');
  const used = new Set();
  for (const file of codeFiles().filter(f => f.path.endsWith('.jsonc'))) {
    const errors = [];
    functionsUsed(parse(readFileSync(join(appDir, file.path), 'utf8'), errors), used);
  }
  assert.ok(used.size >= 5, `only ${[...used]} found`);
  assert.deepEqual([...used].filter(name => !knownFunctions.has(name)), []);
});
