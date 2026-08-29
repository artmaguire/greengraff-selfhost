/**
 * Immich → greengraff sync.
 *
 * At the cutoff before each refresh boundary, we download the images from
 * the configured Immich albums into a per-collection STAGING_DIR. At the
 * boundary itself, `promoteStaging()` swaps staging into the live DATA_DIR
 * (backing up the previous set first). This two-phase approach means the
 * heavy downloading happens *before* the drop, so the swap is instant.
 *
 * The sync always downloads fresh from Immich (no reuse of existing files).
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { config } from './config';
import {
	listAlbums,
	getAlbumAssets,
	downloadAsset,
	downloadRendition,
	type ImmichAlbum
} from './immich';
import { unseen, markFeatured } from './featured';

// Formats the app can display + the local sharp build can process directly.
const WEB_NATIVE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.tiff']);
const IMAGE_EXT = new Set([...WEB_NATIVE_EXT, '.avif', '.heic', '.heif']);

// How many asset downloads run at once. Balances speed vs. load on Immich.
const DOWNLOAD_CONCURRENCY = 4;

/** Fisher–Yates in-place shuffle. */
function shuffle<T>(arr: T[]): T[] {
	for (let i = arr.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[arr[i], arr[j]] = [arr[j], arr[i]];
	}
	return arr;
}

/** Run `fn` over `items` with at most `limit` in flight at a time. Passes the
 *  item's index so callers can preserve/encode ordering. */
async function mapPool<T>(
	items: T[],
	limit: number,
	fn: (item: T, index: number) => Promise<void>
): Promise<void> {
	let i = 0;
	const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
		while (i < items.length) {
			const idx = i++;
			await fn(items[idx], idx);
		}
	});
	await Promise.all(workers);
}

function safeName(name: string): string {
	// Keep the extension; sanitise the rest to avoid path issues.
	const ext = path.extname(name);
	const base = path.basename(name, ext).replace(/[^a-zA-Z0-9._-]+/g, '_');
	const cleanExt = IMAGE_EXT.has(ext.toLowerCase()) ? ext : '.jpg';
	return `${base || 'photo'}${cleanExt}`;
}

/** Pick which albums to sync, honouring IMMICH_ALBUMS order + MAX_COLLECTIONS. */
async function selectAlbums(): Promise<ImmichAlbum[]> {
	const albums = await listAlbums();
	const configured = config.immichAlbums
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);

	let selected: ImmichAlbum[];
	if (configured.length > 0) {
		// Preserve the configured order; match names case-insensitively. On a
		// name collision (e.g. two "Film" albums), prefer the smaller one —
		// the curated monthly albums are intentionally small, and this avoids
		// accidentally pulling a huge legacy album of the same name.
		selected = configured
			.map((name) => {
				const matches = albums.filter((a) => a.albumName.toLowerCase() === name.toLowerCase());
				if (matches.length === 0) {
					console.warn(`[greengraff] Immich album not found: "${name}"`);
					return undefined;
				}
				if (matches.length > 1) {
					matches.sort((a, b) => a.assetCount - b.assetCount);
					console.warn(
						`[greengraff] multiple albums named "${name}" — using the smallest (${matches[0].assetCount} assets)`
					);
				}
				return matches[0];
			})
			.filter((a): a is ImmichAlbum => Boolean(a));
	} else {
		// All albums, alphabetical, favourites pinned first.
		selected = [...albums].sort((a, b) =>
			a.albumName.localeCompare(b.albumName, undefined, { numeric: true })
		);
		const fav = config.favouritesFolder.trim().toLowerCase();
		if (fav) {
			const idx = selected.findIndex((a) => a.albumName.toLowerCase() === fav);
			if (idx > 0) selected.unshift(selected.splice(idx, 1)[0]);
		}
	}
	return selected.slice(0, config.maxCollections);
}

/**
 * Sync the selected Immich albums into STAGING_DIR/<Album Name>/.
 *
 * Freshness + efficiency:
 *  - Excludes assets already featured (persistent history) so re-adding the
 *    same photo won't show it again. (Disabled if EXCLUDE_FEATURED=false.)
 *  - Reuses files already on disk (staging or live) matched by asset id, so
 *    unchanged photos are never re-downloaded.
 *
 * Files are named `{assetId}__{name}` — the full, stable Immich asset id is
 * the prefix, so we can dedup/reuse and record what's been featured.
 */
