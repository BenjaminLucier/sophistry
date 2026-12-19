import { describe, expect, it } from "vitest";
import { derive, track } from "../reactive/index.js";
import { draggable } from "./drag.js";
import { angleParam, scalarParam } from "./param.js";
import type { ScenePointerEvent } from "./types.js";

/** A pointer event at scene-local `(x, y)`, with no screen movement threshold in play. */
function at(x: number, y: number): ScenePointerEvent {
	return {
		native: { clientX: x * 10, clientY: y * 10, target: null },
		pointerId: 1,
		canonical: { x, y },
		scene: { x, y },
		local: { x, y },
		camera: 0,
		id: 1,
		pick: () => null,
		stopPropagation: () => {},
	} as unknown as ScenePointerEvent;
}

const RIGHT = { x: 1, y: 0 };
const LEFT = { x: -1, y: 0 };
const UP = { x: 0, y: -1 };

/** Drags from the handle's own point to `(x, y)`, straight away. */
function dragTo(
	props: ReturnType<typeof draggable>,
	from: { x: number; y: number },
	to: { x: number; y: number },
): void {
	props.drag.start(at(from.x, from.y));
	props.drag.move(at(to.x, to.y));
	props.drag.end(at(to.x, to.y), false);
}

describe("draggable on a constrained number track", () => {
	// A 0..10 slider laid along x from 0 to 5 scene units.
	const slider = (value: ReturnType<typeof track<number>>, options = {}) =>
		draggable(value, {
			param: scalarParam({ x: 0, y: 0 }, { x: 5, y: 0 }, options),
			threshold: 0,
		});

	it("takes the range and step from the track for the param and the write", () => {
		const value = track(0, { range: [1, 9], step: 2 });
		const props = slider(value);
		dragTo(props, { x: 0.5, y: 0 }, { x: 2.6, y: 0 });
		// 2.6 of 5 along 1..9 is 5.16, snapped from 1 in steps of 2.
		expect(value.peek()).toBe(5);
		dragTo(props, { x: 2.5, y: 0 }, { x: 9, y: 0 });
		expect(value.peek()).toBe(9);
		dragTo(props, { x: 5, y: 0 }, { x: -9, y: 0 });
		expect(value.peek()).toBe(1);
	});

	it("lets the param's own range and step win", () => {
		const value = track(0, { range: [0, 100], step: 10 });
		const props = slider(value, { range: [0, 4], step: 0.5 });
		dragTo(props, { x: 0, y: 0 }, { x: 2.6, y: 0 });
		// The param maps 2.6/5 of 0..4 to 2.08 and snaps it to 2; the track keeps 2 on its 10-grid as 0.
		expect(value.peek()).toBe(0);
	});

	it("reports the settled value to the callbacks", () => {
		const value = track(0, { range: [0, 10], step: 1, exclude: [5] });
		const seen: number[] = [];
		const props = draggable(value, {
			param: scalarParam({ x: 0, y: 0 }, { x: 10, y: 0 }),
			threshold: 0,
			onDrag: (next) => void seen.push(next),
		});
		dragTo(props, { x: 0, y: 0 }, { x: 5.2, y: 0 });
		expect(seen.at(-1)).toBe(6);
		expect(value.peek()).toBe(6);
	});

	it("follows a reactive range during a drag", () => {
		const cap = track(10);
		const value = track(0, {
			range: derive(cap, (max) => [0, max] as const),
			step: 1,
		});
		const props = slider(value);
		dragTo(props, { x: 0, y: 0 }, { x: 5, y: 0 });
		expect(value.peek()).toBe(10);
		cap.set(4);
		dragTo(props, { x: 5, y: 0 }, { x: 2.5, y: 0 });
		expect(value.peek()).toBe(2);
	});

	it("uses the track's step for arrow keys, and Shift keeps it", () => {
		const value = track(2, { range: [0, 10], step: 2 });
		const props = slider(value);
		props.keyboard.nudge(RIGHT, false);
		expect(value.peek()).toBe(4);
		props.keyboard.nudge(RIGHT, true);
		expect(value.peek()).toBe(6);
		props.keyboard.nudge(LEFT, false);
		props.keyboard.nudge(LEFT, false);
		expect(value.peek()).toBe(2);
	});

	it("clamps arrow keys to the track's range", () => {
		const value = track(9, { range: [0, 10], step: 2 });
		const props = slider(value);
		props.keyboard.nudge(RIGHT, false);
		expect(value.peek()).toBe(10);
		props.keyboard.nudge(RIGHT, false);
		expect(value.peek()).toBe(10);
	});

	it("skips an excluded value on arrow keys", () => {
		const value = track(-1, { range: [-3, 3], step: 1, exclude: [0] });
		const props = slider(value);
		props.keyboard.nudge(RIGHT, false);
		expect(value.peek()).toBe(1);
	});

	it("a log track is dragged evenly in log space and keys move a factor", () => {
		const value = track(1, { range: [1, 100], step: 10, scale: "log" });
		const props = slider(value);
		dragTo(props, { x: 0, y: 0 }, { x: 2.5, y: 0 });
		expect(value.peek()).toBe(10);
		props.keyboard.nudge(RIGHT, false);
		expect(value.peek()).toBe(100);
		props.keyboard.nudge(LEFT, false);
		expect(value.peek()).toBe(10);
	});

	it("a cancelled drag puts the origin back", () => {
		const value = track(4, { range: [0, 10], step: 1 });
		const props = slider(value);
		props.drag.start(at(2, 0));
		props.drag.move(at(4, 0));
		props.drag.end(at(4, 0), true);
		expect(value.peek()).toBe(4);
	});
});

