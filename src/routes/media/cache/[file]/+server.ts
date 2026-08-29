/**
 * Serves cached image derivatives from CACHE_DIR. Access is already gated
 * by hooks.server.ts (returns 403 for unauthed users). Files are content-
 * hashed and immutable, so we cache aggressively.
 */
import { error } from '@sveltejs/kit';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { config } from '$lib/server/config';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params }) => {
	const file = params.file;
	// Prevent path traversal: only allow a bare hashed filename.
	if (!file || file.includes('/') || file.includes('..') || !/^[a-f0-9]+\.jpg$/.test(file)) {
		throw error(400, 'Bad request');
	}
	const full = path.join(config.cacheDir, file);
	let data: Buffer;
	try {
		data = await fs.readFile(full);
	} catch {
		throw error(404, 'Not found');
	}
	return new Response(new Uint8Array(data), {
		headers: {
			'Content-Type': 'image/jpeg',
			'Cache-Control': 'private, max-age=86400, immutable',
			'Content-Disposition': 'inline'
		}
	});
};
