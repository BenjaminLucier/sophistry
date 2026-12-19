/**
 * `@sophistry/core/internal`: the pieces `@sophistry/text`, `@sophistry/3d`
 * and `@sophistry/charts` still build on that have no public home yet: the
 * scene graph's node classes, renderer and bake plumbing, and the parts chart
 * frames share with `axes`. Framework bindings use `@sophistry/core/binding`
 * and tests `@sophistry/core/testing`.
 *
 * **Unstable**: not covered by semver.
 *
 * @module @sophistry/core/internal
 * @packageDocumentation
 */

// For @sophistry/charts: how a chart's frame composes its axes, grid
// and titles out of the same pieces as `axes` and `numberPlane`.
export { fullOptions } from "../coords/axes.js";
export type {
	AxisTickSource,
	OriginFade,
	OriginNumberOptions,
} from "../coords/axis-composition.js";
export {
	axisTicksAt,
	contains,
	originBlocks,
	originFade,
	originWeight,
	resolveOrigin,
	weightedTicks,
	writesOrigin,
	yieldOrigin,
} from "../coords/axis-composition.js";
export type {
	AnchoredLabelOptions,
	AxisNumberOptions,
	NumberFormatOptions,
} from "../coords/axis-labels.js";
export {
	axisFormatter,
	measureAxisNumbers,
} from "../coords/axis-labels.js";
export { axisFacesFar } from "../coords/coords.js";
export type { GridLinesOptions } from "../coords/grid-lines.js";
export {
	DEFAULT_GRID_OPACITY,
	DEFAULT_GRID_STROKE_WIDTH,
	DEFAULT_GRID_Z_INDEX,
	gridLineNodes,
	stablePoint,
} from "../coords/grid-lines.js";
// For @sophistry/text: geometry helpers the LaTeX morph builds on.
export { unionBounds } from "../geometry/bounds.js";
export { lerpPolyline } from "../geometry/lerp.js";
export type { Resolver } from "../geometry/resolver.js";
export { calendarAxis } from "../geometry/scale/scales.js";
export {
	crossFade,
	FADE_STAGGER,
} from "../geometry/shape-match.js";
export {
	axisTimeZone,
	temporalEpochMs,
} from "../geometry/time.js";
export type { PixelBox } from "../geometry/view-matrix.js";
export * from "../geometry3d/index.js";
export * from "../interact/index.js";
export * from "../render/index.js";
export type { CameraList } from "../scene/cameras.js";
// The scene graph's plumbing: custom node classes, the commit engine and the
// interaction registry. Public definitions go through `defineShape` and
// friends on the root entry.
export { CompositeNode } from "../scene/composite.js";
export { BaseContainer } from "../scene/container.js";
export type {
	SceneGraphOptions,
	SceneGraphStats,
} from "../scene/graph.js";
export { SceneGraph } from "../scene/graph.js";
export type { InstancesNodeProps } from "../scene/instance-node.js";
export type { SceneInteractionRegistry } from "../scene/interaction.js";
export {
	createFocusChannel,
	createInteractionRegistry,
} from "../scene/interaction.js";
export type { InteractionGroupValue } from "../scene/interaction-group-context.js";
export {
	ANY_CONTEXT,
	BaseNode,
	memo,
} from "../scene/node.js";
export type { SceneInternals } from "../scene/scene.js";
export { sceneInternals } from "../scene/scene.js";
// For @sophistry/text: composites that hand their shape props to the
// shape node they own (`mathTex`).
export {
	forwardedProps,
	forwardHandlers,
	forwardProps,
	rawProp,
} from "../shapes/forward.js";
export * from "../spec/index.js";
// For @sophistry/3d's tests: a clean frame loop between tests.
export { resetFrameLoop } from "../tween/frame-loop.js";