describe("draggable on a constrained point track", () => {
	it("clamps and snaps a drag through the track", () => {
		const point = track(
			{ x: 1, y: 1 },
			{ range: { x: [0, 4], y: [0, 4] }, step: 0.5 },
		);
		const props = draggable(point, { threshold: 0 });
		dragTo(props, { x: 1, y: 1 }, { x: 2.3, y: 9 });
		expect(point.peek()).toEqual({ x: 2.5, y: 4 });
	});

	it("takes the arrow-key step per axis from the track", () => {
		const point = track({ x: 1, y: 2 }, { step: { x: 0.5, y: 2 } });
		const props = draggable(point, { threshold: 0 });
		props.keyboard.nudge(RIGHT, false);
		expect(point.peek()).toEqual({ x: 1.5, y: 2 });
		props.keyboard.nudge({ x: 0, y: 1 }, false);
		expect(point.peek()).toEqual({ x: 1.5, y: 4 });
	});

	it("an explicit step wins over the track's", () => {
		const point = track({ x: 0, y: 0 }, { step: 1 });
		const props = draggable(point, { threshold: 0, step: 3 });
		props.keyboard.nudge(RIGHT, false);
		expect(point.peek()).toEqual({ x: 3, y: 0 });
	});

	it("a key moves to the next listed point in its direction", () => {
		const point = track(
			{ x: 0, y: 0 },
			{
				snapTo: [
					{ x: 0, y: 0 },
					{ x: 3, y: 0 },
					{ x: 3, y: -2 },
					{ x: -5, y: 0 },
				],
			},
		);
		const props = draggable(point, { threshold: 0 });
		props.keyboard.nudge(RIGHT, false);
		expect(point.peek()).toEqual({ x: 3, y: 0 });
		props.keyboard.nudge(UP, false);
		expect(point.peek()).toEqual({ x: 3, y: -2 });
		props.keyboard.nudge(UP, false);
		expect(point.peek()).toEqual({ x: 3, y: -2 });
		props.keyboard.nudge(LEFT, false);
		expect(point.peek()).toEqual({ x: 0, y: 0 });
	});

	it("a drag snaps to the nearest listed point", () => {
		const point = track(
			{ x: 0, y: 0 },
			{
				snapTo: [
					{ x: 0, y: 0 },
					{ x: 4, y: 0 },
				],
			},
		);
		const props = draggable(point, { threshold: 0 });
		dragTo(props, { x: 0, y: 0 }, { x: 3, y: 0.2 });
		expect(point.peek()).toEqual({ x: 4, y: 0 });
	});
});

describe("angleParam on a constrained track", () => {
	it("leaves the angle's own step and clamp to the param, and clamps through the track", () => {
		const angle = track(0, { range: [0, Math.PI / 2] });
		const props = draggable(angle, {
			param: angleParam({ x: 0, y: 0 }, { radius: 1 }),
			threshold: 0,
		});
		dragTo(props, { x: 1, y: 0 }, { x: -1, y: 0.1 });
		expect(angle.peek()).toBeLessThanOrEqual(Math.PI / 2);
	});
});
