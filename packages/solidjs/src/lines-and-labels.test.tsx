/**
 * The line, tangent and label props through the Solid components: a line
 * through two Readable points follows them, a tangent and a graph point
 * reach the scene, and a component passed as a label becomes the node the
 * axes place.
 */

import { render } from "@solidjs/web";
import type { Scene, SceneNode } from "@sophistry/core";
import { axesOf, tangentSlope, track } from "@sophistry/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Axes, GraphPoint, Line, Rect, Tangent } from "./generated/core.gen.js";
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

const plot = {
	xRange: [0, 10],
	yRange: [0, 100],
	width: 10,
	height: 5,
} as const;

describe("lines through Readable points", () => {
	it("follows both points", () => {
		const p = track({ x: 0, y: 0 });
		const q = track({ x: 10, y: 100 });
		let line: SceneNode | undefined;
		const scene = mount(() => (
			<Axes {...plot} axis={{ numbers: false }}>
				<Line through={[p, q]} ref={(node) => (line = node)} />
			</Axes>
		));
		scene.commit();
		const ends = () => {
			const spec = scene
				.snapshot()
				.find((s) => (s as { id: number }).id === line?.id) as
				| { polylines: { x: number; y: number }[][] }
				| undefined;
			const points = spec?.polylines[0] ?? [];
			return [points[0], points[points.length - 1]];
		};
		expect(Math.abs((ends()[1]?.y ?? 0) - (ends()[0]?.y ?? 0))).toBeCloseTo(
			5,
			6,
		);
		q.set({ x: 10, y: 0 });
		scene.commit();
		expect(Math.abs((ends()[1]?.y ?? 0) - (ends()[0]?.y ?? 0))).toBeCloseTo(
			0,
			6,
		);
	});
});

describe("tangent and graph point", () => {
	it("a tangent exposes its slope, and a graph point rides the graph", () => {
		const at = track(3);
		let touch: SceneNode | undefined;
		let point: SceneNode | undefined;
		const scene = mount(() => (
			<Axes {...plot} axis={{ numbers: false }}>
				<Tangent
					of={(x: number) => x * x}
					at={at}
					ref={(node) => (touch = node)}
				/>
				<GraphPoint
					of={(x: number) => x * x}
					x={at}
					ref={(node) => (point = node)}
				/>
			</Axes>
		));
		scene.commit();
		expect(tangentSlope(touch as SceneNode).peek()).toBeCloseTo(6, 4);
		at.set(5);
		scene.commit();
		expect(tangentSlope(touch as SceneNode).peek()).toBeCloseTo(10, 4);
		expect(point?.bounds()).not.toBeNull();
	});
});

describe("a component as a label", () => {
	it("is placed beside the axis end", () => {
		let plotNode: SceneNode | undefined;
		let label: SceneNode | undefined;
		const scene = mount(() => (
			<Axes
				{...plot}
				axis={{ numbers: false }}
				ref={(node) => (plotNode = node)}
				xLabel={<Rect width={1} height={0.4} ref={(node) => (label = node)} />}
			/>
		));
		scene.commit();
		const box = label?.bounds();
		const end = axesOf(plotNode as SceneNode)?.toScene({ x: 10, y: 0 });
		expect(box).toBeTruthy();
		expect(((box?.minX ?? 0) + (box?.maxX ?? 0)) / 2).toBeCloseTo(
			(end?.x ?? 0) + 0.22 + 0.5,
			6,
		);
	});
});
