/** Shared types between server and client. */

/** Fixed application brand name. Not configurable — greengraff is greengraff. */
export const APP_NAME = 'greengraff';

export interface Photo {
	/** Stable id: `${collectionSlug}/${filename}`. */
	id: string;
	/** URL to the full-size (viewer) derivative. */
	src: string;
	/** URL to the thumbnail (grid) derivative. */
	thumb: string;
	/** Full-size intrinsic dimensions (for PhotoSwipe + layout). */
	width: number;
	height: number;
	/** Original filename (for captions/backups). */
	name: string;
}

export interface Collection {
	/** URL-safe identifier derived from the folder name. */
	slug: string;
	/** Display title = the folder name as-is. */
	title: string;
	photos: Photo[];
}

export interface SiteData {
	collections: Collection[];
	/** ISO timestamp of the next scheduled refresh. */
	nextRefresh: string;
	cadence: string;
}
