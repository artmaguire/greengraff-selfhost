/**
 * Featured-history log.
 *
 * Records every Immich asset id that has already been shown on the site, so
 * that re-adding the same photo to an album (or leaving old photos in it)
 * won't feature it again. Immich asset ids are stable UUIDs that persist
 * across restarts, so this log is reliable.
 *
 * Stored as JSON: { "featured": ["<assetId>", ...] }. Delete the file (or set
 * EXCLUDE_FEATURED=false) to reset and make all album photos eligible again.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { config } from './config';

let cache: Set<string> | null = null;

async function load(): Promise<Set<string>> {
	if (cache) return cache;
	try {
		const raw = await fs.readFile(config.featuredHistoryFile, 'utf8');
		const data = JSON.parse(raw) as { featured?: string[] };
		cache = new Set(data.featured ?? []);
	} catch {
		cache = new Set();
	}
	return cache;
}

/** True if this asset has already been featured. */
export async function isFeatured(assetId: string): Promise<boolean> {
	return (await load()).has(assetId);
}

/** Filter a list of asset ids down to those not yet featured. */
export async function unseen(assetIds: string[]): Promise<Set<string>> {
	const seen = await load();
	return new Set(assetIds.filter((id) => !seen.has(id)));
}

/** Record asset ids as featured (persisted to disk). */
export async function markFeatured(assetIds: string[]): Promise<void> {
	const seen = await load();
	for (const id of assetIds) seen.add(id);
	await fs.mkdir(path.dirname(config.featuredHistoryFile), { recursive: true });
	await fs.writeFile(
		config.featuredHistoryFile,
		JSON.stringify({ featured: [...seen] }, null, 0),
		'utf8'
	);
}

/** Reset the featured history (all photos become eligible again). */
export async function resetFeatured(): Promise<void> {
	cache = new Set();
	try {
		await fs.rm(config.featuredHistoryFile, { force: true });
	} catch {
		/* ignore */
	}
}
