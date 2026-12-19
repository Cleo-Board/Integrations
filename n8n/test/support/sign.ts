// Signs a body the Standard Webhooks way, as Cleo Board does, so the trigger's check can be tested end to end.
import { createHmac, randomBytes } from 'node:crypto';

export function newSecret(): string {
	return `whsec_${randomBytes(24).toString('base64')}`;
}

export function sign(secret: string, id: string, timestamp: number, rawBody: string): string {
	const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
	return createHmac('sha256', key).update(`${id}.${timestamp}.${rawBody}`).digest('base64');
}

/** The three headers Cleo Board sends with a webhook event. */
export function signedHeaders(
	secret: string,
	rawBody: string,
	timestamp = Math.floor(Date.now() / 1000),
) {
	const id = 'msg_2zNw1xJzK8QbLk0c';
	return {
		'webhook-id': id,
		'webhook-timestamp': String(timestamp),
		'webhook-signature': `v1,${sign(secret, id, timestamp, rawBody)}`,
	};
}
