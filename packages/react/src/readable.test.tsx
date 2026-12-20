/**
 * `useReadable` and `useThemeReadable`: React values and the theme as
 * `Readable`s.
 */

import type { Readable, Scene, Theme } from "@sophistry/core";
import { cleanup, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useReadable, useThemeReadable } from "./hooks.js";
import { Stage } from "./stage.js";
import { type DomHarness, installDom } from "./test-dom.js";

let dom: DomHarness;
beforeEach(() => {
	dom = installDom();
});
afterEach(() => {
	cleanup();
	dom.restore();
});

describe("useReadable", () => {
	it("is one Readable per component, following the value", () => {
		const seen: Readable<number>[] = [];
		function Probe({ value }: { value: number }) {
			seen.push(useReadable(value));
			return null;
		}
		const view = render(<Probe value={1} />);
		const source = seen[0] as Readable<number>;
		expect(source.peek()).toBe(1);
		let stale = 0;
		source.subscribe(() => stale++);
		view.rerender(<Probe value={2} />);
		expect(source.peek()).toBe(2);
		expect(stale).toBeGreaterThan(0);
		expect(seen.every((each) => each === source)).toBe(true);
	});
});

describe("useThemeReadable", () => {
	it("is the stage's theme inside a stage, a page theme outside", () => {
		let inside: Readable<Theme> | undefined;
		let outside: Readable<Theme> | undefined;
		const scene = createRef<Scene>();
		function Inside() {
			inside = useThemeReadable();
			return null;
		}
		function Outside() {
			outside = useThemeReadable();
			return null;
		}
		render(
			<>
				<Outside />
				<Stage ref={scene}>
					<Inside />
				</Stage>
			</>,
		);
		expect(inside).toBe(scene.current?.theme);
		expect(outside?.peek().palette).toBeDefined();
	});
});
