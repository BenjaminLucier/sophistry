/**
 * `@sophistry/core/random`: seeded random numbers on their own. The module imports nothing and
 * runs nothing on load, so a pure generator module can depend on it without pulling in the scene
 * graph, the renderer or any browser API.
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
export { random } from "../geometry/random.js";
