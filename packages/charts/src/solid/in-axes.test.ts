/**
 * `@sophistry/charts/solid` marks as children of the binding's `<Axes>`:
 * they sit at the axes' data positions through the components too.
 */

import { createComponent, render } from "@solidjs/web";
import type { MarksSpec, Scene, SceneNode } from "@sophistry/core";
import { axesOf } from "@sophistry/core";
import { resetFrameLoop } from "@sophistry/core/renderer";
import { Axes, Stage } from "@sophistry/solidjs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bars, Histogram, Scatter } from "./index.js";

/** A canvas context that accepts every call and draws nothing. */
const inertContext = () =>
	new Proxy(
		{},
		{
			get: (_, prop) =>
				prop === "measureText" ? () => ({ width: 10 }) : () => {},
			set: () => true,
		},
	) as CanvasRenderingContext2D;

let restore: () => void;
beforeEach(() => {
	resetFrameLoop();
	const getContext = HTMLCanvasElement.prototype.getContext;
	HTMLCanvasElement.prototype.getContext =
		inertContext as unknown as typeof getContext;
	restore = () => {
		HTMLCanvasElement.prototype.getContext = getContext;
		resetFrameLoop();
		document.body.innerHTML = "";
	};
});
afterEach(() => restore());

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
			() =>
				createComponent(Stage, {
					ref: (created: Scene) => (scene = created),
					get children() {
						return createComponent(Axes, {
							xRange: [0, 10, 1],
							yRange: [0, 10, 1],
							width: 8,
							height: 5,
							ref: (node: SceneNode) => (plot = node),
							get children() {
								return [
									createComponent(Bars, {
										data: [{ k: 2, v: 4 }],
										category: "k",
										value: "v",
									}),
									createComponent(Histogram, {
										data: [6, 6, 7],
										xRange: [5, 8, 1],
									}),
									createComponent(Scatter, {
										data: [{ x: 9, y: 9 }],
										x: "x",
										y: "y",
									}),
								];
							},
						});
					},
				}),
			document.body.appendChild(document.createElement("div")),
		);
		const system = axesOf(plot as SceneNode);
		expect(system).not.toBeNull();
		const centres = marksOf(scene as Scene).flatMap((spec) =>
			Array.from({ length: spec.count }, (_, i) => ({
				x: spec.centers[2 * i] as number,
				y: spec.centers[2 * i + 1] as number,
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
