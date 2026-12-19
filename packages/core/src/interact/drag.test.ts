import { describe, expect, it } from "vitest";
import { track } from "../reactive/index.js";
import { lensTarget } from "../tween/target.js";
import { onCircle, snapToGrid } from "./constrain.js";
import type { DragParam } from "./drag.js";
import { draggable } from "./drag.js";
import { angleParam, scalarParam } from "./param.js";
import { DEFAULT_SLOP } from "./slop.js";
import type { ScenePointerEvent } from "./types.js";

function ev(x: number, y: number, id = 1): ScenePointerEvent {
	return {
		native: { clientX: x, clientY: y, target: null },
		pointerId: id,
		canonical: { x, y },
		scene: { x, y },
		local: { x: x / 10, y: y / 10 },
		camera: 0,
		id: 1,
		pick: () => null,
		stopPropagation: () => {},
	} as unknown as ScenePointerEvent;
}

function cell(initial = { x: 0, y: 0 }) {
	let value = initial;
	return {
		peek: () => value,
		set: (v: { x: number; y: number }) => {
			value = v;
		},
	};
}

describe("draggable threshold", () => {
	it("defaults to the driver slop", () => {
		expect(DEFAULT_SLOP).toBe(8);
	});

	it("a press without movement is not a drag and reports so", () => {
		const log: string[] = [];
		const c = cell();
		const { drag } = draggable(c, {
			onDragStart: () => log.push("start"),
			onDragEnd: () => log.push("end"),
		});
		expect(drag.start(ev(100, 100))).toBe(true);
		drag.move(ev(103, 100));
		expect(drag.end(ev(103, 100), false)).toBe(false);
		expect(log).toEqual([]);
		expect(c.peek()).toEqual({ x: 0, y: 0 });
	});

	it("crossing the threshold starts the drag, keeps the grab offset and applies constraints", () => {
		const log: string[] = [];
		const c = cell({ x: 5, y: 5 });
		const { drag } = draggable(c, {
			constrain: "axisX",
			onDragStart: () => log.push("start"),
			onDragEnd: () => log.push("end"),
		});
		drag.start(ev(100, 100));
		drag.move(ev(120, 130));
		expect(log).toEqual(["start"]);
		// origin + (pointer - start), y locked by the constraint
		expect(c.peek()).toEqual({ x: 7, y: 5 });
		expect(drag.end(ev(120, 130), false)).toBe(true);
		expect(log).toEqual(["start", "end"]);
	});

	it("threshold 0 restores press-time start", () => {
		const log: string[] = [];
		const { drag } = draggable(cell(), {
			threshold: 0,
			onDragStart: () => log.push("start"),
			onDragEnd: () => log.push("end"),
		});
		drag.start(ev(0, 0));
		expect(drag.end(ev(0, 0), false)).toBe(true);
		expect(log).toEqual(["start", "end"]);
	});
});

describe("draggable keyboard, cancel and cursor", () => {
	it("a nudge is a whole gesture through the constraint", () => {
		const log: string[] = [];
		const c = cell({ x: 1, y: 1 });
		const { keyboard } = draggable(c, {
			constrain: "axisX",
			step: 0.5,
			onDragStart: () => log.push("start"),
			onDrag: () => log.push("drag"),
			onDragEnd: () => log.push("end"),
		});
		keyboard.nudge({ x: 1, y: 1 }, false);
		expect(c.peek()).toEqual({ x: 1.5, y: 1 });
		keyboard.nudge({ x: -1, y: 0 }, true);
		expect(c.peek().x).toBeCloseTo(1.4, 9);
		expect(log).toEqual(["start", "drag", "end", "start", "drag", "end"]);
	});

	it("a cancelled drag restores the origin exactly and reports it", () => {
		const ended: unknown[] = [];
		const c = cell({ x: 2, y: 3 });
		const { drag } = draggable(c, { onDragEnd: (value) => ended.push(value) });
		drag.start(ev(0, 0));
		drag.move(ev(50, 70));
		expect(c.peek()).toEqual({ x: 7, y: 10 });
		expect(drag.end(ev(50, 70), true)).toBe(true);
		expect(c.peek()).toEqual({ x: 2, y: 3 });
		expect(ended).toEqual([{ x: 2, y: 3 }]);
	});

	it("disabled declines the gesture and the nudge, and its cursor follows the flag", () => {
		const disabled = track(true);
		const c = cell();
		const bag = draggable(c, { disabled });
		expect(bag.drag.start(ev(0, 0))).toBe(false);
		bag.keyboard.nudge({ x: 1, y: 0 }, false);
		expect(c.peek()).toEqual({ x: 0, y: 0 });
		expect(bag.cursor.peek()).toBeUndefined();
		let stale = 0;
		bag.cursor.subscribe(() => stale++);
		disabled.set(false);
		expect(stale).toBe(1);
		expect(bag.cursor.peek()).toBe("grab");
		expect(bag.drag.start(ev(0, 0))).toBe(true);
	});

	it("a second pointer on a handle in hand is declined", () => {
		const { drag } = draggable(cell());
		expect(drag.start(ev(0, 0, 1))).toBe(true);
		expect(drag.start(ev(0, 0, 2))).toBe(false);
	});
});

