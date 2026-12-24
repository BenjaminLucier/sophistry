/**
 * `dots`: one batched node for any number of points: placement, growing and shrinking arrays,
 * per-point styles, trail and fade, data units inside axes (linear and log), tapping, and the
 * time it takes at ten thousand points.
 */

import { describe, expect, it, vi } from "vitest";
import { axes } from "../coords/axes.js";
import { mount } from "../coords/test-scene.js";
import type { Point } from "../geometry/index.js";
import type { ScenePointerEvent } from "../interact/types.js";
import { track } from "../reactive/index.js";
import type { SceneNode } from "../scene/types.js";
import type { MarksSpec } from "../spec/types.js";
import { dots } from "./dots.js";

/** Every batched spec in the frame. */
function marks(scene: ReturnType<typeof mount>): MarksSpec[] {
	return scene.graph.frame.filter((s): s is MarksSpec => s.kind === "marks");
}

/** The one batch the dots draw. */
function batch(scene: ReturnType<typeof mount>): MarksSpec {
	const found = marks(scene).filter((spec) => spec.shape.kind === "circle");
	expect(found).toHaveLength(1);
	return found[0] as MarksSpec;
}

/** Each item's fill, whether the batch stores one for all or a list. */
const fillsOf = (spec: MarksSpec): string[] =>
	Array.from({ length: spec.count }, (_, i) =>
		typeof spec.fills === "string" ? spec.fills : (spec.fills[i] as string),
	);

const centersOf = (spec: MarksSpec) =>
	Array.from(spec.centers.slice(0, spec.count * 2));

/** The node's handlers, as the pointer system reads them. */
function handlers(node: SceneNode) {
	const batched = (node as unknown as { children: SceneNode[] })
		.children[0] as unknown as {
		interactionHandlers(): {
			onTap?: (event: ScenePointerEvent) => void;
			itemLabel?: (item: number) => string | undefined;
			itemSelected?: (item: number) => boolean;
		};
	};
	return batched.interactionHandlers();
}

const line = (count: number): Point[] =>
	Array.from({ length: count }, (_, i) => ({ x: i, y: 2 * i }));

