/**
 * Minimal in-memory rate limiter for the passphrase gate (defense-in-depth;
 * Cloudflare should also rate-limit /gate at the edge).
 *
 * Tracks failed attempts per client key (IP). After `maxAttempts` failures
 * within `windowMs`, the client is locked out until the window expires.
 * A successful login clears the client's record.
 *
 * In-memory only: resets on restart, and per-process (fine for a single-node
 * self-hosted app). Not a substitute for edge rate limiting, but stops a
 * brute-force against a weak passphrase hitting the origin directly.
 */
const WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_ATTEMPTS = 6;

interface Entry {
	count: number;
	first: number; // window start (ms)
}

const attempts = new Map<string, Entry>();

// Opportunistic cleanup so the map can't grow unbounded.
function sweep(now: number) {
	if (attempts.size < 500) return;
	for (const [key, e] of attempts) {
		if (now - e.first > WINDOW_MS) attempts.delete(key);
	}
}

/** Returns how long (ms) the client is locked out, or 0 if allowed. */
export function retryAfterMs(key: string, now = Date.now()): number {
	const e = attempts.get(key);
	if (!e) return 0;
	if (now - e.first > WINDOW_MS) {
		attempts.delete(key);
		return 0;
	}
	if (e.count >= MAX_ATTEMPTS) {
		return WINDOW_MS - (now - e.first);
	}
	return 0;
}

/** Record a failed attempt. */
export function recordFailure(key: string, now = Date.now()): void {
	sweep(now);
	const e = attempts.get(key);
	if (!e || now - e.first > WINDOW_MS) {
		attempts.set(key, { count: 1, first: now });
	} else {
		e.count += 1;
	}
}

/** Clear a client's record (call on successful login). */
export function clearAttempts(key: string): void {
	attempts.delete(key);
}
