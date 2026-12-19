/**
 * `@sophistry/core/random`: seeded random numbers, and `hashUnit` (a number in `[0, 1)` from a
 * key), on their own. The module imports nothing and runs nothing on load, so a pure generator
 * module can depend on it without pulling in the scene graph, the renderer or any browser API.
 *
 * @example
 * ```ts
 * import { random } from "@sophistry/core/random";
 *
 * const rng = random("houses");
 * const rolls = rng.repeat(60, () => rng.int(1, 6));
 * ```
 *
 * @module @sophistry/core/random
 * @packageDocumentation
 */

export type { Random } from "../geometry/random.js";
export { hashUnit, random } from "../geometry/random.js";
