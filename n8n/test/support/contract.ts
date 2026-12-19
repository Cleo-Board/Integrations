// What the public API publishes, read through scripts/contract.mjs, plus a small checker for the request bodies the
// package sends and the answers the fake Cleo Board gives, against the schemas in contract/openapi-v1.json.
import {
	events,
	hasCall,
	openApi,
	publicApiEvents,
	scopesFor,
} from '../../../scripts/contract.mjs';

export { events, hasCall, openApi, publicApiEvents, scopesFor };

type Schema = Record<string, unknown>;

const PREFIX = '/api/public/v1';

function operation(method: string, template: string): Schema {
	const op = openApi.paths[`${PREFIX}${template}`]?.[method.toLowerCase()];
	if (op === undefined) throw new Error(`The contract has no ${method} ${template}.`);
	return op as Schema;
}

function resolve(schema: Schema | undefined): Schema | undefined {
	if (schema === undefined) return undefined;
	if (typeof schema.$ref === 'string') {
		const name = schema.$ref.replace('#/components/schemas/', '');
		return resolve(openApi.components.schemas[name] as Schema);
	}
	if (Array.isArray(schema.allOf) && schema.allOf.length === 1) {
		return resolve(schema.allOf[0] as Schema);
	}
	return schema;
}

/** The schema of a call's JSON request body. */
export function requestSchema(method: string, template: string): Schema | undefined {
	const body = operation(method, template).requestBody as Schema | undefined;
	const content = body?.content as Record<string, { schema: Schema }> | undefined;
	return resolve(content?.['application/json']?.schema);
}

/** The schema of a call's JSON answer for one status code. */
export function responseSchema(
	method: string,
	template: string,
	status: number,
): Schema | undefined {
	const responses = operation(method, template).responses as Record<string, Schema>;
	const content = responses[String(status)]?.content as
		| Record<string, { schema: Schema }>
		| undefined;
	return resolve(content?.['application/json']?.schema);
}

/** The status codes a call is documented to answer. */
export function documentedStatuses(method: string, template: string): number[] {
	return Object.keys(operation(method, template).responses as Schema).map(Number);
}

/** What is wrong with a value against a schema: unknown or missing members, wrong types, values outside an enum. */
export function problems(schema: Schema | undefined, value: unknown, at = 'body'): string[] {
	const s = resolve(schema);
	if (s === undefined) return [];
	if (value === null) return s.nullable === true ? [] : [`${at} is null`];
	if (Array.isArray(s.enum)) {
		return s.enum.includes(value)
			? []
			: [`${at} is ${JSON.stringify(value)}, not one of ${s.enum.join(', ')}`];
	}
	switch (s.type) {
		case 'object': {
			if (typeof value !== 'object' || Array.isArray(value)) return [`${at} is not an object`];
			const found: string[] = [];
			const properties = (s.properties ?? {}) as Record<string, Schema>;
			const record = value as Record<string, unknown>;
			for (const name of (s.required ?? []) as string[]) {
				if (!(name in record)) found.push(`${at}.${name} is missing`);
			}
			for (const [name, member] of Object.entries(record)) {
				if (properties[name] === undefined) {
					if (s.additionalProperties === false) found.push(`${at}.${name} is not in the schema`);
					continue;
				}
				found.push(...problems(properties[name], member, `${at}.${name}`));
			}
			return found;
		}
		case 'array':
			if (!Array.isArray(value)) return [`${at} is not an array`];
			return value.flatMap((entry, i) => problems(s.items as Schema, entry, `${at}[${i}]`));
		case 'string':
			return typeof value === 'string' ? [] : [`${at} is not a string`];
		case 'boolean':
			return typeof value === 'boolean' ? [] : [`${at} is not a boolean`];
		case 'integer':
		case 'number':
			return typeof value === 'number' ? [] : [`${at} is not a number`];
		default:
			return [];
	}
}
