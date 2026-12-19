/**
 * `<Show>` in a stage: children made and disposed as a `Readable` flips, and
 * re-rendering only when truthiness changes.
 */

import type { Scene, SceneNode } from "@sophistry/core";
import { constant, derive, track } from "@sophistry/core";
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Circle } from "./generated/core.gen.js";
import { useTrackValue } from "./hooks.js";
import { Show } from "./show.js";
import { Stage } from "./stage.js";
import { type DomHarness, installDom } from "./test-dom.js";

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
	cleanup();
	dom.restore();
});

describe("<Show>", () => {
	it("toggles with a Readable<boolean>, disposing what it hides", () => {
		const ref = createRef<Scene>();
		const visible = track(false);
		render(
			<Stage ref={ref}>
				<Show when={visible}>
					<Circle radius={1} />
				</Show>
			</Stage>,
		);
		const scene = ref.current as Scene;
		expect(scene.root.children).toHaveLength(0);
		act(() => visible.set(true));
		expect(scene.root.children).toHaveLength(1);
		const [shown] = scene.root.children;
		act(() => visible.set(false));
		expect(scene.root.children).toHaveLength(0);
		expect(shown?.disposed).toBe(true);
	});

	it("renders the fallback while hidden", () => {
		const ref = createRef<Scene>();
		const visible = track(false);
		render(
			<Stage ref={ref}>
				<Show when={visible} fallback={<Circle radius={2} />}>
					<Circle radius={1} />
				</Show>
			</Stage>,
		);
		const scene = ref.current as Scene;
		expect(radiusOf(scene.root.children[0])).toBe(2);
		act(() => visible.set(true));
		expect(scene.root.children).toHaveLength(1);
		expect(radiusOf(scene.root.children[0])).toBe(1);
	});

	it("keeps its children while a derived truthiness stays the same", () => {
		const ref = createRef<Scene>();
		const size = track(3);
		const large = derive(size, (value) => value > 2);
		let renders = 0;
		const Probe = () => {
			renders++;
			return <Circle radius={1} />;
		};
		render(
			<Stage ref={ref}>
				<Show when={large}>
					<Probe />
				</Show>
			</Stage>,
		);
		const scene = ref.current as Scene;
		const [shown] = scene.root.children;
		const before = renders;
		act(() => size.set(4));
		expect(scene.root.children[0]).toBe(shown);
		expect(renders).toBe(before);
		act(() => size.set(1));
		expect(scene.root.children).toHaveLength(0);
	});

	it("takes a constant Readable, a plain value and a Readable of any value", () => {
		const ref = createRef<Scene>();
		const item = track<{ id: number } | undefined>(undefined);
		render(
			<Stage ref={ref}>
				<Show when={constant(true)}>
					<Circle radius={1} />
				</Show>
				<Show when={false} fallback={<Circle radius={2} />}>
					<Circle radius={3} />
				</Show>
				<Show when={item}>
					<Circle radius={4} />
				</Show>
			</Stage>,
		);
		const scene = ref.current as Scene;
		const radii = () => scene.root.children.map(radiusOf);
		expect(radii()).toEqual([1, 2]);
		act(() => item.set({ id: 1 }));
		expect(radii()).toEqual([1, 2, 4]);
	});
});

describe("useTrackValue with a plain value", () => {
	it("returns it as it is", () => {
		expect(renderHook(() => useTrackValue(3)).result.current).toBe(3);
		const source = track(4);
		expect(renderHook(() => useTrackValue(source)).result.current).toBe(4);
	});
});