const RIGHT = { x: 1, y: 0 };
const LEFT = { x: -1, y: 0 };
const UP = { x: 0, y: 1 };
const deg = (d: number) => (d * Math.PI) / 180;

function numberCell(initial: number) {
	let value = initial;
	return {
		peek: () => value,
		set: (v: number) => {
			value = v;
		},
	};
}

describe("keyboard steps are in value units", () => {
	// 40 scene units per value unit would make a scene-unit step uneven.
	const slider = () =>
		scalarParam(
			{ x: 0, y: 0 },
			{ x: 400, y: 0 },
			{ range: [-4, 6], step: 0.1 },
		);

	it("a scalarParam steps by its own step, 60 presses from -4 reach exactly 2", () => {
		const c = numberCell(-4);
		const { keyboard } = draggable(c, { param: slider() });
		for (let i = 0; i < 60; i++) keyboard.nudge(RIGHT, false);
		expect(c.peek()).toBe(2);
		keyboard.nudge(LEFT, false);
		expect(c.peek()).toBe(1.9);
	});

	it("a scalarParam given only a range moves a twentieth of it", () => {
		const c = numberCell(0);
		const { keyboard } = draggable(c, {
			param: scalarParam({ x: 0, y: 0 }, { x: 400, y: 0 }, { range: [0, 10] }),
		});
		keyboard.nudge(RIGHT, false);
		expect(c.peek()).toBe(0.5);
	});

	it("a step on the draggable overrides the param's, in whole snaps", () => {
		const c = numberCell(0);
		const { keyboard } = draggable(c, { param: slider(), step: 0.3 });
		keyboard.nudge(RIGHT, false);
		expect(c.peek()).toBe(0.3);
	});

	it("Shift keeps the param's step when it was inherited, and divides an explicit one", () => {
		const inherited = numberCell(0);
		draggable(inherited, { param: slider() }).keyboard.nudge(RIGHT, true);
		expect(inherited.peek()).toBe(0.1);
		const custom: DragParam<number> = {
			toValue: (at) => at.x / 40,
			toPoint: (value) => ({ x: value * 40, y: 0 }),
		};
		const explicit = numberCell(0);
		draggable(explicit, { param: custom, step: 1 }).keyboard.nudge(RIGHT, true);
		expect(explicit.peek()).toBe(0.2);
	});

	it("an angleParam turns one snap per key and never stalls", () => {
		const c = numberCell(deg(100));
		const { keyboard } = draggable(c, {
			param: angleParam({ x: 0, y: 0 }, { step: deg(1), radius: 3 }),
		});
		for (let i = 0; i < 58; i++) keyboard.nudge(LEFT, false);
		expect(c.peek()).toBeCloseTo(deg(158), 10);
		keyboard.nudge(LEFT, false);
		expect(c.peek()).toBeCloseTo(deg(159), 10);
		keyboard.nudge(UP, false);
		expect(c.peek()).toBeCloseTo(deg(160), 10);
		keyboard.nudge(RIGHT, false);
		expect(c.peek()).toBeCloseTo(deg(159), 10);
	});

	it("an angleParam with snapTo walks the listed angles across the wrap", () => {
		const c = numberCell(deg(170));
		const { keyboard } = draggable(c, {
			param: angleParam(
				{ x: 0, y: 0 },
				{ snapTo: [deg(0), deg(90), deg(180), deg(270)], radius: 1 },
			),
		});
		keyboard.nudge(LEFT, false);
		expect(c.peek()).toBeCloseTo(deg(180), 10);
		keyboard.nudge(LEFT, false);
		expect(c.peek()).toBeCloseTo(deg(270), 10);
		keyboard.nudge(LEFT, false);
		keyboard.nudge(LEFT, false);
		expect(c.peek()).toBeCloseTo(deg(450), 10);
	});

	it("a custom param is stepped in value units whatever the scene scale", () => {
		const custom: DragParam<number> = {
			toValue: (at) => at.x / 40,
			toPoint: (value) => ({ x: value * 40, y: 0 }),
		};
		const c = numberCell(2);
		const { keyboard } = draggable(c, { param: custom, step: 0.5 });
		keyboard.nudge(RIGHT, false);
		expect(c.peek()).toBe(2.5);
		keyboard.nudge(LEFT, false);
		keyboard.nudge(LEFT, false);
		expect(c.peek()).toBe(1.5);
		// Across the axis the value does not change.
		keyboard.nudge(UP, false);
		expect(c.peek()).toBe(1.5);
	});

	it("a custom point-valued param steps in value units", () => {
		let value = { x: 1, y: 1 };
		const custom: DragParam<{ x: number; y: number }> = {
			toValue: (at) => ({ x: at.x / 40, y: at.y / 40 }),
			toPoint: (v) => ({ x: v.x * 40, y: v.y * 40 }),
		};
		const c = {
			peek: () => value,
			set: (v: { x: number; y: number }) => {
				value = v;
			},
		};
		draggable(c, { param: custom, step: 0.5 }).keyboard.nudge(UP, false);
		expect(value).toEqual({ x: 1, y: 1.5 });
	});

	it("a 2-D handle takes a step per axis", () => {
		const c = cell({ x: 0, y: 0 });
		const { keyboard } = draggable(c, { step: { x: 1, y: 0.1 } });
		keyboard.nudge(RIGHT, false);
		keyboard.nudge(UP, false);
		expect(c.peek()).toEqual({ x: 1, y: 0.1 });
		keyboard.nudge(UP, true);
		expect(c.peek().y).toBeCloseTo(0.12, 12);
	});

	it("a step given as a Readable or getter is read on every press", () => {
		const step = track(1);
		const c = numberCell(0);
		const { keyboard } = draggable(c, { param: slider(), step });
		keyboard.nudge(RIGHT, false);
		expect(c.peek()).toBe(1);
		step.set(0.5);
		keyboard.nudge(RIGHT, false);
		expect(c.peek()).toBe(1.5);
		let size = 2;
		const getter = numberCell(0);
		const bag = draggable(getter, { param: slider(), step: () => size });
		bag.keyboard.nudge(RIGHT, false);
		size = 1;
		bag.keyboard.nudge(RIGHT, false);
		expect(getter.peek()).toBe(3);
	});

	it("a lensTarget carries its own step", () => {
		let volume = 0.5;
		const lens = lensTarget(
			() => volume,
			(v) => {
				volume = v;
			},
			{ step: 0.05 },
		);
		const param: DragParam<number> = {
			toValue: (at) => at.x,
			toPoint: (v) => ({ x: v, y: 0 }),
		};
		const { keyboard } = draggable(lens, { param });
		keyboard.nudge(RIGHT, false);
		expect(volume).toBe(0.55);
		keyboard.nudge(LEFT, false);
		keyboard.nudge(LEFT, false);
		expect(volume).toBe(0.45);
	});

	it("a point handle without a step still moves 0.25 scene units", () => {
		const c = cell({ x: 0, y: 0 });
		draggable(c).keyboard.nudge(RIGHT, false);
		expect(c.peek()).toEqual({ x: 0.25, y: 0 });
	});
});

