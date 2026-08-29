/**
 * Minimal type declaration for the Flickr justified-layout library, which
 * ships without its own types.
 * @see https://github.com/flickr/justified-layout
 */
declare module 'justified-layout' {
	interface JustifiedLayoutOptions {
		containerWidth?: number;
		containerPadding?: number | { top: number; right: number; bottom: number; left: number };
		boxSpacing?: number | { horizontal: number; vertical: number };
		targetRowHeight?: number;
		targetRowHeightTolerance?: number;
		maxNumRows?: number;
		forceAspectRatio?: boolean | number;
		showWidows?: boolean;
		fullWidthBreakoutRowCadence?: boolean | number;
	}

	interface JustifiedLayoutBox {
		aspectRatio: number;
		top: number;
		width: number;
		height: number;
		left: number;
	}

	interface JustifiedLayoutResult {
		containerHeight: number;
		widowCount: number;
		boxes: JustifiedLayoutBox[];
	}

	type Input = number | { width: number; height: number };

	export default function justifiedLayout(
		input: Input[],
		options?: JustifiedLayoutOptions
	): JustifiedLayoutResult;
}
