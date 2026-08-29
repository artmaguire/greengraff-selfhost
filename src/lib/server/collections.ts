/**
 * Collection scanner + image derivative pipeline.
 *
 * Source of truth is the filesystem: each subfolder of DATA_DIR is a
 * collection, and its name is the display title. For every image we read
 * intrinsic dimensions with sharp (no manual width/height anywhere) and
 * generate cached thumbnail + full-size derivatives on demand.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { config } from './config';
import type { Collection, Photo } from '$lib/types';

const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif', '.tiff']);

export function slugify(name: string): string {
	return name
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '') || 'collection';
}

async function listImageFiles(dir: string): Promise<string[]> {
	let entries: string[] = [];
	try {
		entries = await fs.readdir(dir);
	} catch {
		return [];
	}
	const files: { name: string; mtime: number }[] = [];
	for (const name of entries) {
		if (name.startsWith('.')) continue;
		if (!IMAGE_EXT.has(path.extname(name).toLowerCase())) continue;
		try {
			const st = await fs.stat(path.join(dir, name));
			if (st.isFile()) files.push({ name, mtime: st.mtimeMs });
		} catch {
			/* ignore unreadable entries */
		}
	}
	// Immich-synced files carry a `NNN__` order prefix (a shuffled sequence set
	// at sync time). When present, sort by it so the display order matches the
	// shuffle. Otherwise (folder mode / manual files) fall back to newest-first.
	const orderPrefix = (n: string) => {
		const m = n.match(/^(\d{3})__/);
		return m ? Number.parseInt(m[1], 10) : null;
	};
	files.sort((a, b) => {
		const oa = orderPrefix(a.name);
		const ob = orderPrefix(b.name);
		if (oa !== null && ob !== null) return oa - ob;
		if (oa !== null) return -1;
		if (ob !== null) return 1;
		return b.mtime - a.mtime; // newest first
	});
	return files.map((f) => f.name);
}

async function listCollectionDirs(): Promise<string[]> {
	let entries: string[] = [];
	try {
		entries = await fs.readdir(config.dataDir);
	} catch {
		return [];
	}
	const dirs: string[] = [];
	for (const name of entries) {
		if (name.startsWith('.')) continue;
		try {
			const st = await fs.stat(path.join(config.dataDir, name));
			if (st.isDirectory()) dirs.push(name);
		} catch {
			/* ignore */
		}
	}
	// Alphabetical first...
	dirs.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
	// ...then pin the configured favourites folder to the front if present.
	const fav = config.favouritesFolder.trim().toLowerCase();
	if (fav) {
		const idx = dirs.findIndex((d) => d.toLowerCase() === fav);
		if (idx > 0) {
			const [f] = dirs.splice(idx, 1);
			dirs.unshift(f);
		}
	}
	return dirs;
}

/**
 * Ensure at least one collection exists (min 1). If DATA_DIR is empty,
 * seed a single default folder so the site is never blank.
 */
export async function ensureMinCollections(): Promise<void> {
	await fs.mkdir(config.dataDir, { recursive: true });
	const dirs = await listCollectionDirs();
	if (dirs.length === 0) {
		await fs.mkdir(path.join(config.dataDir, 'Monthly Favourites'), { recursive: true });
	}
}

function cacheKey(sourcePath: string, mtimeMs: number, variant: string): string {
	const h = crypto
		.createHash('sha1')
		.update(`${sourcePath}:${mtimeMs}:${variant}`)
		.digest('hex');
	return `${h}.jpg`;
}

/**
 * Produce (and cache) a derivative for a source image, returning the cache
 * filename. Regenerates automatically when the source mtime changes.
 */
async function makeDerivative(
	sourcePath: string,
	mtimeMs: number,
	maxEdge: number,
	variant: string
): Promise<string> {
	await fs.mkdir(config.cacheDir, { recursive: true });
	const outName = cacheKey(sourcePath, mtimeMs, variant);
	const outPath = path.join(config.cacheDir, outName);
	try {
		await fs.access(outPath);
		return outName; // already cached
	} catch {
		/* needs generating */
	}
	await sharp(sourcePath)
		.rotate() // respect EXIF orientation
		.resize(maxEdge, maxEdge, { fit: 'inside', withoutEnlargement: true })
		.jpeg({ quality: config.jpegQuality, mozjpeg: true })
		.toFile(outPath);
	return outName;
}

/**
 * Scan all collections and build the full site model, generating any
 * missing derivatives. Enforces min 1 / max N collections and the
 * per-collection image cap.
 *
 * Results are cached in memory keyed on a signature of the collection files
 * (paths + mtimes). Repeat loads with no filesystem changes return instantly
 * without invoking sharp — this is what keeps navigation snappy.
 */
let scanCache: { signature: string; collections: Collection[] } | null = null;

async function collectionsSignature(): Promise<string> {
	const dirs = (await listCollectionDirs()).slice(0, config.maxCollections);
	const parts: string[] = [];
	for (const dirName of dirs) {
		const dirPath = path.join(config.dataDir, dirName);
		const files = (await listImageFiles(dirPath)).slice(0, config.maxPerCollection);
		for (const file of files) {
			try {
				const st = await fs.stat(path.join(dirPath, file));
				parts.push(`${dirName}/${file}:${st.mtimeMs}`);
			} catch {
				/* ignore */
			}
		}
	}
	return parts.join('|');
}

export async function scanCollections(): Promise<Collection[]> {
	await ensureMinCollections();

	// Fast path: return cached result when nothing on disk changed.
	const signature = await collectionsSignature();
	if (scanCache && scanCache.signature === signature) {
		return scanCache.collections;
	}

	const dirs = (await listCollectionDirs()).slice(0, config.maxCollections);

	const collections: Collection[] = [];
	for (const dirName of dirs) {
		const dirPath = path.join(config.dataDir, dirName);
		const files = (await listImageFiles(dirPath)).slice(0, config.maxPerCollection);
		const slug = slugify(dirName);

		// Process all images in this collection concurrently (measure + both
		// derivatives per image). Preserves order; skips unreadable files.
		const results = await Promise.all(
			files.map(async (file): Promise<Photo | null> => {
				const filePath = path.join(dirPath, file);
				try {
					const st = await fs.stat(filePath);
					const meta = await sharp(filePath).rotate().metadata();
					const width = meta.width ?? 0;
					const height = meta.height ?? 0;
					if (!width || !height) return null;

					const [thumb, full] = await Promise.all([
						makeDerivative(filePath, st.mtimeMs, config.thumbMaxEdge, 'thumb'),
						makeDerivative(filePath, st.mtimeMs, config.fullMaxEdge, 'full')
					]);

					return {
						id: `${slug}/${file}`,
						name: file,
						width,
						height,
						thumb: `/media/cache/${thumb}`,
						src: `/media/cache/${full}`
					};
				} catch {
					return null; // skip unreadable/corrupt image
				}
			})
		);

		const photos = results.filter((p): p is Photo => p !== null);
		// Skip collections with no displayable photos — they're left out entirely.
		if (photos.length === 0) continue;
		collections.push({ slug, title: dirName, photos });
	}

	scanCache = { signature, collections };
	return collections;
}
