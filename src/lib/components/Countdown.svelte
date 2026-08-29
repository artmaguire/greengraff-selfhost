<!--
  Countdown to the next refresh. Edgy, stark treatment: oversized mono
  digits on a single baseline with chromatic-aberration glow, a scanline
  sheen and a glitch flicker on the whole row each second.
-->
<script lang="ts">
	import { onMount } from 'svelte';

	let {
		target,
		onZero,
		preview = false,
		skipDeleting = false
	}: {
		target: string;
		cadence?: string;
		onZero?: () => void;
		preview?: boolean;
		skipDeleting?: boolean;
	} = $props();

	// In preview mode, count down from just 10 seconds so we can watch the
	// final stretch (critical red state) → zero → DELETING sequence.
	let targetMs = preview ? Date.now() + 10_000 : new Date(target).getTime();

	let remaining = $state(Math.max(0, targetMs - Date.now()));
	let deleting = $state(false);
	let fired = false;

	function diff() {
		return Math.max(0, targetMs - Date.now());
	}

	function parts(ms: number) {
		const s = Math.floor(ms / 1000);
		return {
			days: Math.floor(s / 86400),
			hours: Math.floor((s % 86400) / 3600),
			minutes: Math.floor((s % 3600) / 60),
			seconds: s % 60
		};
	}

	let p = $derived(parts(remaining));
	const pad = (n: number) => String(n).padStart(2, '0');

	// Critical: under 10 minutes remaining → turn red/urgent.
	let critical = $derived(remaining > 0 && remaining <= 10 * 60 * 1000);

	// Build the display string. Days segment only when > 0.
	let segments = $derived(
		(p.days > 0
			? [pad(p.days), pad(p.hours), pad(p.minutes), pad(p.seconds)]
			: [pad(p.hours), pad(p.minutes), pad(p.seconds)])
	);

	const DELETING = 'DELETING'.split('');
	let delRow: HTMLDivElement | undefined = $state();

	function triggerDrop() {
		if (fired) return;
		fired = true;

		// Nothing on screen to "delete" (empty drop) → skip straight to the
		// refresh so the CRT scan-wipe just brings in the new set.
		if (skipDeleting) {
			setTimeout(() => onZero?.(), 400);
			return;
		}

		deleting = true;
		// Animate the DELETING letters with the Web Animations API. Quick,
		// clean pop-in per letter — no fade/flicker.
		requestAnimationFrame(() => {
			const letters = delRow?.querySelectorAll<HTMLElement>('.del-ch') ?? [];
			letters.forEach((el, i) => {
				el.animate(
					[
						{ opacity: 0, transform: 'translateY(-0.15em) scale(0.9)' },
						{ opacity: 1, transform: 'translateY(0) scale(1)' }
					],
					{ duration: 300, delay: i * 500, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'both' }
				);
			});
		});
		// 8 letters × 500ms + 300ms ≈ 3.8s, then a ~1.4s pause before refresh.
		setTimeout(() => onZero?.(), 5200);
	}

	onMount(() => {
		const id = setInterval(() => {
			remaining = diff();
			if (remaining <= 0) triggerDrop();
		}, 250);
		return () => clearInterval(id);
	});
</script>

