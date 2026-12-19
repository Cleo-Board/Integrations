'use strict';

// Checks a webhook event's Standard Webhooks signature: webhook-signature holds one or more "v1,{base64}", each an
// HMAC-SHA256, keyed by the base64-decoded part of the secret after whsec_, over "{webhook-id}.{webhook-timestamp}.{body}".

const crypto = require('crypto');

const TOLERANCE_SECONDS = 5 * 60;

/**
 * A header from Zapier's bundle.rawRequest.headers, whatever its case. Zapier names every header but Content-Length
 * and Content-Type Http-{Camel-Case}, so webhook-id arrives as Http-Webhook-Id.
 */
function header(headers, name) {
  const wanted = [name.toLowerCase(), `http-${name.toLowerCase()}`];
  for (const [key, value] of Object.entries(headers || {})) {
    if (wanted.includes(key.toLowerCase())) {
      return Array.isArray(value) ? value[0] : value;
    }
  }
  return undefined;
}

function secretKey(secret) {
  const text = String(secret || '');
  return Buffer.from(text.startsWith('whsec_') ? text.slice('whsec_'.length) : text, 'base64');
}

/** The v1 signature of a body, as Cleo Board makes it. */
function sign(secret, id, timestamp, body) {
  return crypto.createHmac('sha256', secretKey(secret)).update(`${id}.${timestamp}.${body}`).digest('base64');
}

function sameText(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/**
 * Why a webhook event's body cannot be trusted, or null when its signature matches and its timestamp is within five
 * minutes of now.
 */
function whyRefused({ secret, headers, body, now = Date.now() }) {
  if (!secret) {
    return 'Zapier holds no signing secret for this trigger. Switch the Zap off and on again.';
  }
  const id = header(headers, 'webhook-id');
  const timestamp = header(headers, 'webhook-timestamp');
  const signatures = header(headers, 'webhook-signature');
  if (!id || !timestamp || !signatures || typeof body !== 'string') {
    return 'The webhook event came without a Standard Webhooks signature.';
  }
  const seconds = Number(timestamp);
  if (!Number.isFinite(seconds) || Math.abs(now / 1000 - seconds) > TOLERANCE_SECONDS) {
    return 'The webhook event was signed more than five minutes from now.';
  }
  const expected = sign(secret, id, timestamp, body);
  const matches = String(signatures)
    .split(' ')
    .filter(part => part.startsWith('v1,'))
    .some(part => sameText(part.slice(3), expected));
  return matches ? null : "The webhook event's signature does not match this trigger's signing secret.";
}

module.exports = { header, sign, whyRefused, TOLERANCE_SECONDS };
