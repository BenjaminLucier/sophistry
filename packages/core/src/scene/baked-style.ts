/**
 * The shared style baking and cache key for nodes drawn through their space
 * (marks, path batches, instances): the layer's pen scale, opacity, length
 * scale and box determine the style, with a gradient depending on the box too.
 */

import type { Bounds, Point } from "../geometry/index.js";
import type { StrokeStyleInput } from "../spec/bake.js";
import { bakeStrokeStyle } from "../spec/bake.js";
import { isGradientSpec } from "../spec/gradient.js";
import type { StrokeStyle } from "../spec/types.js";
import type { Theme } from "../themes/types.js";

/** No layer box: a gradient falls back to the origin. */
const ZERO_BOUNDS: Bounds = Object.freeze({
	minX: 0,
	minY: 0,
	maxX: 0,
	maxY: 0,
});

/** The paint frame for a layer's shared gradient, spanning its box in scene units. */
export function layerPaintFrame(bounds: Bounds | null): () => {
	box: Bounds;
	toScene: (at: Point) => Point;
	sceneUnitsPerUnit: number;
} {
	return () => ({
		box: bounds ?? ZERO_BOUNDS,
		toScene: (at) => at,
		sceneUnitsPerUnit: 1,
	});
}

/** The space-derived inputs a baked layer style depends on. */
export interface BakedStyleEnv {
	/** The layer's box in its own units, or null without geometry. */
	bounds: Bounds | null;
	/** Scene units per authored unit for the pen. */
	scale: number;
	/** Inherited group opacity. */
	opacity: number;
	/** Design pixels per local unit for enclosing `lengthUnit` groups. */
	lengthScale: number;
}

/** Bakes a layer's shared stroke style with the standard layer paint frame. */
export function bakeLayerStyle(
	input: StrokeStyleInput,
	theme: Theme,
	env: BakedStyleEnv,
): StrokeStyle {
	return bakeStrokeStyle(
		input,
		theme,
		env.scale,
		env.opacity,
		layerPaintFrame(env.bounds),
		env.lengthScale,
	);
}

/** Mutable last-input state for {@link cachedLayerStyle}. */
export interface LayerStyleCache {
	style: StrokeStyle | null;
	scale: number;
	bounds: Bounds | null;
}

/**
 * Returns the cached baked style while its pen scale and (for a gradient
 * stroke) box are unchanged, else bakes and caches a new one.
 */
export function cachedLayerStyle(
	cache: LayerStyleCache,
	input: StrokeStyleInput,
	theme: Theme,
	env: BakedStyleEnv,
): StrokeStyle {
	const gradient = isGradientSpec(input.stroke);
	if (
		cache.style &&
		env.scale === cache.scale &&
		(!gradient || env.bounds === cache.bounds)
	) {
		return cache.style;
	}
	cache.scale = env.scale;
	cache.bounds = env.bounds;
	cache.style = bakeLayerStyle(input, theme, env);
	return cache.style;
}
