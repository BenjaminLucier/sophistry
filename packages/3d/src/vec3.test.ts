import { describe, expect, it } from "vitest";
import * as entry from "./entries/vec3.js";
import * as main from "./index.js";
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

	it("the pure entry and the main entry export the same functions", () => {
		expect(main.add3).toBe(entry.add3);
		expect(main.cross3).toBe(entry.cross3);
		expect(main.dot3).toBe(entry.dot3);
		expect(main.length3).toBe(entry.length3);
		expect(main.negate3).toBe(entry.negate3);
		expect(main.normalize3).toBe(entry.normalize3);
		expect(main.scale3).toBe(entry.scale3);
		expect(main.subtract3).toBe(entry.subtract3);
		expect(Object.keys(entry).sort()).toEqual([
			"add3",
			"cross3",
			"dot3",
			"length3",
			"negate3",
			"normalize3",
			"scale3",
			"subtract3",
		]);
	});
});
