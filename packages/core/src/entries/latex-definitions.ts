/**
 * `@sophistry/core/latex/definitions`: every definition the LaTeX entry
 * exports (`mathTex`, `mathTransform`), keyed by export name. What
 * `@sophistry/codegen` reads to generate the framework bindings'
 * components (`export const MathTex = wrap(mathTex);`).
 *
 * Collected from the entry's exports, as `@sophistry/core/definitions`
 * collects the main entry's. Kept off the entry on purpose (tree shaking,
 * no import cycle).
 *
 * @module @sophistry/core/latex/definitions
 */

import { collectDefinitions } from "./definitions.js";
import * as entry from "./latex.js";

/**
 * Every definition `@sophistry/core/latex` exports, by export name.
 *
 * @category Components
 */
export const definitions = collectDefinitions(entry);
