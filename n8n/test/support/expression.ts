// Resolves a credential's parameter value with n8n's own expression engine, as n8n does when it builds the sign-in and
// test calls. A value starting with = is an expression, and names such as $self and $credentials come from scope.
import type { IWorkflowDataProxyData } from 'n8n-workflow';
import { Expression } from 'n8n-workflow';

const engine = new Expression('UTC');

export function evaluate(value: unknown, scope: Record<string, unknown>): string {
	const resolved = engine.resolveSimpleParameterValue(
		value as string,
		{ ...scope } as unknown as IWorkflowDataProxyData,
	);
	return String(resolved);
}
