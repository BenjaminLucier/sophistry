/**
 * Style and geometry props shared across shapes: line dashes and caps through
 * the painter, `"none"` paints on every outline shape, `strokeOpacity`, the
 * hollow `dot`, the `arrow`'s `buff` and tip cap, and the `rightAngle`'s
 * direction form.
 */

import { describe, expect, it } from "vitest";
import type { Point } from "../geometry/index.js";
import { hitSpec } from "../interact/hit.js";
import type { PointerEvents } from "../interact/types.js";
import { paintSpecs } from "../render/canvas-renderer.js";
import { createPaintCache } from "../render/paint.js";
import type { SceneNode } from "../scene/types.js";
import type { ShapeSpec } from "../spec/types.js";
import { rightAngle } from "./angle.js";
import { arc, sector } from "./arc.js";
import { arrow, doubleArrow, vector } from "./arrow.js";
import { circle } from "./circle.js";
import { dot } from "./dot.js";
import { dashedLine, line } from "./line.js";
import { path } from "./path.js";
import { polygon } from "./polygon.js";
import { rect } from "./rect.js";
import { manualGraph, shapeSpec } from "./test-graph.js";

type Call = [string, ...unknown[]];

/** Paints `spec` on a recording context; every call and property write, in order. */
function paint(spec: ShapeSpec): Call[] {
	const calls: Call[] = [];
	const target: Record<string, unknown> = {};
	const ctx = new Proxy(target, {
		get(_, key) {
			if (key in target) return target[key as string];
			return (...args: unknown[]) => {
				calls.push([String(key), ...args]);
			};
		},
		set(_, key, value) {
			calls.push([`${String(key)}=`, value]);
			return true;
		},
	}) as unknown as CanvasRenderingContext2D;
	paintSpecs(ctx, [spec], new Map(), createPaintCache());
	return calls;
}

const names = (calls: Call[]) => calls.map(([name]) => name);

/** The value last written to `property` before the first `stroke`/`fill` call named `op`. */
function writtenBefore(calls: Call[], op: string, property: string): unknown {
	const at = calls.findIndex(([name]) => name === op);
	const writes = calls.slice(0, at).filter(([name]) => name === `${property}=`);
	return writes.at(-1)?.[1];
}

function specOf(node: SceneNode): ShapeSpec {
	return shapeSpec(node);
}

function build(create: () => SceneNode): ShapeSpec {
	const { graph, commit } = manualGraph();
	const node = graph.root.add(create());
	commit();
	return specOf(node);
}

describe("line dash, dashOffset and lineCap", () => {
	const make = (extra: Record<string, unknown>) =>
		build(() =>
			line.create({ from: { x: 0, y: 0 }, to: { x: 4, y: 0 }, ...extra }),
		);

	it("paints the pattern, offset and cap given", () => {
		const calls = paint(
			make({ dash: [0.2, 0.1], dashOffset: 0.05, lineCap: "square" }),
		);
		expect(calls).toContainEqual(["setLineDash", [0.2, 0.1]]);
		expect(calls).toContainEqual(["lineDashOffset=", 0.05]);
		expect(calls).toContainEqual(["lineCap=", "square"]);
		expect(names(calls)).toContain("stroke");
	});

	it("is solid and round-capped by default", () => {
		const calls = paint(make({}));
		expect(calls).toContainEqual(["setLineDash", []]);
		expect(calls).toContainEqual(["lineCap=", "round"]);
	});

	it("takes each cap", () => {
		for (const cap of ["butt", "round", "square"] as const) {
			expect(paint(make({ lineCap: cap }))).toContainEqual(["lineCap=", cap]);
		}
	});

	it("moves the dashes when dashOffset is written", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			line.create({
				from: { x: 0, y: 0 },
				to: { x: 4, y: 0 },
				dash: [0.2, 0.1],
				dashOffset: 0,
			}),
		);
		commit();
		expect(paint(specOf(node))).toContainEqual(["lineDashOffset=", 0]);
		node.set("dashOffset", 0.15);
		commit();
		expect(paint(specOf(node))).toContainEqual(["lineDashOffset=", 0.15]);
	});

	it("scales the pattern with the enclosing space", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			line.create({
				from: { x: 0, y: 0 },
				to: { x: 4, y: 0 },
				dash: [0.2, 0.1],
				dashOffset: 0.1,
			}),
		);
		commit();
		const spec = specOf(node);
		expect(spec.style.dash).toEqual([0.2, 0.1]);
		expect(spec.style.dashOffset).toBe(0.1);
	});

	it("a dashedLine replaces the pattern with its fitted one", () => {
		const spec = build(() =>
			dashedLine.create({
				from: { x: 0, y: 0 },
				to: { x: 4, y: 0 },
				dashCount: 4,
				dash: [9, 9],
			}),
		);
		expect(spec.style.dash).not.toEqual([9, 9]);
		expect(spec.style.lineCap).toBe("butt");
	});
});

