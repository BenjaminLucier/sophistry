/**
 * `@sophistry/core/testing`: helpers for tests of definitions, charts and
 * bindings. A clean frame loop between tests, a scene's internals (its scene
 * graph and interaction registry), the scene graph itself for driving commits
 * without a stage, and hit testing a single spec.
 *
 * For test code only: nothing here belongs in a scene.
 *
 * @module @sophistry/core/testing
 * @packageDocumentation
 */

export { itemAt } from "../interact/hit.js";
export type { InteractionRecord } from "../interact/types.js";
export type { SceneGraphOptions, SceneGraphStats } from "../scene/graph.js";
export { SceneGraph } from "../scene/graph.js";
export type { SceneInternals } from "../scene/scene.js";
export { sceneInternals } from "../scene/scene.js";
export { resetFrameLoop } from "../tween/frame-loop.js";
