// Copies the public API's OpenAPI document and the webhook event catalog from the Cleoboard App repo beside this one,
// and writes contract/events.json from the catalog. Run it after the public API or the webhook events change:
//   node scripts/refresh-contract.mjs            copy and rewrite
//   node scripts/refresh-contract.mjs --check    fail when the copies are out of date
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = process.env.CLEOBOARD_APP_DIR ?? join(root, '..', 'Cleoboard App');
const check = process.argv.includes('--check');

const sources = {
  'openapi-v1.json': join(app, 'Docs', 'Public API', 'openapi-v1.json'),
  'event-catalog.md': join(app, 'Docs', 'Webhooks', 'event-catalog.md'),
};

// Events a webhook made through the public API is never sent, because it cannot have a ticket filter.
const needTicketFilter = new Set(['ticket.entered_filter', 'ticket.left_filter']);

function eventsFrom(catalog) {
  const events = [];
  let family = null;
  for (const line of catalog.split(/\r?\n/)) {
    const heading = /^## (.+)$/.exec(line);
    if (heading) {
      family = heading[1].trim();
      continue;
    }
    const row = /^\| `([a-z_]+\.[a-z_]+)` \| ([^|]+) \| ([^|]+) \|/.exec(line);
    if (row && family) {
      events.push({
        name: row[1],
        family,
        label: row[2].trim(),
        description: row[3].trim(),
        publicApi: !needTicketFilter.has(row[1]),
      });
    }
  }
  return events;
}

const wanted = {};
for (const [name, from] of Object.entries(sources)) {
  if (!existsSync(from)) {
    console.error(`Not found: ${from}. Set CLEOBOARD_APP_DIR to the Cleoboard App repo.`);
    process.exit(1);
  }
  wanted[name] = readFileSync(from, 'utf8').replace(/\r\n/g, '\n');
}
wanted['events.json'] = JSON.stringify(eventsFrom(wanted['event-catalog.md']), null, 2) + '\n';

let stale = 0;
for (const [name, text] of Object.entries(wanted)) {
  const path = join(root, 'contract', name);
  const current = existsSync(path) ? readFileSync(path, 'utf8') : null;
  if (current === text) {
    continue;
  }
  if (check) {
    console.error(`contract/${name} is out of date. Run node scripts/refresh-contract.mjs.`);
    stale++;
  } else {
    writeFileSync(path, text);
    console.log(`Wrote contract/${name}`);
  }
}
process.exit(stale > 0 ? 1 : 0);
