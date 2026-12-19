/**
 * `@sophistry/solidjs/charts` marks as children of a core `<Axes>`: they sit
 * at the axes' data positions through the bindings too.
 */

import { render } from "@solidjs/web";
import type { Scene, SceneNode } from "@sophistry/core";
import { axesOf } from "@sophistry/core";
import type { MarksSpec } from "@sophistry/core/internal";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bars, Histogram, Scatter } from "./entries/charts.js";
import { Axes, Stage } from "./index.js";
import type { DomHarness } from "./test/dom.js";
import { installDom, mountPoint } from "./test/dom.js";

let dom: DomHarness;
beforeEach(() => {
	dom = installDom();
});
afterEach(() => {
	dom.restore();
});

const marksOf = (scene: Scene) => {
	scene.commit();
	return scene
		.snapshot()
		.filter((spec): spec is MarksSpec => spec.kind === "marks");
};

describe("charts marks inside <Axes>", () => {
	it("stands bars, a histogram and points at data positions", () => {
		let scene: Scene | undefined;
		let plot: SceneNode | undefined;
		render(
			() => (
				<Stage ref={(created) => (scene = created)}>
					<Axes
						xRange={[0, 10, 1]}
						yRange={[0, 10, 1]}
						width={8}
						height={5}
						ref={(node) => (plot = node)}
					>
						<Bars data={[{ k: 2, v: 4 }]} category="k" value="v" />
						<Histogram data={[6, 6, 7]} range={[5, 8, 1]} />
						<Scatter data={[{ x: 9, y: 9 }]} x="x" y="y" />
					</Axes>
				</Stage>
			),
			mountPoint(),
		);
		const system = axesOf(plot as SceneNode);
		expect(system).not.toBeNull();
		const specs = marksOf(scene as Scene);
		const centres = specs.flatMap((spec) =>
			Array.from({ length: spec.count }, (_, i) => ({
				x: spec.centers[2 * i] as number,
				y: spec.centers[2 * i + 1] as number,
				kind: spec.shape.kind,
			})),
		);
		const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
		const at = (x: number, y: number) => {
			const point = system?.toScene({ x, y }) as { x: number; y: number };
			return centres.some((c) => near(c.x, point.x) && near(c.y, point.y));
		};
		// The bar's box centre, the first histogram bin's, and the point.
		expect(at(2, 2)).toBe(true);
		expect(at(6.5, 1)).toBe(true);
		expect(at(9, 9)).toBe(true);
	});
});
