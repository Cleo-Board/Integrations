// Copies what the Zapier app needs from contract/ into lib/contract/, because a pushed app cannot read outside its own
// folder:
//   lib/contract/events.json   contract/events.json as it is
//   lib/contract/samples.json  each webhook event's sample body, read from contract/event-catalog.md
// Run it after node scripts/refresh-contract.mjs changes the contract:
//   node scripts/copy-contract.mjs            copy
//   node scripts/copy-contract.mjs --check    fail when the copies are out of date (zapier-platform push runs this)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const contract = join(app, '..', 'contract');
export const copyDir = join(app, 'lib', 'contract');

/** The sample body of each webhook event, by name, from the event catalog's "sample" blocks. */
export function samplesFrom(catalog) {
  const samples = {};
  const block = /<summary><code>([a-z_]+\.[a-z_]+)<\/code> sample<\/summary>\s*```json\n([\s\S]*?)\n```/g;
  for (const [, name, json] of catalog.replace(/\r\n/g, '\n').matchAll(block)) {
    samples[name] = JSON.parse(json);
  }
  return samples;
}

/** What each file in lib/contract/ should hold, from contract/ as it is now. */
export function wantedCopies() {
  const events = readFileSync(join(contract, 'events.json'), 'utf8').replace(/\r\n/g, '\n');
  const catalog = readFileSync(join(contract, 'event-catalog.md'), 'utf8');
  return {
    'events.json': events,
    'samples.json': JSON.stringify(samplesFrom(catalog), null, 2) + '\n',
  };
}

function main() {
  const check = process.argv.includes('--check');
  let stale = 0;
  mkdirSync(copyDir, { recursive: true });
  for (const [name, text] of Object.entries(wantedCopies())) {
    const path = join(copyDir, name);
    const current = existsSync(path) ? readFileSync(path, 'utf8') : null;
    if (current === text) {
      continue;
    }
    if (check) {
      console.error(`lib/contract/${name} is out of date. Run npm run copy-contract, then npm test.`);
      stale++;
    } else {
      writeFileSync(path, text);
      console.log(`Wrote lib/contract/${name}`);
    }
  }
  process.exit(stale > 0 ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main();
}
