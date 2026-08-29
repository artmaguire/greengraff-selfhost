/**
 * Loads the full site model for the home page: all collections (with photos
 * measured + derivatives ready) and the next-refresh timestamp.
 */
import { scanCollections } from '$lib/server/collections';
import { config } from '$lib/server/config';
import { effectiveNextRefresh } from '$lib/server/schedule';
import { dev } from '$app/environment';
import type { SiteData } from '$lib/types';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }): Promise<SiteData> => {
	const collections = await scanCollections();

	// Treat a too-small drop (fewer than MIN_TOTAL_PHOTOS across everything) as
	// empty — a lone straggler photo looks worse than the clean empty state.
	const totalPhotos = collections.reduce((sum, c) => sum + c.photos.length, 0);
	const belowThreshold = totalPhotos < config.minTotalPhotos;

	// Dev-only preview: /?empty=1 forces the empty-drop state. Ignored in prod.
	const forceEmpty = dev && url.searchParams.get('empty') === '1';

	return {
		collections: forceEmpty || belowThreshold ? [] : collections,
		cadence: config.cadence,
		nextRefresh: effectiveNextRefresh(config.cadence).toISOString()
	};
};
