// The workflows in templates/ against the nodes they use and n8n's rules for its template library. What only n8n can
// show, that each imports and runs, is in docs/templates.md.
import type { INodeProperties, INodeTypeDescription } from 'n8n-workflow';
import { NodeHelpers } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { CleoBoard } from '../nodes/CleoBoard/CleoBoard.node';
import { CleoBoardTrigger } from '../nodes/CleoBoardTrigger/CleoBoardTrigger.node';
import completedTicketToSheet from '../templates/completed-ticket-to-sheet.json';
import formToTicket from '../templates/form-to-ticket.json';
import shippedReleaseToEmail from '../templates/shipped-release-to-email.json';

interface TemplateNode {
	name: string;
	type: string;
	typeVersion: number;
	parameters: Record<string, unknown>;
	credentials?: unknown;
}
interface Template {
	name: string;
	nodes: TemplateNode[];
	connections: Record<string, { main: Array<Array<{ node: string }>> }>;
	pinData: object;
}

const TEMPLATES = { completedTicketToSheet, formToTicket, shippedReleaseToEmail };
const OURS: Record<string, INodeTypeDescription> = {
	'n8n-nodes-cleoboard.cleoBoard': new CleoBoard().description,
	'n8n-nodes-cleoboard.cleoBoardTrigger': new CleoBoardTrigger().description,
};
const STICKY = 'n8n-nodes-base.stickyNote';
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** The properties n8n shows for these parameters, with every default filled in as n8n does on import. */
function shown(node: TemplateNode): {
	properties: INodeProperties[];
	values: Record<string, unknown>;
} {
	const description = OURS[node.type];
	const values: Record<string, unknown> = { ...node.parameters };
	const visible = () =>
		description.properties.filter((p) =>
			NodeHelpers.displayParameter(values as never, p, { typeVersion: 1 }, description),
		);
	for (let pass = 0; pass < 3; pass++) {
		for (const p of visible()) if (!(p.name in values)) values[p.name] = p.default;
	}
	return { properties: visible(), values };
}

describe.each(Object.entries(TEMPLATES))('%s', (_, file) => {
	const template = file as unknown as Template;
	const text = JSON.stringify(template);
	const notes = template.nodes.filter((n) => n.type === STICKY);
	const working = template.nodes.filter((n) => n.type !== STICKY);
	const ours = working.filter((n) => n.type in OURS);

	it("sets only parameters and choices this package's nodes have", () => {
		expect(ours.length).toBeGreaterThan(0);
		for (const node of ours) {
			const { properties, values } = shown(node);
			for (const [name, value] of Object.entries(node.parameters)) {
				const property = properties.find((p) => p.name === name);
				expect(property, `${node.name}: ${name}`).toBeDefined();
				const options = (property?.options ?? []) as Array<{ value?: unknown; name: string }>;
				if (property?.type === 'options' && options.length > 0) {
					expect(
						options.map((o) => o.value),
						`${node.name}: ${name}`,
					).toContain(value);
				}
				if (property?.type === 'multiOptions') {
					for (const each of value as unknown[])
						expect(options.map((o) => o.value)).toContain(each);
				}
				if (property?.type === 'collection') {
					for (const key of Object.keys(value as object)) {
						expect(
							options.map((o) => o.name),
							`${node.name}: ${name}`,
						).toContain(key);
					}
				}
			}
			// Only the team is left for a person to choose.
			const empty = properties
				.filter((p) => p.required && (values[p.name] === '' || values[p.name] === undefined))
				.map((p) => p.name);
			expect(
				empty.filter((name) => name !== 'team'),
				node.name,
			).toEqual([]);
		}
	});

	it('joins every node, and names only nodes it has', () => {
		const names = new Set(working.map((n) => n.name));
		const reached = new Set<string>();
		for (const [from, { main }] of Object.entries(template.connections)) {
			expect(names).toContain(from);
			for (const { node } of main.flat()) {
				expect(names).toContain(node);
				reached.add(node);
			}
		}
		expect(working.filter((n) => !reached.has(n.name))).toHaveLength(1);
		for (const [, name] of text.matchAll(/\$\('([^']+)'\)/g)) expect(names).toContain(name);
	});

	it('filters on what changed, never on what the ticket or release is now', () => {
		if (!working[0].type.endsWith('cleoBoardTrigger')) return;
		expect(text).toContain('$json.data.changes.status.new');
		expect(text).not.toMatch(/\$json\.data\.(ticket|release)\.status\b/);
	});

	it('holds no credential, sample run or address of ours', () => {
		expect(template.nodes.every((n) => n.credentials === undefined)).toBe(true);
		expect(template.pinData).toEqual({});
		expect(text).not.toMatch(/pmt_pat_|whsec_|cleoboard\.com/);
		for (const [email] of text.matchAll(/[\w.-]+@[\w.-]+/g))
			expect(email).toMatch(/@example\.com$/);
	});

	it('has the notes n8n asks for: an overview of 100 to 300 words, and one for each section', () => {
		const [overview, ...sections] = notes.map((n) => String(n.parameters.content));
		expect(overview).toMatch(/^### How it works\n[\s\S]*\n### Setup\n/);
		expect(words(overview)).toBeGreaterThanOrEqual(100);
		expect(words(overview)).toBeLessThanOrEqual(300);
		expect(sections.length).toBeGreaterThanOrEqual(2);
		for (const section of sections) {
			expect(section).toMatch(/^## /);
			expect(words(section)).toBeLessThan(50);
		}
	});

	it("keeps to the glossary's words", () => {
		const read = [
			template.name,
			...working.map((n) => n.name),
			...notes.map((n) => String(n.parameters.content)),
		].join('\n');
		expect(read).not.toMatch(/[–—;]/);
		expect(read).not.toMatch(/\b(issues?|tasks?|states?|stages?|sprints?|users?)\b/i);
	});
});
