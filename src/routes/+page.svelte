<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { dev } from '$app/environment';
	import CollectionGrid from '$lib/components/CollectionGrid.svelte';
	import HeroScroller from '$lib/components/HeroScroller.svelte';
	import Countdown from '$lib/components/Countdown.svelte';
	import type { PageData } from './$types';
	import { APP_NAME } from '$lib/types';
	import 'photoswipe/style.css';

	let { data }: { data: PageData } = $props();

	// Lazy-load PhotoSwipe on the client only.
	let lightbox: import('photoswipe/lightbox').default | null = null;

	// Dev-only preview: visit /?preview=drop to see the last 10s of the
	// countdown → DELETING → reveal sequence on demand. Ignored in production.
	let previewDrop = $derived(dev && page.url.searchParams.get('preview') === 'drop');

	// Fade-out state during the drop collapse.
	let dropping = $state(false);

	// The main element — reveal animations are driven via the Web Animations
	// API (reliable across browsers; not subject to CSS-on-mount timing).
	let mainEl: HTMLElement | undefined = $state();

	// Gate → main entrance: card zoom — the whole page scales up from a small,
	// deeper scale to full. Slow and elegant (prototype A).
	function playIris() {
		if (!mainEl) return;
		mainEl.style.transformOrigin = 'center top';
		mainEl.animate(
			[
				{ opacity: 0, transform: 'scale(0.72)' },
				{ opacity: 1, transform: 'scale(1)' }
			],
			{ duration: 2000, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'both' }
		);
	}

	// Monthly refresh: CRT scan-wipe (page unveils top-to-bottom). Slow.
	function playWipe() {
		mainEl?.animate(
			[
				{ clipPath: 'inset(0 0 100% 0)', opacity: 1 },
				{ clipPath: 'inset(0 0 0% 0)', opacity: 1 }
			],
			{ duration: 3000, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'both' }
		);
	}

	function handleZero() {
		if (dropping) return;
		dropping = true;
		// DELETING + its end-pause already played in the countdown. Go straight
		// to the CRT scan-wipe that reveals the new page — no fade in between.
		if (previewDrop) {
			// Preview: replay the scan-wipe in place (no reload).
			requestAnimationFrame(() => playWipe());
		} else {
			// Real drop: flag the reload to play the scan-wipe, then reload to
			// fetch the new month's images. The fresh page wipes in.
			sessionStorage.setItem('gg-wipe', '1');
			location.reload();
		}
	}

	function collectionBySlug(slug: string) {
		return data.collections.find((c) => c.slug === slug);
	}

	async function openViewer(slug: string, index: number) {
		const collection = collectionBySlug(slug);
		if (!collection) return;

		const { default: PhotoSwipe } = await import('photoswipe');
		const items = collection.photos.map((p) => ({
			src: p.src,
			width: p.width,
			height: p.height,
			alt: p.name
		}));

		const pswp = new PhotoSwipe({
			dataSource: items,
			index,
			bgOpacity: 0.95,
			showHideAnimationType: 'zoom',
			// Disable the default download button.
			padding: { top: 20, bottom: 40, left: 20, right: 20 }
		});
		pswp.init();
	}

	onMount(() => {
		// Entrance reveal after first paint (WAA for reliability). After a
		// monthly drop the reload plays the CRT scan-wipe (flagged in
		// sessionStorage); any other arrival uses the iris dissolve.
		const wipe = sessionStorage.getItem('gg-wipe') === '1';
		if (wipe) sessionStorage.removeItem('gg-wipe');
		requestAnimationFrame(() => requestAnimationFrame(() => (wipe ? playWipe() : playIris())));

		// Global deterrents against casual saving (not a guarantee).
		const block = (e: Event) => {
			const t = e.target as HTMLElement;
			if (t && t.tagName === 'IMG') e.preventDefault();
		};
		document.addEventListener('contextmenu', block);
		return () => {
			document.removeEventListener('contextmenu', block);
		};
	});
</script>

<svelte:head>
	<title>{APP_NAME}</title>
</svelte:head>

{#if data.collections.length === 0}
	<!-- Empty drop: full-screen, centred, edgy void state. -->
	<main bind:this={mainEl} class="empty-stage">
		<div class="empty-scan" aria-hidden="true"></div>
		<div class="empty-inner">
			<h1
				class="gg-wordmark select-none text-6xl leading-none sm:text-8xl"
				style="font-family: var(--gg-font-display); font-weight: 800; letter-spacing: -0.07em; text-shadow: -0.035em 0.03em 0.01em rgba(127, 176, 105, 0.75), 0.035em -0.03em 0.01em rgba(150, 120, 230, 0.12);"
			>
				{APP_NAME}
			</h1>
			<Countdown
				target={data.nextRefresh}
				cadence={data.cadence}
				onZero={handleZero}
				preview={previewDrop}
				skipDeleting={true}
			/>
		</div>
	</main>
{:else}
	<main bind:this={mainEl} class="mx-auto max-w-6xl px-4 pb-24 pt-10 sm:px-6">
		<header class="mb-14 flex flex-col items-center gap-12 text-center">
		<h1
			class="gg-wordmark select-none text-6xl leading-none sm:text-8xl md:text-9xl"
			style="font-family: var(--gg-font-display); font-weight: 800; letter-spacing: -0.07em; text-shadow: -0.035em 0.03em 0.01em rgba(127, 176, 105, 0.75), 0.035em -0.03em 0.01em rgba(150, 120, 230, 0.12);"
		>
			{APP_NAME}
		</h1>
		<Countdown
			target={data.nextRefresh}
			cadence={data.cadence}
			onZero={handleZero}
			preview={previewDrop}
		/>
	</header>

	{#each data.collections as collection, i (collection.slug)}
		{#if i === 0}
			<HeroScroller {collection} onOpen={openViewer} />
		{:else}
			<CollectionGrid {collection} onOpen={openViewer} />
		{/if}
	{/each}

		<footer class="mt-16 text-center text-xs text-neutral-500">
			powered by greengraff
		</footer>
	</main>
{/if}

<style>
	.empty-stage {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 100dvh;
		overflow: hidden;
		background: radial-gradient(120% 120% at 50% 40%, #161616 0%, #0a0a0a 70%);
	}
	.empty-inner {
		position: relative;
		z-index: 2;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2.5rem;
		text-align: center;
		padding: 1.5rem;
	}
	/* Drifting CRT scanlines across the whole void. */
	.empty-scan {
		position: absolute;
		inset: 0;
		z-index: 1;
		pointer-events: none;
		background: repeating-linear-gradient(
			to bottom,
			transparent 0,
			transparent 2px,
			rgba(0, 0, 0, 0.4) 3px,
			transparent 4px
		);
		opacity: 0.5;
		animation: empty-scan-move 8s linear infinite;
	}
	@keyframes empty-scan-move {
		to {
			background-position-y: 32px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.empty-scan {
			animation: none;
		}
	}
</style>

