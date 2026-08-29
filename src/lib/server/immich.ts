/**
 * Minimal Immich REST API client.
 *
 * Uses the documented Immich endpoints:
 *   GET  /api/albums                 → list albums (id, albumName, assetCount)
 *   GET  /api/albums/{id}            → album detail incl. assets[]
 *   GET  /api/assets/{id}/original   → original file bytes
 *
 * Auth is via the `x-api-key` header. The key and base URL come from
 * config (env), never hardcoded.
 */
import { config } from './config';

export interface ImmichAsset {
	id: string;
	originalFileName: string;
	type: string; // 'IMAGE' | 'VIDEO'
	fileCreatedAt?: string;
}

export interface ImmichAlbum {
	id: string;
	albumName: string;
	assetCount: number;
}

function baseUrl(): string {
	// Normalise: strip trailing slash; ensure it targets the API root.
	return config.immichUrl.replace(/\/+$/, '');
}

/** Abort a hung request after this many ms so a stuck Immich can't wedge a job. */
const REQUEST_TIMEOUT_MS = 30_000;

async function api<T>(pathname: string): Promise<T> {
	const url = `${baseUrl()}${pathname}`;
	const res = await fetch(url, {
		headers: {
			'x-api-key': config.immichApiKey,
			Accept: 'application/json'
		},
		signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
	});
	if (!res.ok) {
		throw new Error(`Immich API ${pathname} failed: ${res.status} ${res.statusText}`);
	}
	return (await res.json()) as T;
}

/** List all albums on the Immich server. */
export async function listAlbums(): Promise<ImmichAlbum[]> {
	return api<ImmichAlbum[]>('/api/albums');
}

/** Get an album's assets (album detail includes the assets array). */
export async function getAlbumAssets(albumId: string): Promise<ImmichAsset[]> {
	const detail = await api<{ assets: ImmichAsset[] }>(`/api/albums/${albumId}`);
	return (detail.assets ?? []).filter((a) => a.type === 'IMAGE');
}

/** Download the original bytes for an asset. */
export async function downloadAsset(assetId: string): Promise<Buffer> {
	const url = `${baseUrl()}/api/assets/${assetId}/original`;
	const res = await fetch(url, {
		headers: { 'x-api-key': config.immichApiKey },
		signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
	});
	if (!res.ok) {
		throw new Error(`Immich download ${assetId} failed: ${res.status} ${res.statusText}`);
	}
	const buf = await res.arrayBuffer();
	return Buffer.from(buf);
}

/**
 * Download a JPEG rendition of an asset via Immich's thumbnail endpoint.
 * Immich transcodes server-side, so this works for HEIC and other formats
 * the local sharp build can't decode. `size` is 'preview' (~1920px, fast,
 * reliable) or 'fullsize' (original resolution; may redirect).
 */
export async function downloadRendition(
	assetId: string,
	size: 'preview' | 'fullsize' = 'preview'
): Promise<Buffer> {
	const url = `${baseUrl()}/api/assets/${assetId}/thumbnail?size=${size}`;
	const res = await fetch(url, {
		headers: { 'x-api-key': config.immichApiKey },
		redirect: 'follow',
		signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
	});
	if (!res.ok) {
		throw new Error(`Immich rendition ${assetId} failed: ${res.status} ${res.statusText}`);
	}
	const buf = await res.arrayBuffer();
	return Buffer.from(buf);
}

/** Quick connectivity/auth check. Returns true if the API is reachable. */
export async function ping(): Promise<boolean> {
	try {
		await api('/api/albums');
		return true;
	} catch {
		return false;
	}
}
