<!--
  Hero collection (e.g. Monthly Favourites) rendered as a horizontal,
  swipeable scroller rather than a justified grid.

  - Mobile: full-width cards with scroll-snap — swipe one at a time.
  - Desktop: a "stories"-style horizontal row of shorter tiles that fits
    the page width, still scrollable/snappable if they overflow.

  Clicking any card opens the shared PhotoSwipe viewer.
-->
<script lang="ts">
	import { fade } from 'svelte/transition';
	import type { Collection } from '$lib/types';

	let {
		collection,
		onOpen
	}: {
		collection: Collection;
		onOpen: (collectionSlug: string, index: number) => void;
	} = $props();
</script>

<section class="mb-16">
	<h2 class="hero-title mb-3 text-center text-4xl tracking-tight sm:text-left sm:text-5xl">
		{collection.title}
	</h2>

	{#if collection.photos.length === 0}
		<p class="text-center text-sm text-neutral-500 sm:text-left">
			No photos yet — drop images into this collection folder.
		</p>
	{:else}
		<div class="hero-scroller">
			{#each collection.photos as photo, i (photo.id)}
				<button
					type="button"
					onclick={() => onOpen(collection.slug, i)}
					class="hero-card group focus:outline-none"
					aria-label={`Open ${photo.name}`}
				>
					<img
						src={photo.thumb}
						alt={photo.name}
						loading={i < 2 ? 'eager' : 'lazy'}
						decoding="async"
						class="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
						oncontextmenu={(e) => e.preventDefault()}
						draggable="false"
						in:fade={{ duration: 400 }}
					/>
					<span class="hero-scan" aria-hidden="true"></span>
				</button>
			{/each}
		</div>
	{/if}
</section>

<style>
	/* CRT-panel treatment (#2): chromatic-split title + scanlines/glow. */
	.hero-title {
		font-family: var(--gg-font);
		font-weight: 800;
		color: #e8e8ea;
		text-shadow:
			-0.02em 0 rgba(127, 176, 105, 0.6),
			0.02em 0 rgba(150, 120, 230, 0.5);
	}

	.hero-scroller {
		display: flex;
		gap: 0.75rem;
		overflow-x: auto;
		scroll-snap-type: x mandatory;
		-webkit-overflow-scrolling: touch;
		scroll-padding: 0;
		padding-bottom: 0.5rem;
		/* Hide scrollbar but keep functionality. */
		scrollbar-width: none;
	}
	.hero-scroller::-webkit-scrollbar {
		display: none;
	}

	.hero-scan {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background: repeating-linear-gradient(
			to bottom,
			transparent 0,
			transparent 2px,
			rgb(0 0 0 / 22%) 3px,
			transparent 4px
		);
		opacity: 0.5;
		transition: opacity 0.3s ease;
	}
	.hero-card:hover .hero-scan {
		opacity: 0.2;
	}

	.hero-card {
		position: relative;
		flex: 0 0 auto;
		scroll-snap-align: center;
		overflow: hidden;
		border-radius: 1.25rem;
		background: #171717;
		box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
		transition: transform 0.3s ease;
	}
	.hero-card:focus-visible {
		outline: 2px solid rgba(127, 176, 105, 0.7);
		outline-offset: 2px;
	}
	/* Image fills the card edge-to-edge (no inner frame/letterboxing). */
	.hero-card img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	/* Mobile: near-full-width portrait-ish cards, one per swipe. */
	.hero-card {
		width: 82vw;
		max-width: 420px;
		aspect-ratio: 4 / 5;
		scroll-snap-align: center;
	}

	/* Desktop: exactly 5 "stories"-style tiles fitting the page width. */
	@media (min-width: 640px) {
		.hero-scroller {
			gap: 1rem;
			scroll-snap-type: x proximity;
		}
		.hero-card {
			/* 5 cards + 4 gaps (1rem each) span the full row. */
			flex: 0 0 calc((100% - 4rem) / 5);
			width: calc((100% - 4rem) / 5);
			max-width: none;
			aspect-ratio: 3 / 4;
			scroll-snap-align: start;
		}
	}
</style>