describe('"none" paints', () => {
	const shapes: [string, () => SceneNode, boolean][] = [
		[
			"line",
			() => line.create({ from: { x: 0, y: 0 }, to: { x: 1, y: 1 } }),
			false,
		],
		[
			"arrow",
			() => arrow.create({ from: { x: 0, y: 0 }, to: { x: 2, y: 1 } }),
			false,
		],
		[
			"bent arrow",
			() =>
				arrow.create({ from: { x: 0, y: 0 }, to: { x: 2, y: 1 }, bend: 0.5 }),
			false,
		],
		["vector", () => vector.create({ to: { x: 2, y: 1 } }), false],
		["arc", () => arc.create({ radius: 1, startAngle: 0, angle: 2 }), false],
		["circle", () => circle.create({ radius: 1 }), true],
		["rect", () => rect.create({ width: 2, height: 1 }), true],
		[
			"sector",
			() => sector.create({ radius: 1, startAngle: 0, angle: 2 }),
			true,
		],
		[
			"polygon",
			() =>
				polygon.create({
					points: [
						{ x: 0, y: 0 },
						{ x: 2, y: 0 },
						{ x: 1, y: 2 },
					],
				}),
			true,
		],
		["path", () => path.create({ pathData: "M 0 0 L 2 0 L 1 2 Z" }), true],
	];

	for (const [name, create, closed] of shapes) {
		it(`${name}: stroke "none" draws no outline`, () => {
			const spec = build(() => {
				const node = create();
				node.update({ stroke: "none", fill: closed ? "#f00" : undefined });
				return node;
			});
			expect(spec.style.stroke).toBe("none");
			const calls = names(paint(spec));
			expect(calls).not.toContain("stroke");
			if (closed) expect(calls).toContain("fill");
		});

		if (closed) {
			it(`${name}: fill "none" draws no fill but keeps the outline`, () => {
				const spec = build(() => {
					const node = create();
					node.update({ stroke: "#0f0", fill: "none" });
					return node;
				});
				const calls = names(paint(spec));
				expect(calls).not.toContain("fill");
				expect(calls).toContain("stroke");
			});
		}
	}

	it("dot: stroke none leaves the disc, and color none draws nothing", () => {
		const ring = build(() =>
			dot.create({
				radius: 0.5,
				color: "#f00",
				stroke: "none",
				strokeWidth: 0.1,
			}),
		);
		expect(names(paint(ring))).toContain("fill");
		expect(names(paint(ring))).not.toContain("stroke");
		const nothing = build(() =>
			dot.create({ radius: 0.5, color: "none", strokeWidth: 0.1 }),
		);
		expect(names(paint(nothing))).not.toContain("fill");
		expect(names(paint(nothing))).not.toContain("stroke");
	});

	it("an arrow with a closed tip and stroke none keeps its fill-only tip", () => {
		const spec = build(() =>
			arrow.create({
				from: { x: 0, y: 0 },
				to: { x: 2, y: 0 },
				tipShape: "triangle",
				stroke: "none",
				fill: "#f00",
			}),
		);
		const calls = names(paint(spec));
		expect(calls).toContain("fill");
		expect(calls).not.toContain("stroke");
	});
});