describe("param with constrain and step", () => {
	it("types and runs together", () => {
		const angle = numberCell(0);
		const bag = draggable(angle, {
			param: angleParam({ x: 0, y: 0 }, { step: deg(15), radius: 2 }),
			constrain: onCircle({ x: 0, y: 0 }, 2),
			threshold: 0,
		});
		bag.keyboard.nudge(LEFT, false);
		expect(angle.peek()).toBeCloseTo(deg(15), 10);

		const value = numberCell(0);
		const grid = draggable(value, {
			param: scalarParam(
				{ x: 0, y: 0 },
				{ x: 10, y: 0 },
				{ step: 0.5, range: [0, 10] },
			),
			constrain: ["axisX", snapToGrid(0.5)],
		});
		grid.keyboard.nudge(RIGHT, false);
		expect(value.peek()).toBe(0.5);
	});
});

describe("drag callbacks say what drove them", () => {
	it("a pointer gesture reports source pointer on start, drag and end", () => {
		const sources: string[] = [];
		const { drag } = draggable(cell(), {
			threshold: 0,
			onDragStart: (_v, _e, context) => sources.push(`start:${context.source}`),
			onDrag: (_v, _e, context) => sources.push(`drag:${context.source}`),
			onDragEnd: (_v, _e, context) => sources.push(`end:${context.source}`),
		});
		drag.start(ev(0, 0));
		drag.move(ev(10, 0));
		drag.end(ev(10, 0), false);
		expect(sources).toEqual(["start:pointer", "drag:pointer", "end:pointer"]);
	});

	it("a cancelled pointer gesture still reports pointer", () => {
		const sources: string[] = [];
		const { drag } = draggable(cell(), {
			threshold: 0,
			onDragEnd: (_v, _e, context) => sources.push(context.source),
		});
		drag.start(ev(0, 0));
		drag.end(ev(0, 0), true);
		expect(sources).toEqual(["pointer"]);
	});

	it("an arrow key reports source keyboard on start, drag and end", () => {
		const sources: string[] = [];
		const { keyboard } = draggable(cell(), {
			onDragStart: (_v, _e, context) => sources.push(`start:${context.source}`),
			onDrag: (_v, _e, context) => sources.push(`drag:${context.source}`),
			onDragEnd: (_v, _e, context) => sources.push(`end:${context.source}`),
		});
		keyboard.nudge({ x: 1, y: 0 }, false);
		expect(sources).toEqual([
			"start:keyboard",
			"drag:keyboard",
			"end:keyboard",
		]);
	});
});

