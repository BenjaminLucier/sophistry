/**
 * `useTrackControl`: a number track bound to a native range input.
 */

import { derive, track } from "@sophistry/core";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useTrackControl } from "./hooks.js";
import { type DomHarness, installDom } from "./test-dom.js";

let dom: DomHarness;
beforeEach(() => {
	dom = installDom();
});
afterEach(() => {
	cleanup();
	dom.restore();
});

type Control = ReturnType<typeof useTrackControl>;

function mount(source: Parameters<typeof useTrackControl>[0]) {
	const seen: Control[] = [];
	function Slider() {
		const control = useTrackControl(source);
		seen.push(control);
		return (
			<input
				type="range"
				min={control.min}
				max={control.max}
				step={control.step}
				value={control.value}
				onChange={() => {}}
			/>
		);
	}
	const view = render(<Slider />);
	return {
		input: () => view.container.querySelector("input") as HTMLInputElement,
		latest: () => seen[seen.length - 1] as Control,
	};
}

describe("useTrackControl", () => {
	it("hands a native range input the track's constraint and value", () => {
		const { input, latest } = mount(track(3, { range: [1, 10], step: 0.5 }));
		expect(input().getAttribute("min")).toBe("1");
		expect(input().getAttribute("max")).toBe("10");
		expect(input().getAttribute("step")).toBe("0.5");
		expect(latest().value).toBe(3);
	});

	it("re-renders on track writes and writes back through the setter", () => {
		const value = track(3, { range: [1, 10], step: 1 });
		const { latest } = mount(value);
		act(() => value.set(7));
		expect(latest().value).toBe(7);
		act(() => latest().set(99));
		expect(value.peek()).toBe(10);
		expect(latest().value).toBe(10);
		act(() => latest().set(4.4));
		expect(latest().value).toBe(4);
	});

	it("follows a reactive range", () => {
		const cap = track(10);
		const value = track(5, { range: derive(cap, (max) => [0, max] as const) });
		const { latest, input } = mount(value);
		expect(latest().max).toBe(10);
		act(() => cap.set(3));
		expect(latest().max).toBe(3);
		expect(input().getAttribute("max")).toBe("3");
		expect(latest().value).toBe(3);
	});

	it("is continuous and unbounded for a track without a constraint", () => {
		const { latest } = mount(track(2));
		expect(latest().min).toBeUndefined();
		expect(latest().step).toBe("any");
		act(() => latest().setPosition(0.25));
		expect(latest().value).toBe(0.25);
	});

	it("moves a log track evenly in log space through position", () => {
		const value = track(1, { range: [1, 1000], scale: "log" });
		const { latest } = mount(value);
		expect(latest().scale).toBe("log");
		expect(latest().step).toBe("any");
		expect(latest().position).toBe(0);
		act(() => latest().setPosition(1 / 3));
		expect(value.peek()).toBeCloseTo(10, 9);
		expect(latest().position).toBeCloseTo(1 / 3, 9);
	});

	it("keeps its setters stable across renders", () => {
		const value = track(1, { range: [0, 5] });
		const { latest } = mount(value);
		const first = latest();
		act(() => value.set(2));
		expect(latest().set).toBe(first.set);
		expect(latest().setPosition).toBe(first.setPosition);
	});
});