describe("dots", () => {
	it("draws every point as one batched node, in scene units", () => {
		const scene = mount(dots.create({ points: line(3), radius: 0.2 }));
		expect(marks(scene)).toHaveLength(1);
		const spec = batch(scene);
		expect(spec.count).toBe(3);
		expect(centersOf(spec)).toEqual([0, 0, 1, 2, 2, 4]);
		expect(Array.from(spec.extents.slice(0, 3))).toEqual([0.2, 0.2, 0.2]);
	});

	it("grows, shrinks and empties with a track of points", () => {
		const points = track<Point[]>(line(2));
		const scene = mount(dots.create({ points }));
		expect(batch(scene).count).toBe(2);

		points.set(line(5));
		scene.commit();
		expect(batch(scene).count).toBe(5);
		expect(centersOf(batch(scene)).slice(8)).toEqual([4, 8]);

		points.set(line(1));
		scene.commit();
		expect(batch(scene).count).toBe(1);

		points.set([]);
		scene.commit();
		const all = marks(scene);
		expect(all.length === 0 || all[0]?.count === 0).toBe(true);
	});

	it("keeps drawing as points are appended one at a time", () => {
		const points = track<Point[]>([]);
		const scene = mount(dots.create({ points }));
		for (let n = 1; n <= 50; n++) {
			points.set(line(n));
			scene.commit();
			expect(batch(scene).count).toBe(n);
		}
	});

	it("styles each point by a function of the point and its index", () => {
		const seen: [Point, number][] = [];
		const scene = mount(
			dots.create({
				points: line(3),
				radius: (point, index) => {
					seen.push([point, index]);
					return 0.1 * (index + 1);
				},
				fill: (_point, index) => (index === 1 ? "#ff0000" : "#0000ff"),
				opacity: (point) => (point.x === 2 ? 0.5 : 1),
			}),
		);
		const spec = batch(scene);
		expect(
			Array.from(spec.extents.slice(0, 3)).map((r) => +r.toFixed(6)),
		).toEqual([0.1, 0.2, 0.3]);
		const fills = fillsOf(spec);
		expect(fills[1]).not.toBe(fills[0]);
		expect(fills[0]).toBe(fills[2]);
		expect(Array.from(spec.alphas?.slice(0, 3) ?? [])).toEqual([1, 1, 0.5]);
		expect(seen.some(([point, index]) => point.x === index)).toBe(true);
	});

	it("takes one value for every point", () => {
		const scene = mount(
			dots.create({ points: line(4), fill: "#00ff00", opacity: 0.5 }),
		);
		const spec = batch(scene);
		expect(new Set(fillsOf(spec)).size).toBe(1);
		// One opacity for all is the batch's own, with no per-item list.
		expect(spec.alphas).toBeNull();
		expect(spec.style.opacity).toBe(0.5);
	});

	it("re-reads a per-point function when the prop is replaced", () => {
		const fill = track<(point: Point, index: number) => string>(
			() => "#ff0000",
		);
		const scene = mount(dots.create({ points: line(2), fill }));
		const before = fillsOf(batch(scene))[0];
		fill.set(() => "#0000ff");
		scene.commit();
		expect(fillsOf(batch(scene))[0]).not.toBe(before);
	});

	it("draws only the newest points of a trail, keeping their indices", () => {
		const seen: number[] = [];
		const scene = mount(
			dots.create({
				points: line(10),
				trail: 3,
				fill: (_point, index) => {
					seen.push(index);
					return "#ffffff";
				},
			}),
		);
		const spec = batch(scene);
		expect(spec.count).toBe(3);
		expect(centersOf(spec)).toEqual([7, 14, 8, 16, 9, 18]);
		expect(Math.min(...seen)).toBe(7);
	});

	it("fades older points by index", () => {
		const scene = mount(dots.create({ points: line(5), fade: true }));
		const alphas = Array.from(batch(scene).alphas?.slice(0, 5) ?? []);
		expect(alphas[0]).toBeCloseTo(0, 6);
		expect(alphas[4]).toBeCloseTo(1, 6);
		expect(alphas[2]).toBeCloseTo(0.5, 6);
		for (let i = 1; i < alphas.length; i++) {
			expect(alphas[i] as number).toBeGreaterThan(alphas[i - 1] as number);
		}

		const floored = mount(
			dots.create({ points: line(5), fade: 0.2, trail: 3, opacity: 0.5 }),
		);
		const trailed = Array.from(batch(floored).alphas?.slice(0, 3) ?? []);
		expect(trailed[0]).toBeCloseTo(0.1, 6);
		expect(trailed[2]).toBeCloseTo(0.5, 6);
	});

	it("hides with visible: false", () => {
		const scene = mount(dots.create({ points: line(3), visible: false }));
		const all = marks(scene).filter((spec) => spec.count > 0);
		expect(all).toHaveLength(0);
	});

	describe("interaction", () => {
		it("is not interactive without onPoint or pointLabel", () => {
			const node = dots.create({ points: line(3) });
			mount(node);
			const { onTap, itemLabel } = handlers(node);
			expect(onTap).toBeUndefined();
			expect(itemLabel).toBeUndefined();
		});

		it("taps by point, with its index in the full array", () => {
			const onPoint = vi.fn();
			const node = dots.create({
				points: line(6),
				trail: 2,
				onPoint,
				pointLabel: (_point, index) => `sample ${index}`,
				selected: (_point, index) => index === 5,
			});
			mount(node);
			const interaction = handlers(node);
			interaction.onTap?.({ item: 1 } as ScenePointerEvent);
			expect(onPoint).toHaveBeenCalledWith({ x: 5, y: 10 }, 5);
			expect(interaction.itemLabel?.(0)).toBe("sample 4");
			expect(interaction.itemSelected?.(1)).toBe(true);
			expect(interaction.itemSelected?.(0)).toBe(false);
		});

		it("ignores taps while disabled and taps off every point", () => {
			const onPoint = vi.fn();
			const node = dots.create({ points: line(3), onPoint, disabled: true });
			mount(node);
			handlers(node).onTap?.({ item: 1 } as ScenePointerEvent);
			expect(onPoint).not.toHaveBeenCalled();

			const live = dots.create({ points: line(3), onPoint });
			mount(live);
			handlers(live).onTap?.({ item: null } as ScenePointerEvent);
			expect(onPoint).not.toHaveBeenCalled();
		});
	});

	describe("inside axes", () => {
		const plot = (
			points: Point[] | ReturnType<typeof track<Point[]>>,
			extra: Record<string, unknown> = {},
		) =>
			mount(
				axes.create({
					xRange: [0, 10],
					yRange: [0, 100],
					width: 10,
					height: 5,
					axis: { numbers: false },
					...extra,
					children: [
						dots.create({
							points,
							radius: 0.2,
							fill: (point) => (point.x > 5 ? "#ff0000" : "#0000ff"),
						}),
					],
				}),
			);

		it("places points in data units and keeps radius in scene units", () => {
			const scene = plot([
				{ x: 0, y: 0 },
				{ x: 5, y: 50 },
				{ x: 10, y: 100 },
			]);
			const spec = batch(scene);
			const centers = centersOf(spec);
			expect(centers[0]).toBeCloseTo(-5, 9);
			expect(centers[1]).toBeCloseTo(-2.5, 9);
			expect(centers[2]).toBeCloseTo(0, 9);
			expect(centers[4]).toBeCloseTo(5, 9);
			expect(centers[5]).toBeCloseTo(2.5, 9);
			expect(spec.extents[0]).toBeCloseTo(0.2, 9);
		});

		it("hands per-point functions the point in data units", () => {
			const scene = plot([
				{ x: 2, y: 20 },
				{ x: 8, y: 80 },
			]);
			const fills = fillsOf(batch(scene));
			expect(fills[0]).not.toBe(fills[1]);
		});

		it("follows a growing track in data units", () => {
			const points = track<Point[]>([{ x: 0, y: 0 }]);
			const scene = plot(points);
			points.set([
				{ x: 0, y: 0 },
				{ x: 10, y: 100 },
			]);
			scene.commit();
			const centers = centersOf(batch(scene));
			expect(batch(scene).count).toBe(2);
			expect(centers[2]).toBeCloseTo(5, 9);
			expect(centers[3]).toBeCloseTo(2.5, 9);
		});

		it("maps through a logarithmic axis", () => {
			const scene = plot([{ x: 10, y: 10 }], {
				xRange: [1, 1000],
				yRange: [1, 100],
				xAxis: { scale: "log", numbers: false },
				yAxis: { scale: "log", numbers: false },
			});
			const centers = centersOf(batch(scene));
			expect(centers[0]).toBeCloseTo(-5 + 10 / 3, 6);
			expect(centers[1]).toBeCloseTo(0, 6);
		});

		it("follows a change of the axes' range", () => {
			const yRange = track<[number, number]>([0, 100]);
			const scene = plot([{ x: 5, y: 50 }], { yRange });
			expect(centersOf(batch(scene))[1]).toBeCloseTo(0, 9);
			yRange.set([0, 200]);
			scene.commit();
			expect(centersOf(batch(scene))[1]).toBeCloseTo(-1.25, 9);
		});
	});

	describe("at ten thousand points", () => {
		const many = (count: number): Point[] =>
			Array.from({ length: count }, (_, i) => ({
				x: i / 100,
				y: Math.sin(i / 50) * 50 + 50,
			}));

		it("draws them as one batch", () => {
			const scene = mount(
				dots.create({
					points: many(10_000),
					radius: (_point, index) => 0.02 + (index % 3) * 0.01,
					fill: (_point, index) => (index % 2 ? "#ff0000" : "#0000ff"),
					opacity: 0.8,
				}),
			);
			expect(marks(scene)).toHaveLength(1);
			expect(batch(scene).count).toBe(10_000);
		});

		it("appends a point to ten thousand within a generous budget", () => {
			const all = many(10_000);
			const points = track<Point[]>(all.slice(0, 9_000));
			const scene = mount(
				axes.create({
					xRange: [0, 100],
					yRange: [0, 100],
					width: 10,
					height: 5,
					children: [
						dots.create({
							points,
							fill: (_point, index) => (index % 2 ? "#ff0000" : "#0000ff"),
						}),
					],
				}),
			);
			const started = performance.now();
			for (let n = 9_001; n <= 9_020; n++) {
				points.set(all.slice(0, n));
				scene.commit();
			}
			const perUpdate = (performance.now() - started) / 20;
			expect(batch(scene).count).toBe(9_020);
			// Tens of milliseconds would be a bug; this leaves room for a slow machine.
			expect(perUpdate).toBeLessThan(150);
		});
	});
});

describe("a trail that is not a number", () => {
	it("draws every point", () => {
		const scene = mount();
		scene.graph.root.add(
			dots.create({
				points: [
					{ x: 0, y: 0 },
					{ x: 1, y: 1 },
				],
				trail: Number.NaN,
			}),
		);
		scene.graph.commit();
		expect(batch(scene).count).toBe(2);
	});
});
