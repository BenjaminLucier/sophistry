import { describe, expect, it } from "vitest";
import { track } from "../reactive/index.js";
import { decimalPlaces, roundTo } from "../reactive/snap.js";
import { draggable } from "./drag.js";
import { scalarParam } from "./param.js";
import { movePartition, partition } from "./partition.js";
import type { ScenePointerEvent } from "./types.js";

/** A small seeded generator, so a failing run can be replayed. */
function seeded(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 2 ** 32;
	};
}

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

function pointer(x: number, id = 1): ScenePointerEvent {
	return {
		native: { clientX: x * 10, clientY: 0, target: null },
		pointerId: id,
		canonical: { x, y: 0 },
		scene: { x, y: 0 },
		local: { x, y: 0 },
		camera: 0,
		id: 1,
		pick: () => null,
		stopPropagation: () => {},
	} as unknown as ScenePointerEvent;
}

describe("movePartition", () => {
	it("moves mass between the two neighbours only", () => {
		const out = movePartition([0.5, 0.3, 0.2], 0, 0.1);
		expect(out[0]).toBeCloseTo(0.6, 12);
		expect(out[1]).toBeCloseTo(0.2, 12);
		expect(out[2]).toBe(0.2);
		expect(sum(out)).toBeCloseTo(1, 12);
	});

	it("does not change its input", () => {
		const values = [0.5, 0.5];
		movePartition(values, 0, 0.2);
		expect(values).toEqual([0.5, 0.5]);
	});

	it("snaps float-exactly to the step", () => {
		expect(movePartition([0.5, 0.3, 0.2], 0, 0.1, { step: 0.05 })).toEqual([
			0.6, 0.2, 0.2,
		]);
		expect(movePartition([0.5, 0.3, 0.2], 1, 0.07, { step: 0.05 })).toEqual([
			0.5, 0.35, 0.15,
		]);
		const out = movePartition([0.1, 0.2, 0.7], 0, 0.2, { step: 0.1 });
		expect(out).toEqual([0.3, 0, 0.7]);
	});

	it("stops at the least share on either side", () => {
		expect(movePartition([0.5, 0.3, 0.2], 1, 5, { step: 0.05 })).toEqual([
			0.5, 0.5, 0,
		]);
		expect(movePartition([0.5, 0.3, 0.2], 1, -5, { step: 0.05 })).toEqual([
			0.5, 0, 0.5,
		]);
		const held = movePartition([0.5, 0.3, 0.2], 1, 5, { step: 0.05, min: 0.1 });
		expect(held).toEqual([0.5, 0.4, 0.1]);
		const free = movePartition([0.5, 0.3, 0.2], 0, -5, { min: 0.1 });
		expect(free[0]).toBeCloseTo(0.1, 12);
		expect(free[1]).toBeCloseTo(0.7, 12);
	});

	it("finds a grid point inside the limits when the minimum is off the grid", () => {
		const out = movePartition([0.5, 0.3, 0.2], 1, 5, { step: 0.1, min: 0.05 });
		expect(out).toEqual([0.5, 0.4, 0.1]);
		expect(out[2]).toBeGreaterThanOrEqual(0.05);
	});

	it("leaves a pair with no room, a bad index and a bad delta alone", () => {
		expect(movePartition([0.8, 0.05, 0.1, 0.05], 1, 0.1, { min: 0.1 })).toEqual(
			[0.8, 0.05, 0.1, 0.05],
		);
		expect(movePartition([0.5, 0.5], 1, 0.1)).toEqual([0.5, 0.5]);
		expect(movePartition([0.5, 0.5], -1, 0.1)).toEqual([0.5, 0.5]);
		expect(movePartition([0.5, 0.5], 0, Number.NaN)).toEqual([0.5, 0.5]);
	});

	it("honours a total other than one", () => {
		const out = movePartition([60, 40], 0, 15, { total: 100, step: 5 });
		expect(out).toEqual([75, 25]);
	});

	it("keeps the sum exact over many random drags on a grid", () => {
		const random = seeded(7);
		const options = { step: 0.05, min: 0.05 };
		let values = [0.25, 0.25, 0.25, 0.25];
		for (let move = 0; move < 5000; move++) {
			const index = Math.floor(random() * 3);
			const before = values;
			values = movePartition(values, index, (random() - 0.5) * 1.5, options);
			expect(roundTo(sum(values), 12)).toBe(1);
			expect(Math.abs(sum(values) - 1)).toBeLessThan(1e-12);
			for (const value of values) {
				expect(value).toBeGreaterThanOrEqual(0.05 - 1e-12);
				// Every share is a decimal with at most the step's places.
				expect(decimalPlaces(value)).toBeLessThanOrEqual(2);
			}
			values.forEach((value, k) => {
				if (k !== index && k !== index + 1) expect(value).toBe(before[k]);
			});
		}
	});

	it("keeps the sum exact over many random drags with no step", () => {
		const random = seeded(11);
		let values = [0.1, 0.2, 0.3, 0.4];
		let worst = 0;
		for (let move = 0; move < 20000; move++) {
			values = movePartition(
				values,
				Math.floor(random() * 3),
				(random() - 0.5) * 0.7,
				{
					min: 0.01,
				},
			);
			worst = Math.max(worst, Math.abs(sum(values) - 1));
			for (const value of values)
				expect(value).toBeGreaterThanOrEqual(0.01 - 1e-12);
		}
		expect(worst).toBeLessThan(1e-14);
	});
});

