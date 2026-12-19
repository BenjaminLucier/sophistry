/**
 * `@sophistry/core/3d/definitions`: every definition the 3D entry exports
 * (`camera3D`, the meshes and primitives), keyed by export name. What
 * `@sophistry/codegen` reads to generate the framework bindings'
 * components.
 *
 * Collected from the entry's exports, as `@sophistry/core/definitions`
 * collects the main entry's. Kept off the entry on purpose (tree shaking,
 * no import cycle).
 *
 * @module @sophistry/core/3d/definitions
 */

import * as entry from "./3d.js";
import { collectDefinitions } from "./definitions.js";

/**
 * Every definition `@sophistry/core/3d` exports, by export name.
 *
 * @category Components
 */
export const definitions = collectDefinitions(entry);