export async function syncToStaging(): Promise<{
	albums: number;
	downloaded: number;
	reused: number;
}> {
	const albums = await selectAlbums();

	// Fresh staging; we rebuild it from reuse + new downloads.
	await fs.rm(config.stagingDir, { recursive: true, force: true });
	await fs.mkdir(config.stagingDir, { recursive: true });

	const per = config.maxPerCollection;
	let downloaded = 0;
	let reused = 0;

	for (const album of albums) {
		const all = await getAlbumAssets(album.id);

		// Eligible = not yet featured (unless freshness is disabled). Newest
		// first is already the album order; take up to `per`.
		let eligible = all;
		if (config.excludeFeatured) {
			const ids = all.map((a) => a.id);
			const unseenSet = await unseen(ids);
			eligible = all.filter((a) => unseenSet.has(a.id));
		}
		const assets = shuffle(eligible.slice(0, per));

		// Skip empty collections entirely — they won't appear in the drop.
		if (assets.length === 0) {
			console.log(`[greengraff] "${album.albumName}": no new photos — skipped`);
			continue;
		}

		const dir = path.join(config.stagingDir, album.albumName);
		await fs.mkdir(dir, { recursive: true });

		// Index files already on disk by full asset id (live set + staging),
		// so we can reuse instead of re-downloading.
		const onDisk = await indexByAssetId(album.albumName);

		let albDownloaded = 0;
		let albReused = 0;

		// Process assets with bounded concurrency (faster than one-at-a-time,
		// gentle on the Immich server). The shuffled index is encoded in the
		// filename so the display order is the shuffle, independent of mtime.
		await mapPool(assets, DOWNLOAD_CONCURRENCY, async (asset, index) => {
			const order = String(index).padStart(3, '0');
			const existing = onDisk.get(asset.id);
			if (existing) {
				// Reuse: copy the existing file across (preserve mtime so the
				// derivative cache keys still match — no reprocessing), but under
				// the new order-prefixed name so it lands in its shuffled slot.
				try {
					const st = await fs.stat(existing);
					// Strip any old order prefix from the source's base name.
					const srcBase = path.basename(existing).replace(/^\d{3}__/, '');
					const dest = path.join(dir, `${order}__${srcBase}`);
					await fs.copyFile(existing, dest);
					await fs.utimes(dest, st.atime, st.mtime);
					reused++;
					albReused++;
					return;
				} catch {
					/* fall through to download */
				}
			}
			try {
				const ext = path.extname(asset.originalFileName).toLowerCase();
				const webNative = WEB_NATIVE_EXT.has(ext);
				// Web-native → original (full quality). HEIC/HEIF/AVIF → Immich's
				// transcoded JPEG (the local sharp build can't decode HEIC).
				const bytes = webNative
					? await downloadAsset(asset.id)
					: await downloadRendition(asset.id, 'preview');
				const outExt = webNative ? ext : '.jpg';
				const sn = safeName(asset.originalFileName);
				const base = path.basename(sn, path.extname(sn));
				const fname = `${order}__${asset.id}__${base}${outExt}`;
				await fs.writeFile(path.join(dir, fname), bytes);
				downloaded++;
				albDownloaded++;
			} catch (err) {
				console.error(`[greengraff] failed to download asset ${asset.id}:`, err);
			}
		});

		console.log(
			`[greengraff] "${album.albumName}": ${albDownloaded} downloaded, ${albReused} reused`
		);
	}

	return { albums: albums.length, downloaded, reused };
}

/** The asset id encoded in a greengraff filename.
 *  Format: `{order}__{assetId}__{name}` — the asset id is the middle segment. */
export function assetIdFromFilename(filename: string): string | null {
	const parts = filename.split('__');
	// [order, assetId, ...nameParts]
	return parts.length >= 3 ? parts[1] : null;
}

/** Map asset id → absolute path, for files already in the live set or staging
 *  for this album (used to reuse instead of re-downloading). */
async function indexByAssetId(albumName: string): Promise<Map<string, string>> {
	const map = new Map<string, string>();
	for (const baseDir of [config.dataDir, config.stagingDir]) {
		const dir = path.join(baseDir, albumName);
		try {
			for (const f of await fs.readdir(dir)) {
				const id = assetIdFromFilename(f);
				if (id) map.set(id, path.join(dir, f));
			}
		} catch {
			/* dir may not exist */
		}
	}
	return map;
}

/**
 * Promote staging → live, as atomically as the filesystem allows.
 *
 * Instead of deleting DATA_DIR and rebuilding it in place (which leaves the
 * site empty if the process dies mid-move), we:
 *   1. collect the promoted asset ids for the featured log,
 *   2. rename the current live dir aside (data/collections.old-<ts>),
 *   3. rename staging → live in a single operation,
 *   4. delete the old dir.
 * If anything fails before step 3, the original live set is untouched.
 * Returns true if promoted.
 */
export async function promoteStaging(): Promise<boolean> {
	let staged: string[] = [];
	try {
		staged = await fs.readdir(config.stagingDir);
	} catch {
		return false; // nothing staged
	}
	if (staged.length === 0) return false;

	// Collect promoted asset ids (for the featured history) before moving.
	const promotedIds: string[] = [];
	for (const name of staged) {
		try {
			for (const f of await fs.readdir(path.join(config.stagingDir, name))) {
				const id = assetIdFromFilename(f);
				if (id) promotedIds.push(id);
			}
		} catch {
			/* ignore */
		}
	}

	const parent = path.dirname(config.dataDir);
	const oldDir = path.join(parent, `.${path.basename(config.dataDir)}.old-${Date.now()}`);

	// Move the current live dir aside (if it exists). Keep it until the new
	// set is safely in place, so a failure here leaves live intact.
	let movedOld = false;
	try {
		await fs.rename(config.dataDir, oldDir);
		movedOld = true;
	} catch {
		/* dataDir may not exist yet — that's fine */
	}

	try {
		// Atomically move staging into place as the new live dir.
		await fs.rename(config.stagingDir, config.dataDir);
	} catch (err) {
		// Roll back: restore the old live dir so the site isn't left empty.
		if (movedOld) {
			try {
				await fs.rename(oldDir, config.dataDir);
			} catch {
				/* best effort */
			}
		}
		throw err;
	}

	// New set is live — clean up the old dir in the background.
	if (movedOld) {
		await fs.rm(oldDir, { recursive: true, force: true }).catch(() => {});
	}

	// Persist the featured history so re-adds don't resurface these photos.
	if (promotedIds.length > 0) {
		await markFeatured(promotedIds);
	}
	return true;
}

