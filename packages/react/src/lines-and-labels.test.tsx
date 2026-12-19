/**
 * The line and label props through the React components: a line through two
 * Readable points follows them, and a node made with `create` (the way to
 * pass a formula) becomes an axes' label.
 */

import type {
	LineProps,
	NodeOf,
	Scene,
	SceneNode,
	ShapeNode,
} from "@sophistry/core";
import { type axes, axesOf, rect, track } from "@sophistry/core";
import { cleanup, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Axes, Line } from "./generated/core.gen.js";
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

const plot = {
	xRange: [0, 10],
	yRange: [0, 100],
	width: 10,
	height: 5,
	axis: { numbers: false },
} as const;

describe("lines and labels", () => {
	it("a line through two tracks follows them", () => {
		const p = track({ x: 0, y: 0 });
		const q = track({ x: 10, y: 100 });
		const line = createRef<ShapeNode<LineProps>>();
		const sceneRef = createRef<Scene>();
		render(
			<Stage ref={sceneRef}>
				<Axes {...plot}>
					<Line through={[p, q]} ref={line} />
				</Axes>
			</Stage>,
		);
		const scene = sceneRef.current as Scene;
		const height = () => {
			scene.commit();
			const spec = scene
				.snapshot()
				.find((s) => (s as { id: number }).id === line.current?.id) as
				| { polylines: { x: number; y: number }[][] }
				| undefined;
			const points = spec?.polylines[0] ?? [];
			return Math.abs(
				(points[points.length - 1]?.y ?? 0) - (points[0]?.y ?? 0),
			);
		};
		expect(height()).toBeCloseTo(5, 6);
		q.set({ x: 10, y: 0 });
		expect(height()).toBeCloseTo(0, 6);
	});

	it("a node made with create is placed as the axes' label", () => {
		const label = rect.create({ width: 1, height: 0.4 });
		const plotNode = createRef<NodeOf<typeof axes>>();
		const sceneRef = createRef<Scene>();
		render(
			<Stage ref={sceneRef}>
				<Axes {...plot} ref={plotNode} xLabel={label} />
			</Stage>,
		);
		(sceneRef.current as Scene).commit();
		const box = label.bounds();
		const end = axesOf(plotNode.current as SceneNode)?.toScene({ x: 10, y: 0 });
		expect(((box?.minX ?? 0) + (box?.maxX ?? 0)) / 2).toBeCloseTo(
			(end?.x ?? 0) + 0.22 + 0.5,
			6,
		);
	});
});
