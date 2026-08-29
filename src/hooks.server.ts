import type { Handle } from '@sveltejs/kit';
import { redirect } from '@sveltejs/kit';
import { authEnabled } from '$lib/server/config';
import { cookieName, isValidCookie } from '$lib/server/auth';
import { startScheduler, bootstrapImmich } from '$lib/server/rotation';

// Start the rotation scheduler once, when the server boots, and kick off an
// initial Immich sync if needed (no-op in folder mode).
startScheduler();
bootstrapImmich();

const PUBLIC_PATHS = ['/gate'];

export const handle: Handle = async ({ event, resolve }) => {
	const p = event.url.pathname;

	// Chrome/other tools probe this on every page when DevTools is open.
	// Return an empty 204 to keep the logs clean.
	if (p === '/.well-known/appspecific/com.chrome.devtools.json') {
		return new Response(null, { status: 204 });
	}

	const authed = !authEnabled() || isValidCookie(event.cookies.get(cookieName()));
	event.locals.authed = authed;

	const isPublic = PUBLIC_PATHS.some((base) => p === base || p.startsWith(base + '/'));

	// Gate everything except the gate page and SvelteKit internals.
	if (!authed && !isPublic && !p.startsWith('/_app') && !p.startsWith('/favicon')) {
		// Media requests get a hard 403 (no HTML redirect for <img> requests).
		if (p.startsWith('/media/')) {
			return new Response('Forbidden', { status: 403 });
		}
		throw redirect(303, `/gate?next=${encodeURIComponent(p)}`);
	}

	const response = await resolve(event);

	// ---- Security headers (defense-in-depth) ----
	// Note: the Content-Security-Policy is configured in svelte.config.js so
	// SvelteKit can hash its own inline hydration script. HSTS is set at the
	// reverse proxy / Cloudflare.
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'no-referrer');
	response.headers.set(
		'Permissions-Policy',
		'geolocation=(), microphone=(), camera=(), interest-cohort=()'
	);

	return response;
};
