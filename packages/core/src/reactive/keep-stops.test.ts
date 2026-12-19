import { describe, expect, expectTypeOf, it } from "vitest";
import { draggable } from "../interact/drag.js";
import { scalarParam } from "../interact/param.js";
import type { ScenePointerEvent } from "../interact/types.js";
import { derive, track } from "./track.js";

function ev(x: number): ScenePointerEvent {
	return {
		native: { clientX: x, clientY: 0, target: null },
		pointerId: 1,
		canonical: { x, y: 0 },
		scene: { x, y: 0 },
		local: { x, y: 0 },
		camera: 0,
		id: 1,
		pick: () => null,
		stopPropagation: () => {},
	} as unknown as ScenePointerEvent;
}

const RIGHT = { x: 1, y: 0 };
const LEFT = { x: -1, y: 0 };

/** A drag along a 0..100 segment from `startAt` to `endAt`. */
function dragTo(
	target: ReturnType<typeof track<number>> & { peek(): number },
	param: ReturnType<typeof scalarParam>,
	startAt: number,
	endAt: number,
) {
	const { drag } = draggable(target as never, { param, threshold: 0 });
	drag.start(ev(startAt));
	drag.move(ev(endAt));
	drag.end(ev(endAt), false);
}

describe("keep", () => {
	it("runs after the range and the step, on set", () => {
		const seen: [number, number][] = [];
		const t = track(2, {
			range: [0, 10],
			step: 1,
			keep: (next, previous) => {
				seen.push([next, previous]);
				return next;
			},
		});
		seen.length = 0;
		t.set(99);
		t.set(4.4);
		expect(seen).toEqual([
			[10, 2],
			[4, 10],
		]);
	});

	it("has the last word, even over the step", () => {
		const t = track(0, { range: [0, 100], step: 5, keep: (n) => n + 1 });
		t.set(52);
		expect(t.peek()).toBe(51);
	});

	it("sees the previous value, so a rule can depend on direction", () => {
		// At least one step in the direction of travel at the low end.
		const minimum = (next: number, previous: number) =>
			next < 2 && next !== previous ? (next > previous ? 2 : 0) : next;
		const t = track(0, { range: [0, 10], step: 1, keep: minimum });
		t.set(1);
		expect(t.peek()).toBe(2);
		t.set(5);
		t.set(1);
		expect(t.peek()).toBe(0);
	});

	it("holds on a drag", () => {
		const t = track(0, {
			range: [0, 100],
			keep: (next) => Math.round(next / 10) * 10,
		});
		dragTo(t, scalarParam({ x: 0, y: 0 }, { x: 100, y: 0 }), 0, 37);
		expect(t.peek()).toBe(40);
	});

	it("holds on a keyboard nudge and sees the previous value", () => {
		const previous: number[] = [];
		const t = track(50, {
			range: [0, 100],
			step: 1,
			keep: (next, was) => {
				previous.push(was);
				return next;
			},
		});
		const { keyboard } = draggable(t, {
			param: scalarParam({ x: 0, y: 0 }, { x: 100, y: 0 }),
		});
		previous.length = 0;
		keyboard.nudge(RIGHT, false);
		expect(t.peek()).toBe(51);
		expect(previous).toEqual([50]);
		const evens = track(4, {
			range: [0, 10],
			step: 1,
			keep: (next) => next - (next % 2),
		});
		const evenKeys = draggable(evens, {
			param: scalarParam({ x: 0, y: 0 }, { x: 100, y: 0 }),
		});
		evenKeys.keyboard.nudge(RIGHT, false);
		expect(evens.peek()).toBe(4);
	});

	it("is not applied to an animation's in-between samples", () => {
		const t = track(0, { range: [0, 10], keep: Math.round });
		t.setFrame(2.5);
		expect(t.peek()).toBe(2.5);
		t.set(2.5);
		expect(t.peek()).toBe(3);
	});

	it("applies to a point track", () => {
		const t = track(
			{ x: 0, y: 0 },
			{
				range: { x: [0, 10] },
				keep: (next, previous) => (next.y > previous.y + 1 ? previous : next),
			},
		);
		t.set({ x: 20, y: 0.5 });
		expect(t.peek()).toEqual({ x: 10, y: 0.5 });
		t.set({ x: 3, y: 9 });
		expect(t.peek()).toEqual({ x: 10, y: 0.5 });
	});

	it("is a constraint on its own", () => {
		const t = track(1, { keep: Math.round });
		t.set(2.6);
		expect(t.peek()).toBe(3);
		expect(t.constraint.range.peek()).toBeUndefined();
	});
});