<div class="cd-wrap">
	<span class="cd-label">{deleting ? '// refreshing collection' : '// next drop in'}</span>

	{#if deleting}
		<div class="cd-deleting" bind:this={delRow} role="status" aria-label="Deleting current photos">
			{#each DELETING as ch, i (i)}
				<span class="del-ch">{ch}</span>
			{/each}
		</div>
	{:else}
		<div class="cd-row" class:cd-critical={critical} aria-label="time remaining">
			{#each segments as seg, i (i)}
				{#if i > 0}<span class="cd-sep">:</span>{/if}
				<span class="cd-seg" data-text={seg}>{seg}</span>
			{/each}
		</div>
	{/if}
</div>

<style>
	.cd-wrap {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
	}

	.cd-label {
		font-family: var(--gg-font-mono);
		font-size: 0.7rem;
		font-weight: 600;
		letter-spacing: 0.4em;
		text-transform: uppercase;
		color: #55605a;
	}

	/* "DELETING" sequence shown when the timer reaches zero. Each letter
	   flickers in red then dissolves, slowly, before the hard reload. */
	.cd-deleting {
		display: flex;
		gap: 0.05em;
		font-family: var(--gg-font-mono);
		font-weight: 800;
		font-size: clamp(2rem, 9vw, 3.5rem);
		line-height: 1;
		letter-spacing: 0.12em;
	}

	.del-ch {
		color: #ff3b3b;
		text-shadow:
			-0.02em 0 rgba(255, 0, 40, 0.7),
			0.02em 0 rgba(0, 220, 255, 0.35),
			0 0 0.5em rgba(255, 20, 20, 0.7);
		/* Entrance is driven by the Web Animations API in the script (reliable
		   across browsers / reduced-motion). Start hidden until it runs. */
		opacity: 0;
	}

	.cd-row {
		position: relative;
		display: flex;
		align-items: baseline;
		gap: 0.15em;
	}

	/* Soft reddish glow pooling behind the digits. Kept tight vertically so
	   it doesn't bleed onto the label above. */
	.cd-row::before {
		content: '';
		position: absolute;
		inset: -15% -10%;
		z-index: -1;
		pointer-events: none;
		background: radial-gradient(
			ellipse at center,
			rgba(255, 40, 40, 0.09) 0%,
			rgba(255, 40, 40, 0.03) 45%,
			transparent 72%
		);
		filter: blur(6px);
		animation: cd-glow 3.6s ease-in-out infinite;
	}
	@keyframes cd-glow {
		0%,
		100% {
			opacity: 0.4;
		}
		50% {
			opacity: 0.65;
		}
	}

	/* Faint, steady CRT scanlines over the digits for atmosphere. */
	.cd-row::after {
		content: '';
		position: absolute;
		inset: -0.15em -0.25em;
		pointer-events: none;
		background: repeating-linear-gradient(
			to bottom,
			transparent 0,
			transparent 3px,
			rgba(0, 0, 0, 0.18) 3px,
			rgba(0, 0, 0, 0.18) 4px
		);
	}

	.cd-seg {
		position: relative;
		font-family: var(--gg-font-mono);
		font-variant-numeric: tabular-nums;
		font-weight: 800;
		font-size: clamp(2.25rem, 10vw, 4rem);
		line-height: 1;
		color: #ffb3b3;
		/* Chromatic split (red/cyan) + a slow breathing warning glow. */
		text-shadow:
			-0.025em 0 rgba(255, 40, 70, 0.7),
			0.025em 0 rgba(0, 224, 255, 0.4),
			0 0 0.55em rgba(255, 50, 50, 0.45);
		animation: cd-pulse 3.6s ease-in-out infinite;
	}

	/* Slow glow breathe — smooth (no steps), so it never looks blotchy. */
	@keyframes cd-pulse {
		0%,
		100% {
			text-shadow:
				-0.025em 0 rgba(255, 40, 70, 0.65),
				0.025em 0 rgba(0, 224, 255, 0.38),
				0 0 0.5em rgba(255, 50, 50, 0.35);
		}
		50% {
			text-shadow:
				-0.028em 0 rgba(255, 40, 70, 0.72),
				0.028em 0 rgba(0, 224, 255, 0.45),
				0 0 0.7em rgba(255, 50, 50, 0.45);
		}
	}

	/* Final 10 minutes: all digits go red, glow breathes faster/harder. */
	.cd-critical .cd-seg {
		color: #ff4d4d;
		animation: cd-pulse-red 1.8s ease-in-out infinite;
	}
	@keyframes cd-pulse-red {
		0%,
		100% {
			text-shadow:
				-0.025em 0 rgba(255, 0, 40, 0.65),
				0.025em 0 rgba(255, 120, 120, 0.45),
				0 0 0.5em rgba(255, 20, 20, 0.5);
		}
		50% {
			text-shadow:
				-0.032em 0 rgba(255, 0, 40, 0.9),
				0.032em 0 rgba(255, 120, 120, 0.6),
				0 0 1em rgba(255, 20, 20, 0.85);
		}
	}
	.cd-critical .cd-sep {
		color: #ff3b3b;
		text-shadow: 0 0 0.5em rgba(255, 30, 30, 0.6);
	}

	.cd-sep {
		font-family: var(--gg-font-mono);
		font-weight: 800;
		font-size: clamp(2.25rem, 10vw, 4rem);
		line-height: 1;
		color: #c0c0c0;
	}

	@keyframes cd-blink {
		0%,
		50% {
			opacity: 0.85;
		}
		51%,
		100% {
			opacity: 0.12;
		}
	}

	/* Slow, dread-inducing pulse of the warning glow + tiny flicker. */
	@keyframes cd-doom {
		0%,
		100% {
			text-shadow:
				-0.02em 0 rgba(255, 42, 90, 0.5),
				0.02em 0 rgba(0, 224, 255, 0.3),
				0 0 0.45em rgba(255, 40, 40, 0.35);
			opacity: 1;
		}
		45% {
			text-shadow:
				-0.025em 0 rgba(255, 42, 90, 0.7),
				0.025em 0 rgba(0, 224, 255, 0.45),
				0 0 0.9em rgba(255, 30, 30, 0.75);
			opacity: 0.96;
		}
		47% {
			opacity: 0.7;
		}
		49% {
			opacity: 0.98;
		}
	}

	/* Periodic sharp jerks + slice displacement — mostly still, then snaps. */
	@keyframes cd-glitch {
		0%,
		66%,
		100% {
			transform: translateX(0);
			clip-path: inset(0 0 0 0);
		}
		68% {
			transform: translateX(-6px) skewX(-12deg);
			clip-path: inset(15% 0 45% 0);
		}
		70% {
			transform: translateX(7px) skewX(6deg);
			clip-path: inset(60% 0 8% 0);
		}
		72% {
			transform: translateX(-4px);
			clip-path: inset(35% 0 30% 0);
		}
		74% {
			transform: translateX(3px) skewX(-3deg);
			clip-path: inset(0 0 70% 0);
		}
		76% {
			transform: translateX(0);
			clip-path: inset(0 0 0 0);
		}
		88% {
			transform: translateX(4px) skewX(8deg);
			clip-path: inset(50% 0 20% 0);
		}
		90% {
			transform: translateX(0);
			clip-path: inset(0 0 0 0);
		}
	}

	/* Constant heavy haze that breathes, like a signal that never holds focus. */
	@keyframes cd-haze {
		0% {
			filter: blur(1.5px);
		}
		25% {
			filter: blur(2.8px);
		}
		40% {
			filter: blur(1.8px);
		}
		55% {
			filter: blur(4.2px);
		}
		70% {
			filter: blur(2.2px);
		}
		85% {
			filter: blur(5px);
		}
		100% {
			filter: blur(1.5px);
		}
	}

	/* Red ghost drifts left; cyan ghost drifts right — CRT misconvergence. */
	@keyframes cd-ghost-r {
		0%,
		100% {
			transform: translate(-0.03em, 0.01em);
			opacity: 0.5;
		}
		50% {
			transform: translate(-0.08em, -0.02em);
			opacity: 0.85;
		}
	}
	@keyframes cd-ghost-c {
		0%,
		100% {
			transform: translate(0.03em, -0.01em);
			opacity: 0.4;
		}
		50% {
			transform: translate(0.08em, 0.02em);
			opacity: 0.7;
		}
	}

	/* Occasional brightness/opacity flicker like an unstable signal. */
	@keyframes cd-flicker {
		0%,
		38%,
		42%,
		70%,
		74%,
		100% {
			opacity: 1;
		}
		40% {
			opacity: 0.72;
		}
		72% {
			opacity: 0.82;
		}
		86% {
			opacity: 0.6;
		}
		88% {
			opacity: 1;
		}
	}

	/* Scanlines drift downward slowly. */
	@keyframes cd-scan {
		0% {
			background-position-y: 0;
		}
		100% {
			background-position-y: 24px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.cd-row {
			animation: none;
		}
		.cd-row::after {
			animation: none;
			opacity: 0.4;
		}
		.cd-seg {
			animation: none;
		}
		.cd-seg::before,
		.cd-seg::after {
			animation: none;
			opacity: 0.35;
		}
		.cd-sep {
			animation: none;
			opacity: 0.85;
		}
	}
</style>
