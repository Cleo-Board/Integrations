// Fetches the public API's OpenAPI document and webhook event catalog from a Cleo Board server, signed out, the way any
// tool reads them, into contract/, and writes contract/events.json from the catalog. It never reads the Cleoboard App
// repo. The server is publicApiAddress in contract/source.json: staging until production is up, then production.
//   node scripts/refresh-contract.mjs                    fetch and rewrite
//   node scripts/refresh-contract.mjs --check            fail when contract/ differs from what the server publishes
//   node scripts/refresh-contract.mjs --from <address>   another server for this run, such as http://localhost:8081
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const contract = join(root, 'contract');
const args = process.argv.slice(2);
const check = args.includes('--check');
const fromIndex = args.indexOf('--from');
const configured = JSON.parse(readFileSync(join(contract, 'source.json'), 'utf8')).publicApiAddress;
const address = publicApiAddress(fromIndex >= 0 ? args[fromIndex + 1] : configured);

// Events a webhook made through the public API is never sent, because it cannot have a ticket filter.
const needTicketFilter = new Set(['ticket.entered_filter', 'ticket.left_filter']);

/** The server's address as people copy it, with a trailing slash or /api/public/v1 dropped. */
export function publicApiAddress(value) {
  if (!value || !/^https?:\/\//.test(value)) {
    fail(`The public API address must start with https:// or http://, not "${value ?? ''}".`);
  }
  return value.trim().replace(/\/+$/, '').replace(/\/api\/public\/v1$/, '');
}

/** contract/events.json: each webhook event with its family's label, in the catalog's family order. */
export function eventsFrom(catalog) {
  return catalog.families.flatMap(family =>
    catalog.events
      .filter(e => e.family === family.key)
      .map(e => ({
        name: e.type,
        family: family.label,
        label: e.label,
        description: e.description,
        publicApi: !needTicketFilter.has(e.type),
      })),
  );
}

async function fetchJson(path) {
  const url = `${address}${path}`;
  let response;
  try {
    response = await fetch(url, { headers: { accept: 'application/json' } });
  } catch (error) {
    fail(`Could not reach ${url}: ${error.cause?.message ?? error.message}`);
  }
  const text = await response.text();
  if (!response.ok) {
    fail(`${url} answered ${response.status}. Either ${address} is not the public API address (publicApiAddress in contract/source.json), or that server does not publish this yet.`);
  }
  try {
    return JSON.parse(text);
  } catch {
    fail(`${url} did not answer JSON, so ${address} is not a Cleo Board public API address. Use the one the Information Center shows under Public API.`);
  }
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

const pretty = value => JSON.stringify(value, null, 2) + '\n';
const openApi = await fetchJson('/api/public/v1/openapi.json');
const catalog = await fetchJson('/api/public/v1/webhook-events.json');
const wanted = {
  'openapi-v1.json': pretty(openApi),
  'webhook-events.json': pretty(catalog),
  'events.json': pretty(eventsFrom(catalog)),
};

let stale = 0;
for (const [name, text] of Object.entries(wanted)) {
  const path = join(contract, name);
  const current = existsSync(path) ? readFileSync(path, 'utf8').replace(/\r\n/g, '\n') : null;
  if (current === text) {
    continue;
  }
  if (check) {
    console.error(`contract/${name} differs from what ${address} publishes. Run node scripts/refresh-contract.mjs, then update the apps.`);
    stale++;
  } else {
    writeFileSync(path, text);
    console.log(`Wrote contract/${name} from ${address}`);
  }
}
if (check && stale === 0) {
  console.log(`contract/ matches what ${address} publishes.`);
}
process.exit(stale > 0 ? 1 : 0);
