/**
 * `<Each>` and `<Dots>` in a stage: nodes by key, kept while the key stays, following a
 * `Readable` of items, and one batched node for any number of points.
 */

import { render } from "@solidjs/web";
import type { Scene, SceneNode } from "@sophistry/core";
import { track } from "@sophistry/core";
import { createSignal, flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Each } from "./each.js";
import { Circle, Dots } from "./generated/core.gen.js";
import { Stage } from "./stage.js";
import type { DomHarness } from "./test/dom.js";
import { installDom, mountPoint } from "./test/dom.js";

let dom: DomHarness;
beforeEach(() => {
	dom = installDom();
});
afterEach(() => {
	dom.restore();
	vi.restoreAllMocks();
});

function mount(content: () => unknown): Scene {
	let scene: Scene | undefined;
	render(
		() => (
			<Stage
				ref={(created) => {
					scene = created;
				}}
			>
				{content() as never}
			</Stage>
		),
		mountPoint(),
	);
	if (!scene) throw new Error("no scene");
	return scene;
}

interface Item {
	id: number;
}

describe("<Each>", () => {
	it("keeps the nodes of keys that stay and disposes the rest", () => {
		const [items, setItems] = createSignal<Item[]>([
			{ id: 1 },
			{ id: 2 },
			{ id: 3 },
		]);
		const nodes = new Map<number, SceneNode>();
		const scene = mount(() => (
			<Each of={items()} key={(item) => item.id}>
				{(item) => (
					<Circle
						radius={item().id}
						ref={(node) => {
							nodes.set(item().id, node);
						}}
					/>
				)}
			</Each>
		));
		const first = [1, 2, 3].map((id) => nodes.get(id));
		expect(scene.root.children).toEqual(first);

		// New objects for the same keys keep their nodes.
		setItems([{ id: 3 }, { id: 4 }, { id: 1 }]);
		flush();
		const [one, two, three] = first;
		expect(scene.root.children).toEqual([three, nodes.get(4), one]);
		expect(two?.disposed).toBe(true);
		expect(one?.disposed).toBe(false);
	});

	it("follows a Readable of items without a Solid effect per write", () => {
		const items = track<Item[]>([{ id: 1 }]);
		const scene = mount(() => (
			<Each of={items} key={(item) => item.id}>
				{(item) => <Circle radius={1 + item().id} />}
			</Each>
		));
		expect(scene.root.children).toHaveLength(1);
		const [first] = scene.root.children;
		items.set([{ id: 1 }, { id: 2 }, { id: 3 }]);
		flush();
		expect(scene.root.children).toHaveLength(3);
		expect(scene.root.children[0]).toBe(first);
		items.set([{ id: 2 }]);
		flush();
		expect(scene.root.children).toHaveLength(1);
		expect(first?.disposed).toBe(true);
	});

	it("keys by the item itself without a key", () => {
		const a = { id: 1 };
		const b = { id: 2 };
		const [items, setItems] = createSignal<Item[]>([a]);
		const scene = mount(() => (
			<Each of={items()}>{(item) => <Circle radius={item().id} />}</Each>
		));
		const [first] = scene.root.children;
		setItems([a, b]);
		flush();
		expect(scene.root.children[0]).toBe(first);
		expect(scene.root.children).toHaveLength(2);
	});
});

describe("<Dots>", () => {
	it("draws a growing track of points as one node", () => {
		const points = track([{ x: 0, y: 0 }]);
		const scene = mount(() => (
			<Dots points={points} radius={(_point, index) => 0.1 + index / 100} />
		));
		points.set(Array.from({ length: 500 }, (_, i) => ({ x: i, y: i })));
		flush();
		scene.commit();
		const marks = scene.snapshot().filter((spec) => spec.kind === "marks");
		expect(marks).toHaveLength(1);
		expect((marks[0] as { count: number }).count).toBe(500);
	});
});
