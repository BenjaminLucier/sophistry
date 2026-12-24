/**
 * Values that arrive after their component was created: a memo still loading
 * when a `<Stage>`, a `<Camera>` or `useReadable` first reads it.
 */

import { render } from "@solidjs/web";
import type { Scene } from "@sophistry/core";
import { derive } from "@sophistry/core";
import type { Accessor } from "solid-js";
import { createMemo, flush, Loading } from "solid-js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Circle } from "./generated/core.gen.js";
import { useReadable } from "./hooks.js";
import { Camera, Stage } from "./stage.js";
import { type DomHarness, installDom, mountPoint } from "./test/dom.js";

let dom: DomHarness;
beforeEach(() => {
	dom = installDom();
});
afterEach(() => {
	dom.restore();
});

/** Lets the pending memos resolve and Solid apply them. */
async function settle(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, 0));
	flush();
}

describe("a value still loading at creation", () => {
	it("reaches the stage's options and the camera's", async () => {
		let scene: Scene | undefined;
		const dispose = render(() => {
			const units = createMemo(async () => {
				await null;
				return 5;
			});
			const label = createMemo(async () => {
				await null;
				return "Loaded figure";
			});
			return (
				<Loading>
					<Stage
						units={units()}
						label={label()}
						ref={(created) => {
							scene = created;
						}}
					>
						<Camera units={units() * 2} />
					</Stage>
				</Loading>
			);
		}, mountPoint());
		await settle();
		const { minX, maxX } = (scene as Scene).frame.peek();
		expect(maxX - minX).toBe(5);
		expect(scene?.cameraViews.peek().map((view) => view.units)).toEqual([10]);
		expect(
			scene?.element?.parentElement?.innerHTML.includes("Loaded figure"),
		).toBe(true);
		dispose();
	});

	it("tells what is bound to useReadable", async () => {
		let scene: Scene | undefined;
		function Scaled(props: { scale: Accessor<number> }) {
			const scale = useReadable(props.scale);
			return <Circle radius={derive(scale, (value) => (value ?? 0) + 1)} />;
		}
		const dispose = render(() => {
			const scale = createMemo(async () => {
				await null;
				return 6;
			});
			return (
				<Stage
					ref={(created) => {
						scene = created;
					}}
				>
					<Loading>
						<Scaled scale={scale} />
					</Loading>
				</Stage>
			);
		}, mountPoint());
		(scene as Scene).commit();
		await settle();
		(scene as Scene).commit();
		const [node] = (scene as Scene).root.children;
		const box = node?.bounds();
		expect(box && box.maxX - box.minX).toBeCloseTo(14, 6);
		dispose();
	});
});
