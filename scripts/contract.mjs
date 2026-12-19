// What the apps may rely on, read from the copies in contract/, which node scripts/refresh-contract.mjs fetches from a
// Cleo Board server. Each app's tests import this, so an app that calls a path the public API does not publish, or offers
// a webhook event a webhook made through the public API is never sent, fails its own tests.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const contract = join(dirname(fileURLToPath(import.meta.url)), '..', 'contract');

export const openApi = JSON.parse(readFileSync(join(contract, 'openapi-v1.json'), 'utf8'));
export const events = JSON.parse(readFileSync(join(contract, 'events.json'), 'utf8'));

/** The webhook event catalog as the server publishes it: families, events with their schema and sample, the body schema. */
export const webhookEvents = JSON.parse(readFileSync(join(contract, 'webhook-events.json'), 'utf8'));

/** The sample body of each webhook event, by name. */
export function eventSamples() {
  return Object.fromEntries(webhookEvents.events.map(e => [e.type, e.sample]));
}

/** The webhook events a webhook made through the public API can be sent, by family. */
export function publicApiEvents(family) {
  return events.filter(e => e.publicApi && (family === undefined || e.family === family));
}

/**
 * Whether the public API publishes a call: method such as 'POST', path such as '/tickets/{ticket}/move' (with or
 * without the /api/public/v1 prefix). Any name in braces matches any parameter name.
 */
export function hasCall(method, path) {
  const wanted = normalise(path.startsWith('/api/public/v1') ? path : `/api/public/v1${path}`);
  return Object.entries(openApi.paths).some(([p, ops]) => normalise(p) === wanted && ops[method.toLowerCase()] !== undefined);
}

/** The scopes a call needs, from its security requirement. Read or Write when it names none (the token's tier). */
export function scopesFor(method, path) {
  const full = path.startsWith('/api/public/v1') ? path : `/api/public/v1${path}`;
  const entry = Object.entries(openApi.paths).find(([p]) => normalise(p) === normalise(full));
  const op = entry?.[1][method.toLowerCase()];
  return (op?.security ?? []).flatMap(s => Object.values(s).flat());
}

function normalise(path) {
  return path.replace(/\{[^}]+\}/g, '{}').replace(/\/+$/, '');
}