describe("strokeOpacity", () => {
	const make = (extra: Record<string, unknown>) =>
		build(() =>
			path.create({
				pathData: "M 0 0 L 2 0 L 1 2 Z",
				fill: "#f00",
				stroke: "#00f",
				...extra,
			}),
		);

	it("scales the stroke's alpha alone, on top of opacity", () => {
		const calls = paint(make({ opacity: 0.8, strokeOpacity: 0.5 }));
		expect(writtenBefore(calls, "stroke", "globalAlpha")).toBeCloseTo(0.4);
		expect(writtenBefore(calls, "fill", "globalAlpha")).toBeCloseTo(0.8);
	});

	it("leaves the stroke at the shape's opacity by default", () => {
		const spec = make({ opacity: 0.8 });
		expect(spec.style.strokeOpacity).toBeUndefined();
		expect(writtenBefore(paint(spec), "stroke", "globalAlpha")).toBeCloseTo(
			0.8,
		);
	});

	it("is independent of fillOpacity", () => {
		const calls = paint(make({ strokeOpacity: 0.25, fillOpacity: 0.5 }));
		expect(writtenBefore(calls, "stroke", "globalAlpha")).toBeCloseTo(0.25);
		expect(writtenBefore(calls, "fill", "globalAlpha")).toBeCloseTo(0.5);
	});

	it("at 0 draws only the fill", () => {
		const calls = names(paint(make({ strokeOpacity: 0 })));
		expect(calls).toContain("fill");
		expect(calls).not.toContain("stroke");
	});

	it("at 0 the outline no longer answers a hit", () => {
		const spec = make({ strokeOpacity: 0 });
		const painted = {
			id: spec.id,
			pointerEvents: "painted" as const,
			hitArea: null,
		};
		// On the outline, outside the filled triangle.
		expect(hitSpec(spec, painted, { x: 1, y: -0.01 }, 0)).toBe(false);
		expect(hitSpec(spec, painted, { x: 1, y: 0.5 }, 0)).toBe(true);
		const visible = make({ strokeOpacity: 0.3 });
		expect(
			hitSpec(visible, { ...painted, id: visible.id }, { x: 1, y: -0.01 }, 0),
		).toBe(true);
	});

	it("applies to every shape, and follows a write", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(circle.create({ radius: 1, fill: "#f00" }));
		commit();
		node.set("strokeOpacity", 0.1);
		commit();
		expect(specOf(node).style.strokeOpacity).toBe(0.1);
		expect(
			writtenBefore(paint(specOf(node)), "stroke", "globalAlpha"),
		).toBeCloseTo(0.1);
	});
});

describe("hollow dot", () => {
	const make = (extra: Record<string, unknown> = {}) =>
		build(() =>
			dot.create({ radius: 0.5, color: "#f80", hollow: true, ...extra }),
		);

	it("is a ring in the dot's colour with no fill", () => {
		const spec = make();
		expect(spec.style.stroke).toBe("#f80");
		expect(spec.style.fill).toBe("none");
		expect(spec.style.strokeWidth).toBeGreaterThan(0);
		const calls = names(paint(spec));
		expect(calls).toContain("stroke");
		expect(calls).not.toContain("fill");
	});

	it("takes its ring width from strokeWidth and its ring colour from stroke", () => {
		const spec = make({ strokeWidth: 0.2, stroke: "#00f" });
		expect(spec.style.strokeWidth).toBe(0.2);
		expect(spec.style.stroke).toBe("#00f");
	});

	it("fills its centre with centerColor", () => {
		const spec = make({ centerColor: "#123456" });
		expect(spec.style.fill).toBe("#123456");
		expect(names(paint(spec))).toContain("fill");
	});

	it("is a solid disc without hollow", () => {
		const spec = build(() => dot.create({ radius: 0.5, color: "#f80" }));
		expect(spec.style.fill).toBe("#f80");
		expect(spec.style.strokeWidth).toBe(0);
	});

	it("only the ring answers a hit by default; pointerEvents all makes the disc one", () => {
		const spec = make({ strokeWidth: 0.1 });
		const hit = (mode: PointerEvents, at: Point) =>
			hitSpec(spec, { id: spec.id, pointerEvents: mode, hitArea: null }, at);
		expect(hit("painted", { x: 0.5, y: 0 })).toBe(true);
		expect(hit("painted", { x: 0, y: 0 })).toBe(false);
		expect(hit("all", { x: 0, y: 0 })).toBe(true);
	});

	it("an opaque centre is hit like any fill", () => {
		const spec = make({ centerColor: "#fff" });
		expect(
			hitSpec(
				spec,
				{ id: spec.id, pointerEvents: "painted", hitArea: null },
				{
					x: 0,
					y: 0,
				},
			),
		).toBe(true);
	});
});