describe("a nudge is not rounded through the param", () => {
	it("writes the value the param's nudge names, without a toPoint/toValue round trip", () => {
		const writes: number[] = [];
		const c = {
			peek: () => 0.1,
			set: (v: number) => writes.push(v),
		};
		const lossy: DragParam<number> = {
			toPoint: (v) => ({ x: Math.round(v * 10), y: 0 }),
			toValue: (p) => p.x / 10 + 1e-9,
			nudge: (v) => v + 0.2,
			step: 0.2,
		};
		draggable(c, { param: lossy }).keyboard.nudge(RIGHT, false);
		expect(writes).toEqual([0.1 + 0.2]);
	});

	it("still runs a constrain on the proposed point", () => {
		const c = numberCell(0);
		const slider = scalarParam(
			{ x: 0, y: 0 },
			{ x: 10, y: 0 },
			{ range: [0, 1] },
		);
		draggable(c, {
			param: slider,
			constrain: () => ({ x: 5, y: 0 }),
			step: 0.1,
		}).keyboard.nudge(RIGHT, false);
		expect(c.peek()).toBe(0.5);
	});

	it("0.1 steps count 0.1, 0.2, 0.3 on the key path and the pointer path", () => {
		const c = numberCell(0);
		const slider = scalarParam(
			{ x: 0, y: 0 },
			{ x: 10, y: 0 },
			{ range: [0, 1], step: 0.1 },
		);
		const { keyboard, drag } = draggable(c, { param: slider, threshold: 0 });
		const seen: number[] = [];
		for (let i = 0; i < 3; i++) {
			keyboard.nudge(RIGHT, false);
			seen.push(c.peek());
		}
		expect(seen).toEqual([0.1, 0.2, 0.3]);
		// local = x / 10 in `ev`: 3 scene units on a 10-unit segment add 0.3 to 0.3.
		drag.start(ev(0, 0));
		drag.move(ev(30, 0));
		drag.end(ev(30, 0), false);
		expect(c.peek()).toBe(0.6);
	});
});