describe("partition", () => {
	it("scales shares that do not sum to the total", () => {
		const shares = track([2, 1, 1]);
		partition(shares, { total: 1 });
		expect(shares.peek()).toEqual([0.5, 0.25, 0.25]);
		const exact = track([0.5, 0.5]);
		partition(exact);
		expect(exact.peek()).toEqual([0.5, 0.5]);
	});

	it("reads dividers as running totals and writes them as moves", () => {
		const shares = track([0.5, 0.3, 0.2]);
		const parts = partition(shares, { step: 0.05 });
		expect(parts.dividerCount).toBe(2);
		expect(parts.divider(0).peek()).toBe(0.5);
		expect(parts.divider(1).peek()).toBe(0.8);
		parts.divider(1).set(0.9);
		expect(shares.peek()).toEqual([0.5, 0.4, 0.1]);
		parts.divider(0).set(2);
		expect(shares.peek()).toEqual([0.9, 0, 0.1]);
		parts.move(0, -0.05);
		expect(shares.peek()).toEqual([0.85, 0.05, 0.1]);
	});

	it("does not write the track for a move that changes nothing", () => {
		const shares = track([0.5, 0.5]);
		const parts = partition(shares, { step: 0.1 });
		let writes = 0;
		shares.subscribe(() => writes++);
		parts.move(0, 0.01);
		parts.divider(0).set(0.5);
		expect(writes).toBe(0);
	});

	describe("as a draggable", () => {
		function setup() {
			const shares = track([0.5, 0.3, 0.2]);
			const parts = partition(shares, { step: 0.05, min: 0.05 });
			const names = ["a", "b", "c"];
			const text = (index: number) => () =>
				`${names[index]} ${shares.peek()[index]}, ${names[index + 1]} ${shares.peek()[index + 1]}`;
			const handle = (index: number) =>
				draggable(parts.divider(index), {
					param: scalarParam(
						{ x: 0, y: 0 },
						{ x: 10, y: 0 },
						{ range: [0, 1], step: 0.05 },
					),
					valueText: text(index),
					threshold: 0,
				});
			return { shares, parts, handle };
		}

		it("moves a divider with the pointer, between its neighbours only", () => {
			const { shares, handle } = setup();
			const { drag } = handle(0);
			drag.start(pointer(5));
			drag.move(pointer(6.1));
			expect(shares.peek()).toEqual([0.6, 0.2, 0.2]);
			drag.move(pointer(100));
			expect(shares.peek()).toEqual([0.75, 0.05, 0.2]);
			drag.end(pointer(100), false);
		});

		it("restores the starting shares on a cancel", () => {
			const { shares, handle } = setup();
			const { drag } = handle(1);
			drag.start(pointer(8));
			drag.move(pointer(9));
			drag.end(pointer(9), true);
			expect(shares.peek()).toEqual([0.5, 0.3, 0.2]);
		});

		it("moves one step per arrow key and stops at the minimum", () => {
			const { shares, handle } = setup();
			const { keyboard } = handle(0);
			keyboard.nudge({ x: 1, y: 0 }, false);
			expect(shares.peek()).toEqual([0.55, 0.25, 0.2]);
			keyboard.nudge({ x: -1, y: 0 }, false);
			keyboard.nudge({ x: -1, y: 0 }, false);
			expect(shares.peek()).toEqual([0.45, 0.35, 0.2]);
			for (let press = 0; press < 20; press++)
				keyboard.nudge({ x: -1, y: 0 }, false);
			expect(shares.peek()).toEqual([0.05, 0.75, 0.2]);
			expect(sum(shares.peek())).toBeCloseTo(1, 12);
		});

		it("announces the divider as a slider with the two shares as its text", () => {
			const { shares, handle } = setup();
			const { keyboard } = handle(1);
			const announced = keyboard.value?.();
			expect(announced).toMatchObject({
				role: "slider",
				now: 0.8,
				min: 0,
				max: 1,
				orientation: "horizontal",
				text: "b 0.3, c 0.2",
			});
			shares.set([0.5, 0.25, 0.25]);
			expect(keyboard.value?.()?.text).toBe("b 0.25, c 0.25");
		});
	});
});