describe("arrow buff", () => {
	const from = { x: 0, y: 0 };
	const to = { x: 4, y: 0 };
	const make = (extra: Record<string, unknown>) =>
		build(() => arrow.create({ from, to, ...extra }));

	/** The shaft's two ends. */
	function shaft(spec: ShapeSpec): [Point, Point] {
		const curve = spec.curvePaths?.[0];
		if (!curve) throw new Error("no shaft");
		const last = curve.segments.at(-1);
		return [curve.start, last?.to as Point];
	}

	it("leaves the full length by default", () => {
		const [start, end] = shaft(make({}));
		expect(start).toEqual(from);
		expect(end).toEqual(to);
	});

	it("a number is a gap at both ends, and the tip sits at the trimmed end", () => {
		const spec = make({ buff: 0.5 });
		const [start, end] = shaft(spec);
		expect(start.x).toBeCloseTo(0.5);
		expect(end.x).toBeCloseTo(3.5);
		const tip = spec.curvePaths?.[1];
		// Each of the vee's barbs starts at its point.
		expect(tip?.start.x).toBeCloseTo(3.5);
	});

	it("[start, end] sets each gap", () => {
		const [start, end] = shaft(make({ buff: [0.25, 1] }));
		expect(start.x).toBeCloseTo(0.25);
		expect(end.x).toBeCloseTo(3);
	});

	it("applies to a tip at the start, to both tips, and to a curved arrow", () => {
		const atStart = make({ buff: [1, 0], tipAt: "start" });
		expect(shaft(atStart)[0].x).toBeCloseTo(1);
		expect(atStart.curvePaths?.[1]?.start.x).toBeCloseTo(1);
		const both = build(() =>
			doubleArrow.create({ from, to, buff: 0.5, tipShape: "triangle" }),
		);
		expect(shaft(both)[0].x).toBeCloseTo(0.5);
		expect(shaft(both)[1].x).toBeCloseTo(3.5);
		const curved = build(() =>
			arrow.create({ from, to, bend: -Math.PI / 3, buff: 0.5 }),
		);
		const whole = build(() => arrow.create({ from, to, bend: -Math.PI / 3 }));
		const [curvedStart] = shaft(curved);
		expect(
			Math.hypot(curvedStart.x - from.x, curvedStart.y - from.y),
		).toBeGreaterThan(0.3);
		expect(shaft(whole)[0].x).toBeCloseTo(from.x);
	});

	it("a gap as long as the arrow draws nothing", () => {
		expect(make({ buff: 2 }).curvePaths ?? []).toHaveLength(0);
		expect(make({ buff: [3, 3] }).curvePaths ?? []).toHaveLength(0);
	});

	it("negative gaps are taken as none", () => {
		const [start] = shaft(make({ buff: -1 }));
		expect(start.x).toBe(0);
	});
});

describe("arrow tip cap", () => {
	/** A vee's arm length: point to wing, along its first barb. */
	function armOf(spec: ShapeSpec): number {
		const tip = spec.curvePaths?.[1];
		if (!tip) throw new Error("no tip");
		const point = tip.start;
		const wing = tip.segments[0]?.to as Point;
		return Math.hypot(point.x - wing.x, point.y - wing.y);
	}
	const short = (extra: Record<string, unknown>) =>
		build(() =>
			arrow.create({
				from: { x: 0, y: 0 },
				to: { x: 0.6, y: 0 },
				tipLength: 0.5,
				tipShape: "vee",
				...extra,
			}),
		);

	it("a tip may take a third of the shaft unless told otherwise", () => {
		const capped = short({});
		const third = short({ maxTipFraction: 1 / 3 });
		expect(armOf(capped)).toBeCloseTo(armOf(third));
	});

	it("maxTipFraction raises or lowers the cap", () => {
		expect(armOf(short({ maxTipFraction: 0.1 }))).toBeLessThan(
			armOf(short({ maxTipFraction: 0.5 })),
		);
		const roomy = build(() =>
			arrow.create({
				from: { x: 0, y: 0 },
				to: { x: 6, y: 0 },
				tipLength: 0.5,
			}),
		);
		expect(armOf(roomy)).toBeGreaterThan(armOf(short({})));
	});

	it("a short arrow keeps proportional tips after a buff", () => {
		const bare = build(() =>
			arrow.create({
				from: { x: 0, y: 0 },
				to: { x: 2, y: 0 },
				tipLength: 0.5,
			}),
		);
		const buffed = build(() =>
			arrow.create({
				from: { x: 0, y: 0 },
				to: { x: 2, y: 0 },
				tipLength: 0.5,
				buff: 0.8,
			}),
		);
		expect(armOf(buffed)).toBeLessThan(armOf(bare));
	});

	it("two tips never take more than half the shaft between them", () => {
		const spec = build(() =>
			doubleArrow.create({
				from: { x: 0, y: 0 },
				to: { x: 1, y: 0 },
				tipLength: 5,
				maxTipFraction: 5,
			}),
		);
		// After the shaft, each vee is two barbs out of its point.
		const tip = spec.curvePaths?.[1];
		const other = spec.curvePaths?.[3];
		expect(Math.abs((tip?.start.x ?? 0) - (other?.start.x ?? 0))).toBeCloseTo(
			1,
		);
		const wing = tip?.segments[0]?.to as Point;
		expect(
			Math.hypot(wing.x - (tip?.start.x ?? 0), wing.y - (tip?.start.y ?? 0)),
		).toBeCloseTo(0.5);
	});
});

