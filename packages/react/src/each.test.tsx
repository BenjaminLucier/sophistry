/**
 * `<Each>` and `<Dots>` in a stage: nodes by key, kept while the key stays, following a
 * `Readable` of items, and one batched node for any number of points.
 */

import type { Scene, SceneNode } from "@sophistry/core";
import { track } from "@sophistry/core";
import { act, cleanup, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Each } from "./each.js";
import { Circle, Dots } from "./generated/core.gen.js";
import { Stage } from "./stage.js";
import { type DomHarness, installDom } from "./test-dom.js";

let dom: DomHarness;
beforeEach(() => {
	dom = installDom();
});
afterEach(() => {
	cleanup();
	dom.restore();
	vi.restoreAllMocks();
});

interface Item {
	id: number;
}

describe("<Each>", () => {
	it("keeps the nodes of keys that stay and disposes the rest", () => {
		const ref = createRef<Scene>();
		const nodes = new Map<number, SceneNode>();
		const view = (ids: number[]) => (
			<Stage ref={ref}>
				<Each of={ids.map((id) => ({ id }))} itemKey={(item) => item.id}>
					{(item) => (
						<Circle
							radius={item.id}
							ref={(node) => {
								if (node) nodes.set(item.id, node);
							}}
						/>
					)}
				</Each>
			</Stage>
		);
		const { rerender } = render(view([1, 2, 3]));
		const scene = ref.current as Scene;
		const first = [1, 2, 3].map((id) => nodes.get(id));
		expect(scene.root.children).toEqual(first);

		rerender(view([3, 4, 1]));
		const [one, two, three] = first;
		expect(scene.root.children).toEqual([three, nodes.get(4), one]);
		expect(two?.disposed).toBe(true);
		expect(one?.disposed).toBe(false);
	});

	it("keys by the item itself without an itemKey", () => {
		const ref = createRef<Scene>();
		const view = (items: readonly (Item | number)[]) => (
			<Stage ref={ref}>
				<Each of={items}>
					{(item) => (
						<Circle radius={typeof item === "number" ? item : item.id} />
					)}
				</Each>
			</Stage>
		);
		const [a, b] = [{ id: 1 }, { id: 2 }];
		const { rerender } = render(view([a, b, 7]));
		const scene = ref.current as Scene;
		const [first, second, seven] = scene.root.children;

		rerender(view([7, b, a]));
		expect(scene.root.children).toEqual([seven, second, first]);
		rerender(view([b, a]));
		expect(scene.root.children).toEqual([second, first]);
		expect(seven?.disposed).toBe(true);
	});

	it("draws an item that appears twice, twice", () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		const ref = createRef<Scene>();
		render(
			<Stage ref={ref}>
				<Each of={[1, 1, 2]}>{(item) => <Circle radius={item} />}</Each>
			</Stage>,
		);
		expect(ref.current?.root.children).toHaveLength(3);
		expect(error).not.toHaveBeenCalled();
	});

	it("follows a Readable of items", () => {
		const ref = createRef<Scene>();
		const items = track<Item[]>([{ id: 1 }]);
		render(
			<Stage ref={ref}>
				<Each of={items} itemKey={(item) => item.id}>
					{(item) => <Circle radius={1 + item.id} />}
				</Each>
			</Stage>,
		);
		const scene = ref.current as Scene;
		expect(scene.root.children).toHaveLength(1);
		const [first] = scene.root.children;
		act(() => items.set([{ id: 1 }, { id: 2 }, { id: 3 }]));
		expect(scene.root.children).toHaveLength(3);
		expect(scene.root.children[0]).toBe(first);
	});
});

describe("<Dots>", () => {
	it("draws a growing track of points as one node", () => {
		const ref = createRef<Scene>();
		const points = track([{ x: 0, y: 0 }]);
		render(
			<Stage ref={ref}>
				<Dots points={points} radius={(_point, index) => 0.1 + index / 100} />
			</Stage>,
		);
		const scene = ref.current as Scene;
		expect(scene.root.children).toHaveLength(1);
		act(() =>
			points.set(Array.from({ length: 500 }, (_, i) => ({ x: i, y: i }))),
		);
		scene.commit();
		const marks = scene.snapshot().filter((spec) => spec.kind === "marks");
		expect(marks).toHaveLength(1);
		expect((marks[0] as { count: number }).count).toBe(500);
	});
});