describe("log scale with whole numbers", () => {
	const n = () =>
		track(500, { range: [50, 5000], scale: "log", keep: Math.round });

	it("settles on whole numbers through setPosition", () => {
		const t = n();
		for (const at of [0, 0.123, 0.5, 0.777, 1]) {
			t.set(t.constraint.valueAt(at));
			expect(Number.isInteger(t.peek())).toBe(true);
		}
		t.set(t.constraint.valueAt(0.5));
		expect(t.peek()).toBe(500);
		t.set(t.constraint.valueAt(0.123));
		expect(t.peek()).toBe(Math.round(50 * 100 ** 0.123));
	});

	it("stays whole on a drag and a key", () => {
		const t = n();
		const param = scalarParam({ x: 0, y: 0 }, { x: 100, y: 0 });
		dragTo(t, param, 50, 63);
		expect(Number.isInteger(t.peek())).toBe(true);
		const { keyboard } = draggable(t, { param });
		const before = t.peek();
		keyboard.nudge(RIGHT, false);
		expect(Number.isInteger(t.peek())).toBe(true);
		expect(t.peek()).toBeGreaterThan(before);
	});
});

describe("stops", () => {
	const powers = Array.from({ length: 9 }, (_, j) => 2 ** (j / 4));

	it("snaps writes to the nearest stop", () => {
		const t = track(1, { stops: [0, 1, 5, 10] });
		t.set(3.1);
		expect(t.peek()).toBe(5);
		t.set(2.9);
		expect(t.peek()).toBe(1);
		t.set(-4);
		expect(t.peek()).toBe(0);
		t.set(99);
		expect(t.peek()).toBe(10);
		expect(track(4, { stops: [0, 1, 5] }).peek()).toBe(5);
	});

	it("reads the stops in ascending order and states them as the range", () => {
		const t = track(0, { stops: [10, 0, 5] });
		expect(t.constraint.stops.peek()).toEqual([0, 5, 10]);
		expect(t.constraint.range.peek()).toEqual([0, 10]);
		expect(t.constraint.step.peek()).toBeUndefined();
	});

	it("spreads stops evenly along position and valueAt", () => {
		const t = track(1, { stops: powers });
		const { position, valueAt } = t.constraint;
		powers.forEach((stop, i) => {
			expect(position(stop)).toBeCloseTo(i / 8, 12);
			expect(valueAt(i / 8)).toBe(stop);
		});
		expect(valueAt(0.07)).toBe(powers[1]);
		expect(valueAt(-1)).toBe(powers[0]);
		expect(valueAt(7)).toBe(powers[8]);
		expect(t.constraint.stopIndex(2 ** 0.5)).toBe(2);
	});

	it("moves one stop per arrow key and stops at the ends", () => {
		const t = track(1, { stops: [0, 1, 5, 10] });
		const { keyboard } = draggable(t, {
			param: scalarParam({ x: 0, y: 0 }, { x: 100, y: 0 }),
		});
		keyboard.nudge(RIGHT, false);
		expect(t.peek()).toBe(5);
		keyboard.nudge(RIGHT, false);
		keyboard.nudge(RIGHT, false);
		expect(t.peek()).toBe(10);
		keyboard.nudge(LEFT, false);
		expect(t.peek()).toBe(5);
		keyboard.nudge(LEFT, true);
		keyboard.nudge(LEFT, false);
		keyboard.nudge(LEFT, false);
		expect(t.peek()).toBe(0);
	});

	it("places stops evenly along a dragged segment", () => {
		const t = track(0, { stops: [0, 1, 5, 10] });
		const param = scalarParam({ x: 0, y: 0 }, { x: 90, y: 0 });
		draggable(t, { param });
		expect(param.toPoint(5).x).toBeCloseTo(60, 9);
		dragTo(t, param, 0, 35);
		expect(t.peek()).toBe(1);
		dragTo(t, param, 30, 62);
		expect(t.peek()).toBe(5);
	});

	it("follows a Readable list and snaps on the next write", () => {
		const list = track<readonly number[]>([0, 10]);
		const t = track(0, { stops: list });
		list.set([0, 4, 8]);
		t.set(5);
		expect(t.peek()).toBe(4);
		expect(t.constraint.range.peek()).toEqual([0, 8]);
		const range = derive(list, (values) => values.length);
		expect(range.peek()).toBe(3);
	});

	it("applies keep after snapping to a stop", () => {
		const t = track(0, {
			stops: [0, 1, 2],
			keep: (next, previous) => (next === previous ? next : Math.max(next, 1)),
		});
		t.set(1.8);
		expect(t.peek()).toBe(2);
		t.set(0);
		expect(t.peek()).toBe(1);
	});

	it("is exclusive with range, step, exclude and scale in the types", () => {
		// @ts-expect-error stops replace the range
		track(0, { stops: [0, 1], range: [0, 1] });
		// @ts-expect-error stops replace the step
		track(0, { stops: [0, 1], step: 1 });
		expectTypeOf(track(0, { stops: [0, 1] }).peek()).toBeNumber();
	});
});
