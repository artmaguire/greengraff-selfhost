/**
 * Immich sync diagnostic / manual trigger.
 *
 *   npm run sync            → download the configured albums into STAGING_DIR
 *                             and print a report (does NOT touch live photos).
 *   npm run sync -- --promote
 *                           → also promote staging into DATA_DIR (backing up
 *                             the current set) and clear the derivative cache,
 *                             i.e. simulate a full month-end drop now.
 *
 * Reads configuration from .env (same vars the app uses). Standalone — does
 * not import the SvelteKit server modules.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';

// ---- tiny .env loader ----
async function loadEnv() {
	try {
		const raw = await fs.readFile('.env', 'utf8');
		for (const line of raw.split('\n')) {
			const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
			if (m && !line.trim().startsWith('#')) {
				const key = m[1];
				let val = m[2];
				if (!(key in process.env)) process.env[key] = val;
			}
		}
	} catch {
		/* no .env — rely on real env */
	}
}
await loadEnv();

const URL = (process.env.IMMICH_URL || '').replace(/\/+$/, '');
const KEY = process.env.IMMICH_API_KEY || '';
const ALBUMS = (process.env.IMMICH_ALBUMS || '')
	.split(',')
	.map((s) => s.trim())
	.filter(Boolean);
const MAX_COLLECTIONS = parseInt(process.env.MAX_COLLECTIONS || '5', 10);
const MAX_PER = parseInt(process.env.MAX_PER_COLLECTION || '30', 10);
const DATA_DIR = process.env.DATA_DIR || 'data/collections';
const STAGING_DIR = process.env.STAGING_DIR || 'data/staging';
const BACKUP_DIR = process.env.BACKUP_DIR || 'data/backups';
const CACHE_DIR = process.env.CACHE_DIR || 'data/cache';
const FAV = (process.env.FAVOURITES_FOLDER || '').trim().toLowerCase();
const FEATURED_FILE = process.env.FEATURED_HISTORY_FILE || 'data/featured.json';
const EXCLUDE_FEATURED = !['0', 'false', 'no', 'off'].includes(
	(process.env.EXCLUDE_FEATURED || 'true').toLowerCase()
);

const promote = process.argv.includes('--promote');
const resetFeatured = process.argv.includes('--reset-featured');

if (!URL || !KEY) {
	console.error('✗ IMMICH_URL and IMMICH_API_KEY must be set (in .env).');
	process.exit(1);
}

/** Fisher–Yates shuffle. */
function shuffle(arr) {
	for (let i = arr.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[arr[i], arr[j]] = [arr[j], arr[i]];
	}
	return arr;
}

const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif', '.tiff', '.heic']);
function safeName(name) {
	const ext = path.extname(name);
	const base = path.basename(name, ext).replace(/[^a-zA-Z0-9._-]+/g, '_');
	const cleanExt = IMAGE_EXT.has(ext.toLowerCase()) ? ext : '.jpg';
	return `${base || 'photo'}${cleanExt}`;
}

async function api(p) {
	const r = await fetch(URL + p, { headers: { 'x-api-key': KEY, Accept: 'application/json' } });
	if (!r.ok) throw new Error(`${p} → ${r.status} ${r.statusText}`);
	return r.json();
}

