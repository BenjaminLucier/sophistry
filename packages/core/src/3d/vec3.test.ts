import { describe, expect, it } from "vitest";
import * as geometry from "../entries/geometry.js";
import * as root from "../index.js";
import {
	add3,
	cross3,
	dot3,
	length3,
	negate3,
	normalize3,
	scale3,
	subtract3,
} from "./vec3.js";

const a = { x: 1, y: 2, z: 3 };
const b = { x: -4, y: 0, z: 2 };

describe("vec3 helpers", () => {
	it("add, subtract, scale and negate are component-wise and do not mutate", () => {
		expect(add3(a, b)).toEqual({ x: -3, y: 2, z: 5 });
		expect(subtract3(a, b)).toEqual({ x: 5, y: 2, z: 1 });
		expect(scale3(a, 2)).toEqual({ x: 2, y: 4, z: 6 });
		expect(negate3(a)).toEqual({ x: -1, y: -2, z: -3 });
		expect(a).toEqual({ x: 1, y: 2, z: 3 });
	});

	it("dot and cross follow the right-hand rule", () => {
		expect(dot3(a, b)).toBe(2);
		expect(cross3({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })).toEqual({
			x: 0,
			y: 0,
			z: 1,
		});
		const c = cross3(a, b);
		expect(dot3(c, a)).toBeCloseTo(0, 12);
		expect(dot3(c, b)).toBeCloseTo(0, 12);
	});

	it("length and normalize", () => {
		expect(length3({ x: 3, y: 4, z: 12 })).toBe(13);
		expect(length3(normalize3(a))).toBeCloseTo(1, 12);
		const zero = { x: 0, y: 0, z: 0 };
		expect(normalize3(zero)).toEqual(zero);
	});

	it("the geometry entry and the root entry export the same functions", () => {
		expect([
			root.add3,
			root.cross3,
			root.dot3,
			root.length3,
			root.negate3,
			root.normalize3,
			root.scale3,
			root.subtract3,
		]).toEqual([
			geometry.add3,
			geometry.cross3,
			geometry.dot3,
			geometry.length3,
			geometry.negate3,
			geometry.normalize3,
			geometry.scale3,
			geometry.subtract3,
		]);
	});
});
