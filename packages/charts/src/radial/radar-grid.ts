/**
 * Radar grid phase: the concentric rings at uniform fractions of the radius
 * and a spoke per axis, as keyed `polygon` and `line` nodes.
 */

import type {
	ColorSpec,
	CompositeContext,
	LineProps,
	PolygonProps,
	SceneNode,
} from "@sophistry/core";
import { GRID_DEFAULTS, line, polygon } from "@sophistry/core";
import type { BandKey, Point } from "@sophistry/core/geometry";
import type { RadarAxisFrame } from "../math/radar.js";
import { radarFramePolygon } from "../math/radar.js";
import type { AnyDatum } from "../props.js";
import type { RadarChartProps } from "./radar-chart.js";
import { DEFAULT_GRID_RINGS } from "./radar-state.js";

/** Draw the grid rings and spokes for one frame. */
export function drawRadarGrid(
	ctx: CompositeContext<RadarChartProps<AnyDatum>>,
	props: RadarChartProps<AnyDatum>,
	spec: {
		axes: readonly RadarAxisFrame[];
		axisByKey: ReadonlyMap<BandKey, RadarAxisFrame>;
		axisKeys: readonly BandKey[];
		drawable: boolean;
		cx: number;
		cy: number;
		toScene: (vertex: Point) => Point;
		outerPoint: (axis: RadarAxisFrame | undefined) => Point;
		gridColor: ColorSpec;
		framePhase: number;
	},
): SceneNode[] {
	const {
		axes,
		axisByKey,
		axisKeys,
		drawable,
		cx,
		cy,
		toScene,
		outerPoint,
		gridColor,
		framePhase,
	} = spec;
	const children: SceneNode[] = [];
	// The grid: rings at uniform fractions of `radius` (every axis reads the
	// same value, so each is a regular n-gon), then a spoke per axis.
	if (props.grid !== false) {
		const count = props.gridRings ?? DEFAULT_GRID_RINGS;
		const rings: PolygonProps[] = [];
		for (let i = 0; i < count; i++) {
			const ring = radarFramePolygon(axes, () => (i + 1) / count, 1).map(
				toScene,
			);
			if (ring.length === 0) continue;
			rings.push({
				points: ring,
				fill: "none",
				stroke: gridColor,
				strokeWidth: GRID_DEFAULTS.strokeWidth,
				opacity: GRID_DEFAULTS.opacity,
				zIndex: props.zIndex,
				visible: props.visible,
				progress: framePhase,
			});
		}
		children.push(
			...ctx.list("rings", rings, {
				key: (_ring, i) => i,
				create: (ring) => polygon.create(ring),
				update: (node, ring) => {
					// A ring's points are new arrays each update: write them only
					// when they moved.
					const before = node.get("points");
					node.update(
						before && samePoints(before, ring.points ?? [])
							? { ...ring, points: before }
							: ring,
					);
				},
			}),
		);
		const spokes: { key: BandKey; props: LineProps }[] = [];
		if (drawable)
			for (const key of axisKeys) {
				const axis = axisByKey.get(key);
				const weight = axis?.weight ?? 0;
				if (!(weight > 0)) continue;
				spokes.push({
					key,
					props: {
						from: { x: cx, y: cy },
						to: outerPoint(axis),
						stroke: gridColor,
						strokeWidth: GRID_DEFAULTS.strokeWidth,
						opacity: GRID_DEFAULTS.opacity * weight,
						zIndex: props.zIndex,
						visible: props.visible,
						progress: framePhase,
					},
				});
			}
		children.push(
			...ctx.list("spokes", spokes, {
				key: (spoke) => spoke.key,
				create: (spoke) => line.create(spoke.props),
				update: (node, spoke) => {
					const from = node.get("from");
					const to = node.get("to");
					node.update({
						...spoke.props,
						from:
							from && samePoint(from, spoke.props.from as Point)
								? from
								: spoke.props.from,
						to:
							to && samePoint(to, spoke.props.to as Point)
								? to
								: spoke.props.to,
					});
				},
			}),
		);
	} else {
		ctx.list("rings", [], { create: () => polygon.create({}) });
		ctx.list("spokes", [], {
			create: () => line.create({ from: { x: 0, y: 0 }, to: { x: 0, y: 0 } }),
		});
	}

	return children;
}

function samePoint(a: Point, b: Point): boolean {
	return a.x === b.x && a.y === b.y;
}

function samePoints(a: readonly Point[], b: readonly Point[]): boolean {
	return (
		a.length === b.length && a.every((p, i) => samePoint(p, b[i] as Point))
	);
}
