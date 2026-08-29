/**
 * Rotation + backup. On each cadence boundary we optionally snapshot the
 * current photos into BACKUP_DIR (so you can look back on past months),
 * then clear the cache so derivatives regenerate for the new set.
 *
 * NOTE: In folder mode the "new photos" are simply whatever you've placed
 * in each collection folder. Rotation archives the *previous* set for
 * safekeeping; it does not delete your source files unless PRUNE_SOURCE is
 * explicitly enabled (off by default to avoid data loss).
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import cron from 'node-cron';
import { config, immichEnabled, type Cadence } from './config';
import { cronExpression, cutoffCronExpression, isLastDayOfMonth, advanceDemoTarget } from './schedule';
import { syncToStaging, promoteStaging } from './immich-sync';
import { scanCollections } from './collections';

function stamp(): string {
	const d = new Date();
	const p = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

async function copyDir(src: string, dest: string): Promise<void> {
	await fs.mkdir(dest, { recursive: true });
	let entries: import('node:fs').Dirent[] = [];
	try {
		entries = await fs.readdir(src, { withFileTypes: true });
	} catch {
		return;
	}
	for (const entry of entries) {
		const s = path.join(src, entry.name);
		const d = path.join(dest, entry.name);
		if (entry.isDirectory()) await copyDir(s, d);
		else if (entry.isFile()) await fs.copyFile(s, d);
	}
}

/** Archive the current collections into a timestamped backup folder, then
 *  prune old backups beyond BACKUP_KEEP (default 12). */
export async function backupCurrent(): Promise<string | null> {
	if (!config.backupOnRefresh) return null;
	const target = path.join(config.backupDir, stamp());
	await copyDir(config.dataDir, target);
	await pruneBackups();
	return target;
}

/** Keep only the most recent `backupKeep` backup folders. */
async function pruneBackups(): Promise<void> {
	try {
		const entries = await fs.readdir(config.backupDir);
		// Backup folder names are timestamp-sortable (YYYY-MM-DD_HHMM).
		const dirs = entries.filter((e) => !e.startsWith('.')).sort();
		const excess = dirs.length - config.backupKeep;
		for (let i = 0; i < excess; i++) {
			await fs.rm(path.join(config.backupDir, dirs[i]), { recursive: true, force: true });
		}
	} catch {
		/* ignore */
	}
}

/** Clear generated derivatives so the next scan rebuilds them. */
export async function clearCache(): Promise<void> {
	try {
		await fs.rm(config.cacheDir, { recursive: true, force: true });
	} catch {
		/* ignore */
	}
	await fs.mkdir(config.cacheDir, { recursive: true });
}

export async function runRotation(): Promise<void> {
	// Back up the CURRENT (previous period's) set first, before we replace it.
	const backup = await backupCurrent();

	// In Immich mode, swap in the photos we pre-downloaded to staging.
	let promoted = false;
	if (immichEnabled()) {
		try {
			promoted = await promoteStaging();
		} catch (err) {
			console.error('[greengraff] promote staging failed:', err);
		}
	}

	// Note: we intentionally do NOT wipe the whole derivative cache. Kept
	// photos have stable source paths/mtimes, so their cached derivatives are
	// reused; only new photos get processed during the warm below.
	await warmCache();
	console.log(
		`[greengraff] rotation complete` +
			`${promoted ? ' — promoted staged Immich set' : ''}` +
			`${backup ? ` — backup: ${backup}` : ' (backup disabled)'}`
	);
}

/** Pre-generate all derivatives so page loads do zero image processing. */
async function warmCache(): Promise<void> {
	try {
		const t = Date.now();
		const cols = await scanCollections();
		const n = cols.reduce((sum, c) => sum + c.photos.length, 0);
		console.log(`[greengraff] warmed ${n} photos in ${Date.now() - t}ms`);
	} catch (err) {
		console.error('[greengraff] cache warm failed:', err);
	}
}

/**
 * Cutoff job: pre-download the next Immich set into staging, shortly before
 * the boundary. No-op unless Immich mode is enabled.
 */
