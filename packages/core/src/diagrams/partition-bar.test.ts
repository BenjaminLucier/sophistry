import { describe, expect, it } from "vitest";
import { mount } from "../coords/test-scene.js";
import type { ScenePointerEvent } from "../interact/types.js";
import { track } from "../reactive/index.js";
import { group } from "../scene/group.js";
import type { SceneNode } from "../scene/types.js";
import { roles } from "../themes/roles.js";
import { partitionBar } from "./partition-bar.js";

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

function pointer(x: number, y = 0): ScenePointerEvent {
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

/** The bar's children by what they are: segments are unlabelled rects, dividers carry a drag. */
function parts(bar: SceneNode) {
	const children = (bar as unknown as { children: SceneNode[] }).children;
	const get = (node: SceneNode, key: string) =>
		(node as unknown as { get(key: string): unknown }).get(key);
	return {
		segments: children.filter((c) => c.type === "Rect" && !get(c, "drag")),
		dividers: children.filter((c) => c.type === "Rect" && get(c, "drag")),
		labels: children.filter((c) => c.type !== "Rect"),
		get,
	};
}

type Draggable = {
	drag: {
		start(e: ScenePointerEvent): boolean;
		move(e: ScenePointerEvent): void;
		end(e: ScenePointerEvent, c: boolean): void;
	};
	keyboard: {
		nudge(direction: { x: number; y: number }, fine: boolean): void;
		value?(): {
			role?: string;
			now?: number;
			min?: number;
			max?: number;
			text?: string;
			orientation?: string;
		} | null;
	};
};

describe("partitionBar", () => {
	it("draws one segment per share, tiling the bar in proportion to the shares", () => {
		const shares = track([0.5, 0.3, 0.2]);
		const bar = partitionBar.create({
			values: shares,
			length: 10,
			center: { x: 1, y: 2 },
		});
		const { shapes } = mount(bar);
		const { segments } = parts(bar);
		expect(segments).toHaveLength(3);
		const boxes = shapes()
			.filter((s) => s.polylines.length === 1)
			.slice(0, 3)
			.map((s) => {
				const xs = (s.polylines[0] ?? []).map((p) => p.x);
				return [Math.min(...xs), Math.max(...xs)];
			});
		expect(boxes[0]?.[0]).toBeCloseTo(-4, 9);
		expect(boxes[0]?.[1]).toBeCloseTo(1, 9);
		expect(boxes[1]?.[1]).toBeCloseTo(4, 9);
		expect(boxes[2]?.[1]).toBeCloseTo(6, 9);
	});

	it("colours segments by series role and takes overrides", () => {
		const bar = partitionBar.create({
			values: track([0.5, 0.5]),
			colors: ["red"],
		});
		mount(bar);
		const { segments, get } = parts(bar);
		expect(get(segments[0] as SceneNode, "fill")).toBe("red");
		expect(get(segments[1] as SceneNode, "fill")).toBe(roles.series(1));
	});

	it("has one divider fewer than shares, each a focusable slider named for its neighbours", () => {
		const bar = partitionBar.create({
			values: track([0.5, 0.3, 0.2]),
			labels: ["A", "B", "C"],
		});
		mount(bar);
		const { dividers, get } = parts(bar);
		expect(dividers).toHaveLength(2);
		expect(get(dividers[0] as SceneNode, "label")).toBe(
			"Divider between A and B",
		);
		const keyboard = get(
			dividers[1] as SceneNode,
			"keyboard",
		) as Draggable["keyboard"];
		expect(keyboard.value?.()).toMatchObject({
			role: "slider",
			now: 0.8,
			min: 0,
			max: 1,
			orientation: "horizontal",
			text: "B 0.3, C 0.2",
		});
	});

	it("falls back to numbered names and honours names and format", () => {
		const bar = partitionBar.create({
			values: track([0.25, 0.75]),
			labels: (value) => `${value}`,
			format: (value) => `${Math.round(value * 100)} percent`,
		});
		mount(bar);
		const { dividers, get } = parts(bar);
		const keyboard = get(
			dividers[0] as SceneNode,
			"keyboard",
		) as Draggable["keyboard"];
		expect(keyboard.value?.()?.text).toBe(
			"share 1 25 percent, share 2 75 percent",
		);
		const named = partitionBar.create({
			values: track([0.25, 0.75]),
			names: ["rain", "sun"],
		});
		mount(named);
		const again = parts(named);
		const read = again.get(
			again.dividers[0] as SceneNode,
			"keyboard",
		) as Draggable["keyboard"];
		expect(read.value?.()?.text).toBe("rain 0.25, sun 0.75");
	});

	it("moves a divider with the pointer, writing only its two shares", () => {
		const shares = track([0.5, 0.3, 0.2]);
		const bar = partitionBar.create({
			values: shares,
			length: 10,
			step: 0.05,
			min: 0.05,
		});
		mount(bar);
		const { dividers, get } = parts(bar);
		const drag = get(dividers[0] as SceneNode, "drag") as Draggable["drag"];
		// Divider 0 sits at x = 0 on a ten-unit bar centred on the origin.
		expect(drag.start(pointer(0))).toBe(true);
		drag.move(pointer(2.1));
		expect(shares.peek()).toEqual([0.7, 0.1, 0.2]);
		drag.move(pointer(50));
		expect(shares.peek()).toEqual([0.75, 0.05, 0.2]);
		drag.end(pointer(50), false);
		expect(sum(shares.peek())).toBeCloseTo(1, 12);
	});

	it("moves with the arrow keys, one step each, and stops at the minimum", () => {
		const shares = track([0.5, 0.3, 0.2]);
		const bar = partitionBar.create({ values: shares, step: 0.1 });
		mount(bar);
		const { dividers, get } = parts(bar);
		const { keyboard } = {
			keyboard: get(
				dividers[1] as SceneNode,
				"keyboard",
			) as Draggable["keyboard"],
		};
		keyboard.nudge({ x: 1, y: 0 }, false);
		expect(shares.peek()).toEqual([0.5, 0.4, 0.1]);
		keyboard.nudge({ x: -1, y: 0 }, false);
		keyboard.nudge({ x: -1, y: 0 }, false);
		expect(shares.peek()).toEqual([0.5, 0.2, 0.3]);
		for (let press = 0; press < 10; press++)
			keyboard.nudge({ x: -1, y: 0 }, false);
		expect(shares.peek()).toEqual([0.5, 0, 0.5]);
	});

	it("keeps the segments in step with the track", () => {
		const shares = track([0.5, 0.5]);
		const bar = partitionBar.create({ values: shares, length: 4 });
		const { shapes, commit } = mount(bar);
		shares.set([0.25, 0.75]);
		commit();
		const first = shapes().find((s) => s.polylines.length === 1);
		const xs = (first?.polylines[0] ?? []).map((p) => p.x);
		expect(Math.max(...xs)).toBeCloseTo(-1, 9);
	});

	it("draws a plain array with no dividers to move", () => {
		const bar = partitionBar.create({ values: [0.5, 0.5] });
		mount(bar);
		const { segments, dividers } = parts(bar);
		expect(segments).toHaveLength(2);
		expect(dividers).toHaveLength(0);
	});

	it("runs vertically, top to bottom, and announces a vertical slider", () => {
		const shares = track([0.5, 0.5]);
		const bar = partitionBar.create({
			values: shares,
			orientation: "vertical",
			length: 4,
			step: 0.1,
		});
		const { shapes } = mount(bar);
		const first = shapes().find((s) => s.polylines.length === 1);
		const ys = (first?.polylines[0] ?? []).map((p) => p.y);
		expect(Math.max(...ys)).toBeCloseTo(2, 9);
		expect(Math.min(...ys)).toBeCloseTo(0, 9);
		const { dividers, get } = parts(bar);
		const keyboard = get(
			dividers[0] as SceneNode,
			"keyboard",
		) as Draggable["keyboard"];
		expect(keyboard.value?.()?.orientation).toBe("vertical");
		// Down grows the first share, as the divider moves down the bar.
		keyboard.nudge({ x: 0, y: -1 }, false);
		expect(shares.peek()).toEqual([0.6, 0.4]);
		keyboard.nudge({ x: 0, y: 1 }, false);
		expect(shares.peek()).toEqual([0.5, 0.5]);
	});

	it("labels with text, with a function of the value, and with a node", () => {
		const shares = track([0.25, 0.75]);
		const inner = group.create({});
		const bar = partitionBar.create({ values: shares, labels: ["p_1", inner] });
		const { texts, commit } = mount(bar);
		expect(texts().map((t) => t.text)).toEqual(["p_1"]);
		expect(parts(bar).labels).toHaveLength(2);
		expect((inner as unknown as { parentNode: unknown }).parentNode).toBe(
			parts(bar).labels[1],
		);
		commit();

		const live = partitionBar.create({
			values: shares,
			labels: (value, i) => `p_${i + 1} = ${value.toFixed(2)}`,
		});
		const second = mount(live);
		expect(second.texts().map((t) => t.text)).toEqual([
			"p_1 = 0.25",
			"p_2 = 0.75",
		]);
		shares.set([0.6, 0.4]);
		second.commit();
		expect(second.texts().map((t) => t.text)).toEqual([
			"p_1 = 0.60",
			"p_2 = 0.40",
		]);
	});

	it("rebuilds when the number of shares changes", () => {
		const shares = track([0.5, 0.5]);
		const bar = partitionBar.create({ values: shares });
		const { commit } = mount(bar);
		expect(parts(bar).segments).toHaveLength(2);
		shares.set([0.2, 0.3, 0.5]);
		commit();
		expect(parts(bar).segments).toHaveLength(3);
		expect(parts(bar).dividers).toHaveLength(2);
	});

	it("can be disabled", () => {
		const shares = track([0.5, 0.5]);
		const bar = partitionBar.create({
			values: shares,
			disabled: true,
			step: 0.1,
		});
		mount(bar);
		const { dividers, get } = parts(bar);
		const { drag, keyboard } = {
			drag: get(dividers[0] as SceneNode, "drag") as Draggable["drag"],
			keyboard: get(
				dividers[0] as SceneNode,
				"keyboard",
			) as Draggable["keyboard"],
		};
		expect(drag.start(pointer(0))).toBe(false);
		keyboard.nudge({ x: 1, y: 0 }, false);
		expect(shares.peek()).toEqual([0.5, 0.5]);
	});
});

describe("partitionBar with a share that is not a number", () => {
	it.each([Number.NaN, Number.POSITIVE_INFINITY])(
		"counts %d as 0 and draws the other shares",
		(missing) => {
			const { graph } = mount();
			const bar = partitionBar.create({
				values: [0.5, missing, 0.3],
				length: 10,
				labels: ["a", "b", "c"],
			});
			graph.root.add(bar);
			graph.commit();
			const { segments, labels, get } = parts(bar);
			const spans = segments.map((segment) => [
				(get(segment, "from") as { x: number }).x,
				(get(segment, "to") as { x: number }).x,
			]);
			expect(spans).toEqual([
				[-5, 0],
				[0, 0],
				[0, 3],
			]);
			for (const label of labels) {
				expect(Number.isFinite(label.bounds()?.minX)).toBe(true);
			}
		},
	);
});
