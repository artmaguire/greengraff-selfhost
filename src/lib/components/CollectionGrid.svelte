<!--
  A single collection: title + a justified (Flickr-style) staggered grid.
  Layout boxes are computed from each photo's aspect ratio via
  justified-layout — fully dynamic, recomputes on resize and whenever the
  photo set changes. Clicking any image opens the shared PhotoSwipe viewer.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import justifiedLayout from 'justified-layout';
	import { fade } from 'svelte/transition';
	import type { Collection } from '$lib/types';

	let {
		collection,
		onOpen
	}: {
		collection: Collection;
		onOpen: (collectionSlug: string, index: number) => void;
	} = $props();

	let containerWidth = $state(0);
	let containerEl: HTMLDivElement;

	// Recompute the justified layout whenever width or photos change.
	let geometry = $derived.by(() => {
		if (!containerWidth || collection.photos.length === 0) {
			return { boxes: [], containerHeight: 0 };
		}
		// Responsive target row heights.
		const isNarrow = containerWidth < 640;
		const targetRowHeight = isNarrow ? 150 : 240;
		return justifiedLayout(
			collection.photos.map((ph) => ph.width / ph.height),
			{
				containerWidth,
				targetRowHeight,
				boxSpacing: isNarrow ? 6 : 10,
				containerPadding: 0
			}
		);
	});

	onMount(() => {
		const ro = new ResizeObserver((entries) => {
			for (const e of entries) containerWidth = e.contentRect.width;
		});
		ro.observe(containerEl);
		return () => ro.disconnect();
	});
</script>

<section class="mb-16">
	<h2 class="cg-title mb-3 text-center text-4xl tracking-tight sm:text-left sm:text-5xl">
		{collection.title}
	</h2>

	<div bind:this={containerEl} class="relative w-full" style="height: {geometry.containerHeight}px">
		{#each geometry.boxes as box, i (collection.photos[i]?.id ?? i)}
			{@const photo = collection.photos[i]}
			{#if photo}
				<button
					type="button"
					onclick={() => onOpen(collection.slug, i)}
					class="cg-cell group absolute overflow-hidden rounded-2xl bg-neutral-900 transition-transform duration-300 ease-out hover:scale-[1.015] focus:outline-none"
					style="left:{box.left}px; top:{box.top}px; width:{box.width}px; height:{box.height}px"
					aria-label={`Open ${photo.name}`}
				>
					<img
						src={photo.thumb}
						alt={photo.name}
						loading="lazy"
						decoding="async"
						class="h-full w-full object-cover transition-opacity duration-500 group-hover:opacity-95"
						oncontextmenu={(e) => e.preventDefault()}
						draggable="false"
						in:fade={{ duration: 400 }}
					/>
					<span class="cg-scan" aria-hidden="true"></span>
				</button>
			{/if}
		{/each}
	</div>

	{#if collection.photos.length === 0}
		<p class="text-sm text-neutral-500">No photos yet — drop images into this collection folder.</p>
	{/if}
</section>

<style>
	/* CRT-panel treatment (#2): chromatic-split title + scanline/glow tiles. */
	.cg-title {
		font-family: var(--gg-font);
		font-weight: 800;
		color: #e8e8ea;
		text-shadow:
			-0.02em 0 rgba(127, 176, 105, 0.6),
			0.02em 0 rgba(150, 120, 230, 0.5);
	}

	.cg-cell {
		box-shadow:
			inset 0 0 0 1px rgba(255, 255, 255, 0.05),
			inset 0 0 22px rgba(127, 176, 105, 0.12);
	}
	.cg-cell:focus-visible {
		outline: 2px solid rgba(127, 176, 105, 0.7);
		outline-offset: 2px;
	}

	/* Faint scanlines over each photo; ease off on hover. */
	.cg-scan {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background: repeating-linear-gradient(
			to bottom,
			transparent 0,
			transparent 2px,
			rgba(0, 0, 0, 0.28) 3px,
			transparent 4px
		);
		opacity: 0.5;
		transition: opacity 0.3s ease;
	}
	.cg-cell:hover .cg-scan {
		opacity: 0.2;
	}

	@media (prefers-reduced-motion: reduce) {
		.cg-scan {
			transition: none;
		}
	}
</style>
