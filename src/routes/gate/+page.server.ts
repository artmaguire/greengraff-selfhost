import { fail, redirect } from '@sveltejs/kit';
import { authEnabled, config } from '$lib/server/config';
import { authCookieValue, checkPassphrase, cookieName } from '$lib/server/auth';
import { retryAfterMs, recordFailure, clearAttempts } from '$lib/server/ratelimit';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	// If the gate is disabled or already authed, skip straight in.
	if (!authEnabled() || locals.authed) {
		throw redirect(303, url.searchParams.get('next') || '/');
	}
	return { question: config.passphraseQuestion };
};

/** Best-effort client key: first X-Forwarded-For hop (proxy) or socket addr. */
function clientKey(request: Request, getClientAddress: () => string): string {
	const xff = request.headers.get('x-forwarded-for');
	if (xff) return xff.split(',')[0].trim();
	try {
		return getClientAddress();
	} catch {
		return 'unknown';
	}
}

export const actions: Actions = {
	default: async ({ request, cookies, url, getClientAddress }) => {
		const key = clientKey(request, getClientAddress);

		// Rate limit: too many recent failures → refuse without checking.
		const wait = retryAfterMs(key);
		if (wait > 0) {
			return fail(429, {
				error: `Too many attempts. Try again in ${Math.ceil(wait / 60000)} min.`
			});
		}

		const form = await request.formData();
		const answer = String(form.get('answer') ?? '');

		if (!checkPassphrase(answer)) {
			recordFailure(key);
			return fail(401, { error: 'Not quite. Try again.' });
		}

		// Success — clear the client's failure record and issue the cookie.
		clearAttempts(key);
		// Only mark the cookie Secure on real HTTPS. On plain-HTTP LAN/testing
		// a Secure cookie is silently dropped by the browser, which would leave
		// the user stuck at the gate. Honour the proxy's forwarded proto too.
		const isHttps =
			url.protocol === 'https:' ||
			request.headers.get('x-forwarded-proto')?.split(',')[0].trim() === 'https';
		cookies.set(cookieName(), authCookieValue(), {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: isHttps,
			maxAge: 60 * 60 * 24 * 90 // 90 days
		});

		throw redirect(303, url.searchParams.get('next') || '/');
	}
};
