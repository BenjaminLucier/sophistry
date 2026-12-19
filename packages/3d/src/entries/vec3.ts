/**
 * `@sophistry/3d/vec3`: vector helpers over plain `{ x, y, z }` points
 * (`add3`, `subtract3`, `scale3`, `dot3`, `cross3`, `length3`, `normalize3`,
 * `negate3`). Pure maths with no scene, camera or DOM code behind it, so it
 * is safe to import anywhere, including a worker or a node script.
 *
 * @module @sophistry/3d/vec3
 */

export {
	add3,
	cross3,
	dot3,
	length3,
	negate3,
	normalize3,
	scale3,
	subtract3,
} from "../vec3.js";
