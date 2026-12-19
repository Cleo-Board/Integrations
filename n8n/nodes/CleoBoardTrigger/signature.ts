import { createHmac, timingSafeEqual } from 'crypto';

/** How far a webhook event's timestamp may be from now, in seconds, before it is refused. */
export const TIMESTAMP_TOLERANCE_SECONDS = 5 * 60;

export interface SignedDelivery {
	/** The signing secret Make a webhook answered, starting whsec_. */
	secret: unknown;
	/** The webhook-id header. */
	id: unknown;
	/** The webhook-timestamp header, in seconds since 1970. */
	timestamp: unknown;
	/** The webhook-signature header: one or more v1,{base64} separated by spaces. */
	signature: unknown;
	/** The body exactly as it arrived. */
	rawBody: Buffer | string | undefined;
	/** Now, in seconds since 1970. */
	nowSeconds: number;
}

export type Verdict = { ok: true } | { ok: false; reason: string };

/**
 * Checks a webhook event the Standard Webhooks way: each v1 signature is an HMAC-SHA256, keyed with the base64-decoded
 * part of the secret after whsec_, over {webhook-id}.{webhook-timestamp}.{raw body}. One must match, and the
 * timestamp must be within five minutes of now.
 */
export function verifySignature(delivery: SignedDelivery): Verdict {
	const secret = text(delivery.secret);
	if (secret === undefined) {
		return {
			ok: false,
			reason: 'This trigger has no signing secret. Switch the workflow off and on again.',
		};
	}
	const id = text(delivery.id);
	const timestamp = text(delivery.timestamp);
	const signature = text(delivery.signature);
	if (id === undefined || timestamp === undefined || signature === undefined) {
		return {
			ok: false,
			reason: 'The webhook-id, webhook-timestamp or webhook-signature header is missing.',
		};
	}
	if (!/^\d+$/.test(timestamp)) {
		return { ok: false, reason: 'The webhook-timestamp header is not a number of seconds.' };
	}
	if (Math.abs(delivery.nowSeconds - Number(timestamp)) > TIMESTAMP_TOLERANCE_SECONDS) {
		return { ok: false, reason: 'The webhook-timestamp is more than five minutes from now.' };
	}
	if (delivery.rawBody === undefined) {
		return { ok: false, reason: 'The body of the webhook event could not be read.' };
	}

	const key = Buffer.from(
		secret.startsWith('whsec_') ? secret.slice('whsec_'.length) : secret,
		'base64',
	);
	const body =
		typeof delivery.rawBody === 'string' ? Buffer.from(delivery.rawBody, 'utf8') : delivery.rawBody;
	const expected = createHmac('sha256', key)
		.update(Buffer.concat([Buffer.from(`${id}.${timestamp}.`, 'utf8'), body]))
		.digest();

	const matches = signature
		.split(' ')
		.filter((part) => part.startsWith('v1,'))
		.some((part) => {
			const given = Buffer.from(part.slice('v1,'.length), 'base64');
			return given.length === expected.length && timingSafeEqual(given, expected);
		});
	return matches
		? { ok: true }
		: { ok: false, reason: 'The webhook-signature matches no signature of this body.' };
}

function text(value: unknown): string | undefined {
	const single = Array.isArray(value) ? value[0] : value;
	if (typeof single !== 'string') return undefined;
	const trimmed = single.trim();
	return trimmed === '' ? undefined : trimmed;
}