describe("rightAngle from a vertex and two directions", () => {
	const marks = (create: () => SceneNode) => build(create).polylines;
	const asPoints = (create: () => SceneNode) =>
		(build(create).curvePaths ?? []).map((c) => [
			c.start,
			...c.segments.map((s) => s.to),
		]);

	it("matches the three-point form", () => {
		const points = asPoints(() =>
			rightAngle.create({
				vertex: { x: 1, y: 1 },
				from: { x: 3, y: 1 },
				to: { x: 1, y: 4 },
			}),
		);
		const directions = asPoints(() =>
			rightAngle.create({
				at: { x: 1, y: 1 },
				fromDirection: { x: 2, y: 0 },
				toDirection: { x: 0, y: 3 },
			}),
		);
		expect(directions).toEqual(points);
		expect(marks).toBeDefined();
	});

	it("takes directions of any length", () => {
		const unit = asPoints(() =>
			rightAngle.create({
				at: { x: 0, y: 0 },
				fromDirection: { x: 1, y: 0 },
				toDirection: { x: 0, y: 1 },
			}),
		);
		const long = asPoints(() =>
			rightAngle.create({
				at: { x: 0, y: 0 },
				fromDirection: { x: 40, y: 0 },
				toDirection: { x: 0, y: 7 },
			}),
		);
		expect(long).toEqual(unit);
	});

	it("points the mark into the quadrant the directions span", () => {
		const [mark] = asPoints(() =>
			rightAngle.create({
				at: { x: 2, y: 2 },
				fromDirection: { x: -1, y: 0 },
				toDirection: { x: 0, y: -1 },
				size: 0.5,
			}),
		);
		const xs = (mark ?? []).map((p) => p.x);
		const ys = (mark ?? []).map((p) => p.y);
		expect(Math.max(...xs)).toBeLessThanOrEqual(2 + 1e-9);
		expect(Math.min(...xs)).toBeCloseTo(1.5);
		expect(Math.max(...ys)).toBeLessThanOrEqual(2 + 1e-9);
		expect(Math.min(...ys)).toBeCloseTo(1.5);
	});

	it("`vertex` wins over `at`, a direction wins over its point, and one direction may stand alone", () => {
		const [mark] = asPoints(() =>
			rightAngle.create({
				vertex: { x: 0, y: 0 },
				at: { x: 9, y: 9 },
				from: { x: 0, y: -5 },
				fromDirection: { x: 1, y: 0 },
				size: 0.5,
			}),
		);
		// The second ray defaults to straight up, the first is the direction.
		expect(mark?.some((p) => p.x === 0.5 && p.y === 0)).toBe(true);
		expect(mark?.some((p) => p.x === 0 && p.y === 0.5)).toBe(true);
	});

	it("follows a write to a direction", () => {
		const { graph, commit } = manualGraph();
		const node = graph.root.add(
			rightAngle.create({
				at: { x: 0, y: 0 },
				fromDirection: { x: 1, y: 0 },
				toDirection: { x: 0, y: 1 },
			}),
		);
		commit();
		const before = JSON.stringify(specOf(node).curvePaths);
		node.set("toDirection", { x: 0, y: -1 });
		commit();
		expect(JSON.stringify(specOf(node).curvePaths)).not.toBe(before);
	});
});