async function main() {
	console.log(`\ngreengraff · Immich sync\n  server: ${URL}\n`);

	// Featured history (persistent JSON of already-shown asset ids).
	const loadFeatured = async () => {
		try {
			const d = JSON.parse(await fs.readFile(FEATURED_FILE, 'utf8'));
			return new Set(d.featured ?? []);
		} catch {
			return new Set();
		}
	};
	if (resetFeatured) {
		await fs.rm(FEATURED_FILE, { force: true });
		console.log('Reset featured history.\n');
	}
	const featured = await loadFeatured();

	const albums = await api('/api/albums');
	console.log(`Found ${albums.length} albums on the server.`);

	// Select configured albums (smallest wins on name collision).
	let selected;
	if (ALBUMS.length > 0) {
		selected = ALBUMS.map((name) => {
			const m = albums.filter((a) => a.albumName.toLowerCase() === name.toLowerCase());
			if (m.length === 0) {
				console.warn(`  ! album not found: "${name}"`);
				return null;
			}
			if (m.length > 1) {
				m.sort((a, b) => a.assetCount - b.assetCount);
				console.warn(`  ! multiple "${name}" — using smallest (${m[0].assetCount})`);
			}
			return m[0];
		}).filter(Boolean);
	} else {
		selected = [...albums].sort((a, b) =>
			a.albumName.localeCompare(b.albumName, undefined, { numeric: true })
		);
		if (FAV) {
			const i = selected.findIndex((a) => a.albumName.toLowerCase() === FAV);
			if (i > 0) selected.unshift(selected.splice(i, 1)[0]);
		}
	}
	selected = selected.slice(0, MAX_COLLECTIONS);
	console.log(`Syncing ${selected.length} collections:\n`);

	// Index existing files (live + staging) by full asset id for reuse.
	const indexByAssetId = async (albumName) => {
		const map = new Map();
		for (const baseDir of [DATA_DIR, STAGING_DIR]) {
			try {
				for (const f of await fs.readdir(path.join(baseDir, albumName))) {
					// Filename: {order}__{assetId}__{name} → asset id is parts[1].
					const parts = f.split('__');
					if (parts.length >= 3) map.set(parts[1], path.join(baseDir, albumName, f));
				}
			} catch {
				/* ignore */
			}
		}
		return map;
	};

	// Fresh staging (rebuilt from reuse + new downloads).
	await fs.rm(STAGING_DIR, { recursive: true, force: true });
	await fs.mkdir(STAGING_DIR, { recursive: true });

	let total = 0;
	for (const al of selected) {
		const detail = await api(`/api/albums/${al.id}`);
		let imgs = (detail.assets || []).filter((a) => a.type === 'IMAGE');
		// Freshness: drop already-featured assets.
		if (EXCLUDE_FEATURED) imgs = imgs.filter((a) => !featured.has(a.id));
		imgs = shuffle(imgs.slice(0, MAX_PER));
		if (imgs.length === 0) {
			console.log(`  · ${al.albumName.padEnd(28)} no new photos — skipped`);
			continue;
		}
		const dir = path.join(STAGING_DIR, al.albumName);
		await fs.mkdir(dir, { recursive: true });
		const onDisk = await indexByAssetId(al.albumName);
		let dl = 0;
		let reused = 0;
		let order = 0;
		for (const a of imgs) {
			const ord = String(order++).padStart(3, '0');
			try {
				const existing = onDisk.get(a.id);
				if (existing) {
					const srcBase = path.basename(existing).replace(/^\d{3}__/, '');
					await fs.copyFile(existing, path.join(dir, `${ord}__${srcBase}`));
					reused++;
					total++;
					continue;
				}
				const ext = path.extname(a.originalFileName).toLowerCase();
				const webNative = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.tiff'].includes(ext);
				// Web-native → original; HEIC/HEIF/AVIF → Immich's JPEG preview.
				const endpoint = webNative
					? `${URL}/api/assets/${a.id}/original`
					: `${URL}/api/assets/${a.id}/thumbnail?size=preview`;
				const r = await fetch(endpoint, { headers: { 'x-api-key': KEY }, redirect: 'follow' });
				if (!r.ok) throw new Error(`${r.status}`);
				const buf = Buffer.from(await r.arrayBuffer());
				const sn = safeName(a.originalFileName);
				const base = path.basename(sn, path.extname(sn));
				const outExt = webNative ? ext : '.jpg';
				await fs.writeFile(path.join(dir, `${ord}__${a.id}__${base}${outExt}`), buf);
				dl++;
				total++;
			} catch (e) {
				console.error(`    ✗ ${a.originalFileName}: ${e.message}`);
			}
		}
		console.log(`  ✓ ${al.albumName.padEnd(28)} ${dl} downloaded, ${reused} reused`);
	}
	console.log(`\nStaged ${total} photos → ${STAGING_DIR}`);

	if (promote) {
		const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
		// Back up current live set.
		try {
			await fs.cp(DATA_DIR, path.join(BACKUP_DIR, stamp), { recursive: true });
		} catch {
			/* nothing to back up */
		}
		// Collect promoted asset ids, then replace live with staged.
		const promotedIds = [];
		for (const name of await fs.readdir(STAGING_DIR)) {
			try {
				for (const f of await fs.readdir(path.join(STAGING_DIR, name))) {
					// {order}__{assetId}__{name} → asset id is parts[1].
					const parts = f.split('__');
					if (parts.length >= 3) promotedIds.push(parts[1]);
				}
			} catch {
				/* ignore */
			}
		}
		await fs.rm(DATA_DIR, { recursive: true, force: true });
		await fs.mkdir(DATA_DIR, { recursive: true });
		for (const name of await fs.readdir(STAGING_DIR)) {
			await fs.rename(path.join(STAGING_DIR, name), path.join(DATA_DIR, name));
		}
		await fs.rm(STAGING_DIR, { recursive: true, force: true });
		await fs.rm(CACHE_DIR, { recursive: true, force: true });
		// Persist featured history.
		for (const id of promotedIds) featured.add(id);
		await fs.mkdir(path.dirname(FEATURED_FILE), { recursive: true });
		await fs.writeFile(FEATURED_FILE, JSON.stringify({ featured: [...featured] }), 'utf8');
		console.log(`Promoted staging → ${DATA_DIR} (backup: ${BACKUP_DIR}/${stamp}); cache cleared.`);
		console.log(`Featured history now has ${featured.size} assets.`);
		console.log('Restart / reload the site to see the new set.');
	} else {
		console.log('Run with --promote to swap this into the live site now.');
	}
}

main().catch((err) => {
	console.error('\n✗ sync failed:', err.message);
	process.exit(1);
});
