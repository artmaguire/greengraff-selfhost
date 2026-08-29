/**
 * Central configuration, driven entirely by environment variables.
 * Every value has a sensible default so the app runs out-of-the-box.
 *
 * Uses SvelteKit's $env/dynamic/private so values are read from the process
 * environment AND from a local .env file during `vite dev`/`vite preview`.
 */
import { env } from '$env/dynamic/private';

export type Cadence = 'weekly' | 'biweekly' | 'monthly';

function str(name: string, fallback: string): string {
	const v = env[name];
	return v === undefined || v === '' ? fallback : v;
}

function int(name: string, fallback: number): number {
	const v = env[name];
	if (v === undefined || v === '') return fallback;
	const n = Number.parseInt(v, 10);
	return Number.isFinite(n) ? n : fallback;
}

function bool(name: string, fallback: boolean): boolean {
	const v = env[name];
	if (v === undefined || v === '') return fallback;
	return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}

export const config = {
	/** Where user collections live (each subfolder = one collection). */
	dataDir: str('DATA_DIR', 'data/collections'),

	/** Where generated thumbnails/full-size derivatives are cached. */
	cacheDir: str('CACHE_DIR', 'data/cache'),

	/** Where monthly snapshots are archived before a refresh. */
	backupDir: str('BACKUP_DIR', 'data/backups'),

	/**
	 * Name of the folder to showcase first as the larger "hero" section.
	 * Matched case-insensitively against the collection folder names. If the
	 * folder exists it is always rendered first; otherwise the first
	 * alphabetical collection is used.
	 */
	favouritesFolder: str('FAVOURITES_FOLDER', 'Monthly Favourites'),

	/** Collection constraints. */
	minCollections: 1,
	maxCollections: int('MAX_COLLECTIONS', 5),

	/**
	 * Minimum total photos across all collections for a drop to be shown. If a
	 * drop has fewer than this, the site shows the empty "awaiting next drop"
	 * state instead of a near-empty page.
	 */
	minTotalPhotos: int('MIN_TOTAL_PHOTOS', 3),

	/** Max images shown per collection (extras ignored, newest first). */
	maxPerCollection: int('MAX_PER_COLLECTION', 10),

	/** Refresh cadence for the countdown + rotation. */
	cadence: str('REFRESH_CADENCE', 'monthly') as Cadence,

	/** Whether to snapshot the current set into BACKUP_DIR before refresh. */
	backupOnRefresh: bool('BACKUP_ON_REFRESH', true),

	/** How many timestamped backups to keep (older ones are pruned). */
	backupKeep: int('BACKUP_KEEP', 12),

	/** Passphrase gate. If empty, the gate is disabled. */
	passphrase: str('SITE_PASSPHRASE', ''),
	passphraseQuestion: str('SITE_PASSPHRASE_QUESTION', "What's my middle name?"),

	/** Derivative sizes (longest edge, px). */
	thumbMaxEdge: int('THUMB_MAX_EDGE', 800),
	fullMaxEdge: int('FULL_MAX_EDGE', 2400),
	jpegQuality: int('JPEG_QUALITY', 82),

	/**
	 * Source mode:
	 *   'folder' (default) — collections are the subfolders of DATA_DIR.
	 *   'immich'           — collections are synced from Immich albums into
	 *                        DATA_DIR at the cutoff before each refresh.
	 */
	source: str('SOURCE', 'folder') as 'folder' | 'immich',

	/** Immich connection (only used when SOURCE=immich). */
	immichUrl: str('IMMICH_URL', ''),
	immichApiKey: str('IMMICH_API_KEY', ''),

	/**
	 * Which Immich albums become collections. Comma-separated album names,
	 * in display order. Empty = use all albums (alphabetical, favourites
	 * pinned first), capped at MAX_COLLECTIONS.
	 */
	immichAlbums: str('IMMICH_ALBUMS', ''),

	/** Where next month's photos are downloaded before the boundary swap. */
	stagingDir: str('STAGING_DIR', 'data/staging'),

	/**
	 * File recording every Immich asset id that has already been featured, so
	 * re-adding photos to the same album won't show them again. Delete this
	 * file to reset the history (all album photos become eligible again).
	 */
	featuredHistoryFile: str('FEATURED_HISTORY_FILE', 'data/featured.json'),

	/**
	 * If true, exclude already-featured assets from future drops (freshness).
	 * If false, the newest photos always show even if seen before.
	 */
	excludeFeatured: bool('EXCLUDE_FEATURED', true),

	/**
	 * Minutes before the refresh boundary at which greengraff downloads the
	 * next set from Immich into staging. Default 10.
	 */
	syncCutoffMinutes: int('SYNC_CUTOFF_MINUTES', 10),

	/**
	 * Demo mode: if > 0, ignore the calendar cadence and instead set the next
	 * refresh to N minutes from server start, running the cutoff sync and the
	 * drop on that compressed timeline. For testing the full end-to-end flow.
	 * 0 = disabled (normal calendar scheduling).
	 */
	demoMinutes: int('DEMO_MINUTES', 0)
};

export function authEnabled(): boolean {
	return config.passphrase.trim().length > 0;
}

export function immichEnabled(): boolean {
	return (
		config.source === 'immich' &&
		config.immichUrl.trim().length > 0 &&
		config.immichApiKey.trim().length > 0
	);
}
