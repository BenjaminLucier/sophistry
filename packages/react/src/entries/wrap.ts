/**
 * `@sophistry/react/wrap`: `wrap`, which turns a definition into a component,
 * and the props type it gives that component. The light entry generated
 * component files import, so a package that ships components for its own
 * definitions (`@sophistry/charts/react`) never loads the rest of the binding.
 *
 * @module @sophistry/react/wrap
 */

export type { ComponentProps, SophistryComponent } from "../wrap.js";
export { wrap } from "../wrap.js";
