/**
 * `@sophistry/core/internal`: renderer, bake and scene-graph plumbing with no
 * public home yet, for hosting a scene on your own canvas. No sophistry
 * package imports it: framework bindings use `@sophistry/core/binding`, tests
 * `@sophistry/core/testing`, and feature packages the public entries.
 *
 * **Unstable**: not covered by semver.
 *
 * @module @sophistry/core/internal
 * @packageDocumentation
 */

export { unionBounds } from "../geometry/bounds.js";
export { lerpPolyline } from "../geometry/lerp.js";
export type { Resolver } from "../geometry/resolver.js";
export {
	crossFade,
	FADE_STAGGER,
} from "../geometry/shape-match.js";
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
// For @sophistry/core/latex: composites that hand their shape props to the
// shape node they own (`mathTex`).
export {
	forwardedProps,
	forwardHandlers,
	forwardProps,
	rawProp,
} from "../shapes/forward.js";
export * from "../spec/index.js";
// For @sophistry/core/3d's tests: a clean frame loop between tests.
export { resetFrameLoop } from "../tween/frame-loop.js";
