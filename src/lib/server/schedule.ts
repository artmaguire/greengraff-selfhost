/**
 * Refresh scheduling. Computes the "next refresh" moment used by the
 * on-page countdown and by the rotation job. Anchored to sensible
 * calendar boundaries so the countdown feels natural.
 */
import type { Cadence } from './config';

/** Compute the next refresh time strictly after `from` for a cadence. */
export function nextRefresh(cadence: Cadence, from: Date = new Date()): Date {
	const d = new Date(from);
	switch (cadence) {
		case 'weekly': {
			// Next Monday 00:00 local.
			const day = d.getDay(); // 0=Sun..6=Sat
			const daysUntilMon = (8 - day) % 7 || 7;
			const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + daysUntilMon);
			return next;
		}
		case 'biweekly': {
			// 1st and 15th of each month.
			if (d.getDate() < 15) {
				return new Date(d.getFullYear(), d.getMonth(), 15);
			}
			return new Date(d.getFullYear(), d.getMonth() + 1, 1);
		}
		case 'monthly':
		default: {
			// 1st of next month 00:00 local.
			return new Date(d.getFullYear(), d.getMonth() + 1, 1);
		}
	}
}

/** Cron expression that fires at each cadence boundary. */
export function cronExpression(cadence: Cadence): string {
	switch (cadence) {
		case 'weekly':
			return '0 0 * * 1'; // Mondays 00:00
		case 'biweekly':
			return '0 0 1,15 * *'; // 1st & 15th 00:00
		case 'monthly':
		default:
			return '0 0 1 * *'; // 1st 00:00
	}
}

/**
 * Cron expression that fires `cutoffMinutes` before each cadence boundary
 * (used to pre-download the next Immich set into staging). Because cron has
 * no "N minutes before" concept, we compute the wall-clock time of the
 * boundary minus the cutoff. For cutoffs < 60 min this is the previous hour
 * at minute (60 - cutoff) on the day before the boundary.
 */
export function cutoffCronExpression(cadence: Cadence, cutoffMinutes: number): string {
	const m = Math.min(59, Math.max(1, cutoffMinutes));
	const minute = 60 - m; // e.g. cutoff 10 → minute 50 of hour 23
	switch (cadence) {
		case 'weekly':
			// Sunday 23:(60-m) — just before Monday 00:00.
			return `${minute} 23 * * 0`;
		case 'biweekly':
			// 23:(60-m) on the 14th and the last-day-ish (30th). Note: months
			// with 31 days fire on the 30th (still ~1 day early is avoided by
			// using end-of-day); cron cannot express "last day", so 14 & 30.
			return `${minute} 23 14,30 * *`;
		case 'monthly':
		default:
			// 23:(60-m) on the last day of each month. Cron can't do "last
			// day", so we register 28–31 and the job self-checks it's the last.
			return `${minute} 23 28-31 * *`;
	}
}

/** True if `date` is the last day of its month (for the monthly cutoff guard). */
export function isLastDayOfMonth(date: Date = new Date()): boolean {
	const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
	return next.getMonth() !== date.getMonth();
}

/**
 * Demo mode: a fixed "next refresh" moment computed once at server start
 * (config.demoMinutes from boot). Both the countdown and the scheduler read
 * this so they stay in sync. Null when demo mode is off.
 */
import { config } from './config';

let demoTarget: Date | null = null;
if (config.demoMinutes > 0) {
	demoTarget = new Date(Date.now() + config.demoMinutes * 60_000);
}

/** The demo refresh target, or null if demo mode is off. */
export function demoRefreshTarget(): Date | null {
	return demoTarget;
}

/** Advance the demo target by another demoMinutes (called after each drop so
 *  the reloaded page shows a fresh future countdown instead of 00:00:00). */
export function advanceDemoTarget(): Date | null {
	if (config.demoMinutes > 0) {
		demoTarget = new Date(Date.now() + config.demoMinutes * 60_000);
	}
	return demoTarget;
}

/** The effective next-refresh time: demo target if set, else the cadence one. */
export function effectiveNextRefresh(cadence: Cadence): Date {
	return demoTarget ?? nextRefresh(cadence);
}
