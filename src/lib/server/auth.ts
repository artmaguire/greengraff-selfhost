/**
 * Passphrase gate. A single shared secret (e.g. "what's my middle name?").
 * On success we set a signed, HTTP-only cookie so friends only answer once.
 * If SITE_PASSPHRASE is empty, the gate is disabled entirely.
 */
import crypto from 'node:crypto';
import { config, authEnabled } from './config';

const COOKIE_NAME = 'gg_auth';

/** Deterministic token derived from the passphrase (rotates if it changes). */
function expectedToken(): string {
	return crypto.createHash('sha256').update(`gg:${config.passphrase}`).digest('hex');
}

export function checkPassphrase(answer: string): boolean {
	if (!authEnabled()) return true;
	const a = Buffer.from(answer.trim().toLowerCase());
	const b = Buffer.from(config.passphrase.trim().toLowerCase());
	if (a.length !== b.length) return false;
	return crypto.timingSafeEqual(a, b);
}

export function cookieName(): string {
	return COOKIE_NAME;
}

export function authCookieValue(): string {
	return expectedToken();
}

export function isValidCookie(value: string | undefined): boolean {
	if (!authEnabled()) return true;
	if (!value) return false;
	const expected = expectedToken();
	const a = Buffer.from(value);
	const b = Buffer.from(expected);
	if (a.length !== b.length) return false;
	return crypto.timingSafeEqual(a, b);
}
