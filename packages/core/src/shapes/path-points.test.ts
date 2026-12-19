/**
 * A `path` over `points` as a reactive polyline: growing and shrinking arrays, data units inside
 * axes (linear, and log with its resampling), and the time it takes at ten thousand points.
 */

import { describe, expect, it } from "vitest";
import { axes } from "../coords/axes.js";
import { mount } from "../coords/test-scene.js";
import type { Point } from "../geometry/index.js";
import { track } from "../reactive/index.js";
import { path } from "./path.js";

const line = (count: number): Point[] =>
	Array.from({ length: count }, (_, i) => ({ x: i, y: 2 * i }));

const traced = (scene: ReturnType<typeof mount>, zIndex = 11) => {
	const found = scene.shapes().filter((s) => s.zIndex === zIndex);
	expect(found).toHaveLength(1);
	return found[0]?.polylines[0] ?? [];
};

describe("path over reactive points", () => {
	it("grows, shrinks and empties with a track", () => {
		const points = track<Point[]>(line(2));
		const scene = mount(path.create({ points, zIndex: 11 }));
		expect(traced(scene)).toHaveLength(2);
		for (const n of [5, 40, 3]) {
			points.set(line(n));
			scene.commit();
			expect(traced(scene)).toHaveLength(n);
		}
		points.set([]);
		scene.commit();
		expect(
			scene.shapes().every((s) => s.polylines.every((p) => p.length === 0)),
		).toBe(true);
	});

	it("is open and unfilled by default", () => {
		const scene = mount(path.create({ points: line(4), zIndex: 11 }));
		expect(scene.shapes()[0]?.closed).toBe(false);
	});

	describe("inside axes", () => {
		const plot = (
			points: Point[] | ReturnType<typeof track<Point[]>>,
			extra = {},
		) =>
			mount(
				axes.create({
					xRange: [0, 10],
					yRange: [0, 100],
					width: 10,
					height: 5,
					axis: { numbers: false },
					...extra,
					children: [path.create({ points, zIndex: 11 })],
				}),
			);

		it("maps the vertices from data units", () => {
			const points = plot([
				{ x: 0, y: 0 },
				{ x: 10, y: 100 },
			]);
			const [a, b] = traced(points);
			expect(a?.x).toBeCloseTo(-5, 9);
			expect(b?.y).toBeCloseTo(2.5, 9);
		});

		it("follows a growing track in data units", () => {
			const points = track<Point[]>([{ x: 0, y: 0 }]);
			const scene = plot(points);
			points.set([
				{ x: 0, y: 0 },
				{ x: 5, y: 50 },
				{ x: 10, y: 100 },
			]);
			scene.commit();
			const polyline = traced(scene);
			expect(polyline).toHaveLength(3);
			expect(polyline[1]?.x).toBeCloseTo(0, 9);
		});

		it("bends a few points on a log axis and thins the resampling of many", () => {
			const logAxes = {
				xRange: [1, 1000],
				yRange: [1, 100],
				xAxis: { scale: "log", numbers: false },
				yAxis: { scale: "log", numbers: false },
			};
			const few = plot(
				[
					{ x: 1, y: 1 },
					{ x: 1000, y: 100 },
				],
				logAxes,
			);
			expect(traced(few).length).toBeGreaterThan(8);

			const many = Array.from({ length: 5_000 }, (_, i) => ({
				x: 1 + i / 5,
				y: 1 + (i % 99),
			}));
			const dense = plot(many, logAxes);
			// Vertices stay; the resampling between them is budgeted, not 48 per segment.
			expect(traced(dense).length).toBeGreaterThanOrEqual(5_000);
			expect(traced(dense).length).toBeLessThan(20_000);
		});
	});

	describe("at ten thousand points", () => {
		it("appends a point within a generous budget, linear and log", () => {
			const all = Array.from({ length: 10_000 }, (_, i) => ({
				x: 1 + i / 10,
				y: 1 + 50 * (1 + Math.sin(i / 30)),
			}));
			for (const scale of ["linear", "log"] as const) {
				const points = track<Point[]>(all.slice(0, 9_000));
				const scene = mount(
					axes.create({
						xRange: [1, 1001],
						yRange: [1, 101],
						width: 10,
						height: 5,
						xAxis: { scale, numbers: false },
						yAxis: { scale, numbers: false },
						children: [path.create({ points, zIndex: 11 })],
					}),
				);
				const started = performance.now();
				for (let n = 9_001; n <= 9_020; n++) {
					points.set(all.slice(0, n));
					scene.commit();
				}
				const perUpdate = (performance.now() - started) / 20;
				expect(traced(scene).length).toBeGreaterThanOrEqual(9_020);
				expect(perUpdate).toBeLessThan(150);
			}
		});
	});
});
