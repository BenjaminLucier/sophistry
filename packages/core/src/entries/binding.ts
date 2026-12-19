/**
 * `@sophistry/core/binding`: what a framework binding needs beyond the root
 * entry. The node classes a binding recognises (groups, composites, any node),
 * the instancing definition its `<Instances>` component wraps, the scene box's
 * default classes, and a plain copy of a shape spec for comparing and
 * serialising.
 *
 * `@sophistry/solidjs` and `@sophistry/react` are built on it, and so can a
 * binding for another framework. Scenes, definitions and animations never need
 * it.
 *
 * @module @sophistry/core/binding
 * @packageDocumentation
 */

export { CompositeNode } from "../scene/composite.js";
export { GroupNode } from "../scene/group.js";
export { instancesDefinition } from "../scene/instance-node.js";
export { BaseNode } from "../scene/node.js";
/** The classes a scene's box gets when none are given (`boxClass`). */
export { DEFAULT_CLASS as DEFAULT_BOX_CLASS } from "../scene/scene.js";
export { plainShapeSpec } from "../spec/bake.js";
