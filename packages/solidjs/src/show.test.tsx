/**
 * `<Show>` in a stage: children made and disposed as a `Readable` flips, a
 * plain value or a Solid signal as in Solid's own.
 */

import { render } from "@solidjs/web";
import type { Scene, SceneNode } from "@sophistry/core";
import { constant, derive, track } from "@sophistry/core";
import { createSignal, flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Circle } from "./generated/core.gen.js";
import { useTrackValue } from "./hooks.js";
import { Show } from "./show.js";
import { Stage } from "./stage.js";
import type { DomHarness } from "./test/dom.js";
import { installDom, mountPoint } from "./test/dom.js";

function radiusOf(node: SceneNode | undefined): unknown {
	return (node as unknown as { get(key: string): unknown } | undefined)?.get(
		"radius",
	);
}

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

describe("<Show>", () => {
	it("toggles with a Readable<boolean>, disposing what it hides", () => {
		const visible = track(false);
		const scene = mount(() => (
			<Show when={visible}>
				<Circle radius={1} />
			</Show>
		));
		expect(scene.root.children).toHaveLength(0);
		visible.set(true);
		flush();
		expect(scene.root.children).toHaveLength(1);
		const [shown] = scene.root.children;
		visible.set(false);
		flush();
		expect(scene.root.children).toHaveLength(0);
		expect(shown?.disposed).toBe(true);
	});

	it("renders the fallback while hidden", () => {
		const visible = track(false);
		const scene = mount(() => (
			<Show when={visible} fallback={<Circle radius={2} />}>
				<Circle radius={1} />
			</Show>
		));
		expect(radiusOf(scene.root.children[0])).toBe(2);
		visible.set(true);
		flush();
		expect(scene.root.children).toHaveLength(1);
		expect(radiusOf(scene.root.children[0])).toBe(1);
	});

	it("keeps its children while a derived truthiness stays the same", () => {
		const size = track(3);
		const large = derive(size, (value) => value > 2);
		const scene = mount(() => (
			<Show when={large}>
				<Circle radius={1} />
			</Show>
		));
		const [shown] = scene.root.children;
		size.set(4);
		flush();
		expect(scene.root.children[0]).toBe(shown);
		size.set(1);
		flush();
		expect(scene.root.children).toHaveLength(0);
	});

	it("treats a Readable of any value by truthiness", () => {
		const item = track<{ id: number } | undefined>(undefined);
		const scene = mount(() => (
			<Show when={item}>
				<Circle radius={1} />
			</Show>
		));
		expect(scene.root.children).toHaveLength(0);
		item.set({ id: 1 });
		flush();
		expect(scene.root.children).toHaveLength(1);
	});

	it("takes a constant Readable and a plain value", () => {
		const scene = mount(() => (
			<>
				<Show when={constant(true)}>
					<Circle radius={1} />
				</Show>
				<Show when={false} fallback={<Circle radius={2} />}>
					<Circle radius={3} />
				</Show>
			</>
		));
		expect(scene.root.children.map(radiusOf)).toEqual([1, 2]);
	});

	it("follows a Solid signal", () => {
		const [on, setOn] = createSignal(false);
		const scene = mount(() => (
			<Show when={on()}>
				<Circle radius={1} />
			</Show>
		));
		expect(scene.root.children).toHaveLength(0);
		setOn(true);
		flush();
		expect(scene.root.children).toHaveLength(1);
	});

	it("unsubscribes from the Readable when disposed", () => {
		const visible = track(true);
		const subscribe = vi.spyOn(visible, "subscribe");
		const dispose = render(
			() => (
				<Stage>
					<Show when={visible}>
						<Circle radius={1} />
					</Show>
				</Stage>
			),
			mountPoint(),
		);
		expect(subscribe).toHaveBeenCalled();
		dispose();
		const onStale = vi.fn();
		visible.subscribe(onStale);
		visible.set(false);
		expect(onStale).toHaveBeenCalledTimes(1);
	});
});

describe("useTrackValue with a plain value", () => {
	it("returns it as a constant accessor", () => {
		expect(useTrackValue(3)()).toBe(3);
		expect(useTrackValue(track(4))()).toBe(4);
	});
});
