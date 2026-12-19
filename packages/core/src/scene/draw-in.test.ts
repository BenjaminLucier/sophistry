/**
 * `drawIn`: a shape draws its stroke on when it first has something to paint,
 * on the clock in scope, honouring delay, easing, reduced motion, `visible`,
 * `progress` and disposal.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { track } from "../reactive/index.js";
import { circle, line, path, rect } from "../shapes/index.js";
import type { ShapeSpec } from "../spec/types.js";
import { resolveTheme } from "../themes/index.js";
import { createClock } from "../tween/clock.js";
import { clockContext, reducedMotionContext, themeContext } from "./context.js";
import { SceneGraph } from "./graph.js";
import { group } from "./group.js";
import type { SceneNode } from "./types.js";

beforeEach(() => {
	vi.stubGlobal("requestAnimationFrame", () => 0);
});

function setup(reduced = false) {
	const clock = createClock();
	const graph = new SceneGraph({ schedule: () => {} });
	graph.root.provide(themeContext, resolveTheme({ mode: "dark" }));
	graph.root.provide(clockContext, clock);
	if (reduced) graph.root.provide(reducedMotionContext, track(true));
	const commit = () => graph.commit();
	/** Advances the clock and commits, as a frame would. */
	const advance = (seconds: number) => {
		clock.advance(seconds);
		commit();
	};
	return { graph, clock, commit, advance };
}

const progressOf = (node: SceneNode) =>
	(node.spec as ShapeSpec | null)?.progress;

describe("drawIn", () => {
	it("draws a stroke on over one second by default, linearly", () => {
		const { graph, commit, advance } = setup();
		const node = graph.root.add(
			line.create({ from: { x: 0, y: 0 }, to: { x: 1, y: 0 }, drawIn: true }),
		);
		commit();
		expect(node.spec).toBeNull();
		advance(0.25);
		expect(progressOf(node)).toBeCloseTo(0.25);
		advance(0.5);
		expect(progressOf(node)).toBeCloseTo(0.75);
		advance(0.5);
		expect(progressOf(node)).toBe(1);
	});

	it("takes duration, delay and easing", () => {
		const { graph, commit, advance } = setup();
		const node = graph.root.add(
			path.create({
				points: [
					{ x: 0, y: 0 },
					{ x: 2, y: 0 },
				],
				drawIn: { duration: 2, delay: 1, easing: "in" },
			}),
		);
		commit();
		advance(0.9);
		expect(node.spec).toBeNull();
		advance(1.1);
		const halfway = progressOf(node) as number;
		expect(halfway).toBeGreaterThan(0);
		expect(halfway).toBeLessThan(0.5);
		advance(2);
		expect(progressOf(node)).toBe(1);
	});

	it("does nothing without it, or with false", () => {
		const { graph, commit } = setup();
		const plain = graph.root.add(circle.create({ radius: 1 }));
		const off = graph.root.add(circle.create({ radius: 1, drawIn: false }));
		commit();
		expect(progressOf(plain)).toBe(1);
		expect(progressOf(off)).toBe(1);
	});

	it("multiplies into progress", () => {
		const { graph, commit, advance } = setup();
		const progress = track(0.5);
		const node = graph.root.add(
			circle.create({ radius: 1, progress, drawIn: { duration: 1 } }),
		);
		commit();
		advance(0.5);
		expect(progressOf(node)).toBeCloseTo(0.25);
		progress.set(1);
		commit();
		expect(progressOf(node)).toBeCloseTo(0.5);
		advance(1);
		expect(progressOf(node)).toBe(1);
	});

	it("starts when the shape first becomes visible, not at creation", () => {
		const { graph, commit, advance } = setup();
		const shown = track(false);
		const node = graph.root.add(
			circle.create({ radius: 1, visible: shown, drawIn: true }),
		);
		commit();
		advance(5);
		expect(node.spec).toBeNull();
		shown.set(true);
		commit();
		expect(node.spec).toBeNull();
		advance(0.5);
		expect(progressOf(node)).toBeCloseTo(0.5);
	});

	it("plays once: hiding and showing again does not replay", () => {
		const { graph, commit, advance } = setup();
		const shown = track(true);
		const node = graph.root.add(
			circle.create({ radius: 1, visible: shown, drawIn: true }),
		);
		commit();
		advance(1);
		shown.set(false);
		commit();
		shown.set(true);
		commit();
		expect(progressOf(node)).toBe(1);
	});

	it("waits for async geometry, such as a typeset formula", async () => {
		const { graph, commit, advance } = setup();
		const { defineShape, shapeProps } = await import("./shape.js");
		let resolve: (() => void) | undefined;
		const slow = defineShape<
			Record<never, never> & import("./shape.js").ShapeProps
		>({
			name: "Slow",
			props: { ...shapeProps },
			geometry: () =>
				new Promise((done) => {
					resolve = () =>
						done({
							closed: false,
							polylines: [
								[
									{ x: 0, y: 0 },
									{ x: 1, y: 0 },
								],
							],
						});
				}),
		});
		const node = graph.root.add(slow.create({ drawIn: true }));
		commit();
		advance(3);
		expect(node.spec).toBeNull();
		resolve?.();
		await Promise.resolve();
		commit();
		advance(0.4);
		expect(progressOf(node)).toBeCloseTo(0.4);
	});

	it("is drawn at once under reduced motion", () => {
		const { graph, commit } = setup(true);
		const node = graph.root.add(circle.create({ radius: 1, drawIn: true }));
		commit();
		commit();
		expect(progressOf(node)).toBe(1);
	});

	it("stops with the node", () => {
		const { graph, clock, commit, advance } = setup();
		const node = graph.root.add(circle.create({ radius: 1, drawIn: true }));
		commit();
		advance(0.25);
		node.dispose();
		expect(() => {
			clock.advance(2);
			commit();
		}).not.toThrow();
	});

	it("works in a group, and on a rect", () => {
		const { graph, commit, advance } = setup();
		const child = rect.create({ width: 1, height: 1, drawIn: { duration: 2 } });
		graph.root.add(group.create({ opacity: 0.5, children: [child] }));
		commit();
		advance(1);
		expect(progressOf(child)).toBeCloseTo(0.5);
		expect((child.spec as ShapeSpec).style.opacity).toBeCloseTo(0.5);
	});
});
