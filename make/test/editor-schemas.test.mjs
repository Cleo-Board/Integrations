// Every file against the schema Make's editor and the Make Apps SDK extension check it with (test/schemas).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import Ajv from 'ajv';
import { codeFiles, manifest, readCode } from './helpers.mjs';

const schemaDir = join(import.meta.dirname, 'schemas');
// The schemas do not load with Ajv's defaults: they use editor-only keywords, and some patterns are not valid with
// the u flag Ajv adds.
const ajv = new Ajv({ allErrors: true, strict: false, unicodeRegExp: false, validateFormats: false });
for (const name of readdirSync(schemaDir).filter(n => n.endsWith('.json'))) {
  ajv.addSchema(JSON.parse(readFileSync(join(schemaDir, name), 'utf8')), name);
}

// Which schema checks which code, as the extension's file associations set it. The receiver of a webhook (its
// communication), its update, and an OAuth connection's install spec and install directives have none. An OAuth
// connection's communication has its own schema.
const SCHEMA_BY_KEY = {
  communication: 'api.json',
  attach: 'api.json',
  detach: 'api.json',
  params: 'parameters.json',
  staticParams: 'parameters.json',
  mappableParams: 'parameters.json',
  interface: 'parameters.json',
  samples: 'samples.json',
  scope: 'scope.json',
  requiredScope: 'scope.json',
  defaultScope: 'scope.json',
  scopeList: 'scopes.json',
  common: 'common.json',
  base: 'base.json',
  groups: 'groups.json',
};

function schemaFor(file) {
  if (file.type === 'webhook' && (file.key === 'communication' || file.key === 'update')) return undefined;
  if (file.key === 'readme') return undefined;
  if (file.type === 'connection' && file.key === 'communication' && file.path.endsWith('.oauth-communication.iml.jsonc')) {
    return 'api-oauth.json';
  }
  return SCHEMA_BY_KEY[file.key];
}

test('makecomapp.json matches the extension schema', () => {
  const validate = ajv.compile({ $ref: 'makecomapp.schema.json' });
  assert.ok(validate(manifest), ajv.errorsText(validate.errors));
});

test('every code file matches its editor schema', () => {
  const failures = [];
  let checked = 0;
  for (const file of codeFiles()) {
    const schema = schemaFor(file);
    if (!schema) continue;
    const value = readCode(file.path);
    // Make documents samples as an object or, for a dynamic sample, the address of an RPC. The editor schema only
    // knows the object, so the RPC address is let through here.
    if (file.key === 'samples' && typeof value === 'string' && value.startsWith('rpc://')) continue;
    checked += 1;
    const validate = ajv.getSchema(schema);
    if (!validate(value)) failures.push(`${file.path} (${schema}): ${ajv.errorsText(validate.errors)}`);
  }
  assert.ok(checked > 100, `only ${checked} files checked`);
  assert.deepEqual(failures, []);
});

test('the OAuth schema is used, and refuses what it should', () => {
  const validate = ajv.getSchema('api-oauth.json');
  assert.equal(validate({ authorize: { url: 'https://x.test' }, nonsense: {} }), false);
  assert.ok(codeFiles().some(f => schemaFor(f) === 'api-oauth.json'));
});

test('every webhook receiver uses only the directives Make documents for it', () => {
  const allowed = new Set(['verification', 'respond', 'iterate', 'output', 'condition', 'uid']);
  for (const [id, webhook] of Object.entries(manifest.components.webhook)) {
    const receiver = readCode(webhook.codeFiles.communication);
    for (const key of Object.keys(receiver)) assert.ok(allowed.has(key), `webhook ${id} receiver has ${key}`);
  }
});