export async function runCutoffSync(): Promise<void> {
	if (!immichEnabled()) return;
	// For monthly cadence the cutoff cron fires on days 28–31; only proceed on
	// the actual last day of the month. (Demo mode bypasses this guard.)
	if (config.demoMinutes === 0 && (config.cadence as Cadence) === 'monthly' && !isLastDayOfMonth())
		return;
	try {
		const { albums, downloaded, reused } = await syncToStaging();
		console.log(
			`[greengraff] cutoff sync: ${downloaded} downloaded, ${reused} reused across ${albums} albums`
		);
	} catch (err) {
		console.error('[greengraff] cutoff sync failed:', err);
	}
}

/**
 * One-time boot check: in Immich mode, if there are no live collections yet
 * (e.g. first deploy), do an immediate sync + promote so the site isn't
 * blank until the first scheduled cutoff.
 */
export async function bootstrapImmich(): Promise<void> {
	if (!immichEnabled()) return;
	let live: string[] = [];
	try {
		live = await fs.readdir(config.dataDir);
	} catch {
		/* dir missing → treat as empty */
	}
	const hasPhotos = live.some((n) => !n.startsWith('.'));
	if (hasPhotos) return;
	try {
		console.log('[greengraff] Immich mode: no live collections — running initial sync…');
		await syncToStaging();
		await promoteStaging();
		await clearCache();
		await warmCache();
		console.log('[greengraff] initial Immich sync complete');
	} catch (err) {
		console.error('[greengraff] initial Immich sync failed:', err);
	}
}

let scheduled = false;

/**
 * Demo cycle: cutoff sync, then drop, then advance the target and repeat.
 * Re-arms itself so the reloaded page always sees a fresh future countdown.
 * Freshness (featured-history) means each drop pulls photos not yet shown.
 */
function scheduleDemoCycle(): void {
	const dropMs = config.demoMinutes * 60_000;
	const cutoffMs = Math.max(0, dropMs - config.syncCutoffMinutes * 60_000);

	setTimeout(() => {
		console.log('[greengraff] demo: running cutoff sync…');
		runCutoffSync().catch((err) => console.error('[greengraff] cutoff sync failed:', err));
	}, cutoffMs);

	setTimeout(() => {
		console.log('[greengraff] demo: running drop/rotation…');
		runRotation()
			.catch((err) => console.error('[greengraff] rotation failed:', err))
			.finally(() => {
				// Advance the countdown target to the next cycle BEFORE clients
				// reload, so the fresh page shows a new full countdown.
				advanceDemoTarget();
				scheduleDemoCycle();
			});
	}, dropMs);
}

/** Register the cron jobs once for the configured cadence. */
export function startScheduler(): void {
	if (scheduled) return;
	scheduled = true;
	const cadence = config.cadence as Cadence;

	// ---- Demo mode: compressed timeline via timers (not cron) ----
	if (config.demoMinutes > 0) {
		console.log(
			`[greengraff] DEMO mode — drop every ${config.demoMinutes}m,` +
				` cutoff sync ${config.syncCutoffMinutes}m before each drop`
		);
		scheduleDemoCycle();
		warmCache().catch(() => {});
		return;
	}

	const boundaryExpr = cronExpression(cadence);
	cron.schedule(boundaryExpr, () => {
		runRotation().catch((err) => console.error('[greengraff] rotation failed:', err));
	});

	if (immichEnabled()) {
		const cutoffExpr = cutoffCronExpression(cadence, config.syncCutoffMinutes);
		cron.schedule(cutoffExpr, () => {
			runCutoffSync().catch((err) => console.error('[greengraff] cutoff sync failed:', err));
		});
		console.log(
			`[greengraff] scheduler started — cadence=${cadence}` +
				` boundary="${boundaryExpr}" cutoff="${cutoffExpr}" (${config.syncCutoffMinutes}m, Immich)`
		);
	} else {
		console.log(
			`[greengraff] scheduler started — cadence=${cadence} boundary="${boundaryExpr}" (folder mode)`
		);
	}

	// Warm the derivative cache in the background at boot so the first visitor
	// gets an already-processed page (no on-load image work).
	warmCache().catch(() => {});
}
