<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { APP_NAME } from '$lib/types';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let submitting = $state(false);
	let granted = $state(false);
</script>

<svelte:head>
	<title>{APP_NAME}</title>
</svelte:head>

<main class="gate" class:granting={granted}>
	<div class="gate-inner">
		<h1
			class="gg-wordmark select-none text-6xl leading-none sm:text-7xl"
			style="font-family: var(--gg-font-display); font-weight: 800; letter-spacing: -0.09em;"
		>
			{APP_NAME}
		</h1>

		<p class="gate-q">{data.question}</p>

		<form
			method="POST"
			use:enhance={() => {
				submitting = true;
				return async ({ result }) => {
					if (result.type === 'redirect') {
						submitting = false;
						granted = true;
						// Fade out, then navigate to the main page.
						setTimeout(() => goto(result.location), 120);
						return;
					}
					const { applyAction } = await import('$app/forms');
					await applyAction(result);
					submitting = false;
				};
			}}
			class="gate-form"
		>
			<input
				name="answer"
				type="text"
				autocomplete="off"
				autocapitalize="off"
				autocorrect="off"
				spellcheck="false"
				required
				class="gate-input"
				class:gate-input-error={!!form?.error}
				placeholder="answer"
				aria-label={data.question}
			/>
			{#if form?.error}
				<p class="gate-error">{form.error}</p>
			{/if}
			<button type="submit" class="gate-btn" disabled={submitting}>
				{submitting ? '…' : 'enter'}
			</button>
		</form>
	</div>

	<div class="gate-scan" aria-hidden="true"></div>
</main>

<style>
	.gate {
		position: relative;
		display: flex;
		min-height: 100dvh;
		align-items: center;
		justify-content: center;
		overflow: hidden;
		padding: 1.5rem;
		background: radial-gradient(120% 120% at 50% 0%, #161616 0%, #0b0b0b 70%);
	}

	.gate-inner {
		position: relative;
		z-index: 2;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.75rem;
		width: 100%;
		max-width: 22rem;
		text-align: center;
	}

	.gate-q {
		font-family: var(--gg-font-mono);
		font-size: 0.8rem;
		font-weight: 600;
		letter-spacing: 0.3em;
		text-transform: uppercase;
		color: #8a8a8a;
	}

	.gate-form {
		display: flex;
		width: 100%;
		flex-direction: column;
		gap: 0.9rem;
	}

	.gate-input {
		width: 100%;
		border: none;
		border-radius: 0.9rem;
		background: rgba(255, 255, 255, 0.04);
		box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
		padding: 0.9rem 1rem;
		text-align: center;
		font-family: var(--gg-font-mono);
		letter-spacing: 0.15em;
		color: #f5f5f4;
		outline: none;
		transition: box-shadow 0.2s ease;
	}
	.gate-input::placeholder {
		color: #555;
		text-transform: lowercase;
	}
	.gate-input:focus {
		box-shadow: inset 0 0 0 1px rgba(127, 176, 105, 0.7);
	}
	.gate-input-error {
		box-shadow: inset 0 0 0 1px rgba(255, 60, 60, 0.7);
		animation: gate-shake 0.35s ease;
	}

	.gate-error {
		font-family: var(--gg-font-mono);
		font-size: 0.7rem;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: #ff5a5a;
	}

	.gate-btn {
		border: none;
		border-radius: 0.9rem;
		padding: 0.85rem 1rem;
		font-family: var(--gg-font-mono);
		font-weight: 700;
		letter-spacing: 0.35em;
		text-transform: uppercase;
		color: #0b0b0b;
		background: #7fb069;
		cursor: pointer;
		transition:
			transform 0.15s ease,
			background 0.2s ease;
	}
	.gate-btn:hover:not(:disabled) {
		background: #94c47d;
		transform: translateY(-1px);
	}
	.gate-btn:disabled {
		opacity: 0.6;
		cursor: default;
	}

	/* Faint drifting scanlines over the whole page for the CRT vibe. */
	.gate-scan {
		position: absolute;
		inset: 0;
		z-index: 1;
		pointer-events: none;
		background: repeating-linear-gradient(
			to bottom,
			rgba(0, 0, 0, 0) 0,
			rgba(0, 0, 0, 0) 2px,
			rgba(0, 0, 0, 0.25) 3px,
			rgba(0, 0, 0, 0) 4px
		);
		mix-blend-mode: overlay;
		animation: gate-scan-move 8s linear infinite;
		opacity: 0.5;
	}

	@keyframes gate-scan-move {
		to {
			background-position-y: 32px;
		}
	}

	@keyframes gate-shake {
		0%,
		100% {
			transform: translateX(0);
		}
		20% {
			transform: translateX(-6px);
		}
		40% {
			transform: translateX(5px);
		}
		60% {
			transform: translateX(-4px);
		}
		80% {
			transform: translateX(3px);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.gate-scan,
		.gate-input-error {
			animation: none;
		}
	}

	/* ===== Access granted: simple fade out, then navigate. ===== */
	.granting {
		animation: gate-fade 0.15s ease-out forwards;
		pointer-events: none;
	}

	@keyframes gate-fade {
		0% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.granting {
			animation-duration: 0.12s;
		}
	}
</style>
