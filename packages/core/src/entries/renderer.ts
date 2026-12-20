/**
 * `@sophistry/core/renderer`: the Canvas2D renderer, the `bake*` family and
 * the scene-graph plumbing beneath `createScene`. For hosting a scene on your
 * own canvas, writing a renderer or a framework binding of your own, and
 * testing definitions: the node classes a binding recognises, the instancing
 * definition behind `<Instances>`, the scene box's default classes, a
 * scene's internals and a clean frame loop between tests. Scenes, definitions
 * and feature packages never need it: they use the main entry.
 *
 * These are the seams between the scene graph and the renderer, so they
 * change more often than the rest of the API.
 *
 * @module @sophistry/core/renderer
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
export { GroupNode } from "../scene/group.js";
export type { InstancesNodeProps } from "../scene/instance-node.js";
export { instancesDefinition } from "../scene/instance-node.js";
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
export {
	/** The classes a scene's box gets when none are given (`boxClass`). */
	DEFAULT_CLASS as DEFAULT_BOX_CLASS,
	sceneInternals,
} from "../scene/scene.js";
// For @sophistry/core/latex: composites that hand their shape props to the
// shape node they own (`mathTex`).
export {
	forwardedProps,
	forwardHandlers,
	forwardProps,
	rawProp,
} from "../shapes/forward.js";
export * from "../spec/index.js";
// For @sophistry/core's tests: a clean frame loop between tests.
export { resetFrameLoop } from "../tween/frame-loop.js";
