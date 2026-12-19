// Copies the webhook event catalog from ../contract/events.json into the package, so the trigger node can offer each
// family's webhook events without reading outside the package at run time. With --check it changes nothing and exits 1
// when the copy differs from the contract.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, '..', '..', 'contract', 'events.json');
const target = join(here, '..', 'nodes', 'CleoBoardTrigger', 'events.json');

const contract = JSON.stringify(JSON.parse(readFileSync(source, 'utf8')), null, '\t') + '\n';

if (process.argv.includes('--check')) {
	let copy = '';
	try {
		copy = readFileSync(target, 'utf8');
	} catch {
		copy = '';
	}
	if (copy !== contract) {
		console.error(
			'nodes/CleoBoardTrigger/events.json differs from contract/events.json. Run npm run events.',
		);
		process.exit(1);
	}
	console.log('nodes/CleoBoardTrigger/events.json matches contract/events.json.');
} else {
	writeFileSync(target, contract);
	console.log('Copied contract/events.json to nodes/CleoBoardTrigger/events.json.');
}
