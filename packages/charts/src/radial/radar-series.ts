/**
 * Radar series phase: each key's polygon on the frame, built from the keyed
 * join and blended across a transition, then drawn as path batch runs under
 * their sweep clips.
 */

import type {
	CompositeContext,
	PathBatchItem,
	PathBatchItemsProps,
	PathBatchNode,
	SceneNode,
	Theme,
} from "@sophistry/core";
import { group, pathBatch } from "@sophistry/core";
import type { BandKey, Point } from "@sophistry/core/geometry";
import { closedCurvePath, polylineToCurvePath } from "@sophistry/core/geometry";
import { colorResolver } from "../data/channels.js";
import type { JoinFrame, KeyedData } from "../join.js";
import { joinFrame } from "../join.js";
import type { KeyedJoin } from "../math/join.js";
import { sweepWedge } from "../math/pie.js";
import type { RadarAxisFrame } from "../math/radar.js";
import { radarFramePolygon, radarVertices } from "../math/radar.js";
import type { AnyDatum } from "../props.js";
import type { Category, SeriesState } from "../series.js";
import { staggered } from "../stagger.js";
import type { RadarChartProps } from "./radar-chart.js";
import type { hashSlotsOf, PolygonState } from "./radar-data.js";
import { blendPolygon } from "./radar-data.js";
import type { RadarState } from "./radar-state.js";
import {
	DEFAULT_FILL_OPACITY,
	DEFAULT_STROKE_WIDTH,
	SWEEP_REACH,
} from "./radar-state.js";

/** Build and draw the series polygons for one frame. */
export function drawRadarSeries(
	ctx: CompositeContext<RadarChartProps<AnyDatum>>,
	state: RadarState,
	props: RadarChartProps<AnyDatum>,
	spec: {
		theme: Theme;
		groups: readonly (readonly number[])[];
		toGroups: readonly (readonly number[])[] | undefined;
		axisJoin: KeyedJoin | undefined;
		series: SeriesState;
		keyed: KeyedData;
		hashSlots: ReturnType<typeof hashSlotsOf>;
		axes: readonly RadarAxisFrame[];
		maxValue: number;
		cx: number;
		cy: number;
		radius: number;
		toScene: (vertex: Point) => Point;
		inChart: boolean;
		dataPhase: number;
		growing: boolean;
		staggering: boolean;
	},
): SceneNode[] {
	const {
		theme,
		groups,
		toGroups,
		axisJoin,
		series,
		keyed,
		hashSlots,
		axes,
		maxValue,
		cx,
		cy,
		radius,
		toScene,
		inChart,
		dataPhase,
		growing,
		staggering,
	} = spec;
	const { startAngle, clockwise } = props;
	const read = colorResolver(
		props.color,
		props.colors ?? theme.palette.series,
		theme.palette.foreground,
		theme,
	);
	const toScale = state.farScale(inChart, keyed.toOf, series.scale, theme);
	const farColor = (category: Category) =>
		series.scaled ? toScale(category) : undefined;
	const at = (
		data: readonly unknown[],
		all: readonly (readonly number[])[],
		index: number,
		colorOf: (category: Category) => string | undefined,
		of: readonly Category[] | undefined,
		axisAt: ReadonlyMap<BandKey, number> | undefined,
	) => {
		if (index < 0) return undefined;
		const group = all[index] ?? [];
		return {
			index,
			state: {
				values:
					axisJoin && axisAt
						? axisJoin.keys.map((key) => {
								const i = axisAt.get(key);
								return i === undefined ? undefined : group[i];
							})
						: group,
				color: colorOf(of?.[index]) ?? read(data[index], index),
			},
		};
	};
	// Each key's polygon on this frame, in data units: values and colour,
	// blended, entering or leaving.
	const frames = new Map<BandKey, JoinFrame<PolygonState>>();
	for (const key of keyed.keys) {
		const next = joinFrame(
			keyed,
			at(
				props.data,
				groups,
				keyed.fromIndex(key),
				series.colorOf,
				series.of,
				axisJoin?.from,
			),
			props.to && toGroups
				? at(
						props.to,
						toGroups,
						keyed.toIndex(key),
						farColor,
						keyed.toOf,
						axisJoin?.to,
					)
				: undefined,
			blendPolygon,
			key,
		);
		if (next) frames.set(key, next);
	}

	/** A sweep wedge, reaching past the labels' ring so nothing pokes out; undefined once whole. */
	const wedges = new Map<number, Point[] | undefined>();
	const wedge = (fraction: number) => {
		if (fraction >= 1) return undefined;
		if (!wedges.has(fraction))
			wedges.set(
				fraction,
				state.wedges.has(fraction)
					? state.wedges.get(fraction)
					: sweepWedge(fraction, {
							center: { x: cx, y: cy },
							radius: radius * 1.5 + SWEEP_REACH,
							startAngle,
							clockwise,
						}),
			);
		return wedges.get(fraction);
	};

	// The series: whole behind the sweep, hidden before it. Consecutive
	// series under the same wedge of their own share a run.
	const runs: { clip: Point[] | undefined; items: PathBatchItem[] }[] = [];
	const curve = props.curve ?? "linear";
	if (dataPhase > 0) {
		for (const key of keyed.keys) {
			const own = frames.get(key);
			if (!own) continue;
			const presence = own.presence;
			// Its own share of the series' reveal: in data order (the order of
			// the end it is read from), or by key hash, when staggered.
			let share = dataPhase;
			if (staggering) {
				const near = own.end === "from";
				const slots = near
					? (hashSlots?.from ?? keyed.fromSlots)
					: (hashSlots?.to ?? keyed.toSlots);
				share = staggered(
					dataPhase,
					slots?.get(key) ?? 0,
					slots?.size ?? 1,
					props.stagger ?? 0,
				);
			}
			if (!(presence > 0) || (staggering && !(share > 0))) continue;
			/** How far out each vertex sits: the reveal's growth, and with `"grow"` the presence too. */
			const scale = growing ? share * presence : 1;
			const values = own.state.values;
			const vertices = keyed.active
				? radarFramePolygon(axes, (axis) => values[axis.slot], maxValue)
				: radarVertices(values as readonly number[], {
						maxValue,
						startAngle,
						clockwise,
					});
			if (vertices.length === 0) continue;
			const points = vertices.map((vertex) =>
				toScene({ x: vertex.x * scale, y: vertex.y * scale }),
			);
			const color = own.state.color;
			// With `"sweep"`, a polygon coming or going is swept in or out on
			// its own; staggered, its reveal is its own wedge too (the two
			// wedges share a start, so together they are the narrower).
			const clip = growing
				? undefined
				: wedge(staggering ? Math.min(presence, share) : presence);
			const item: PathBatchItem = {
				curvePaths: [
					curve !== "linear"
						? closedCurvePath(points, curve)
						: polylineToCurvePath(points, true),
				],
				closed: true,
				fill: color,
				stroke: color,
			};
			const last = runs[runs.length - 1];
			if (last && last.clip === clip) last.items.push(item);
			else runs.push({ clip, items: [item] });
		}
	}
	if (runs.length === 0) runs.push({ clip: undefined, items: [] });
	state.wedges = wedges;
	/** The wedge every series is under while the unstaggered sweep plays. */
	const sweepClip = growing || staggering ? undefined : wedge(dataPhase);
	const batchProps = {
		stroke: "none",
		strokeWidth: props.strokeWidth ?? DEFAULT_STROKE_WIDTH,
		fillOpacity: props.fillOpacity ?? DEFAULT_FILL_OPACITY,
		zIndex: props.zIndex ?? 0,
		visible: props.visible ?? true,
	};
	/** Writes a run into its groups and batch. */
	const fillRun = (outer: SceneNode, run: (typeof runs)[number]) => {
		const { inner, batch } = state.runs.get(outer) as {
			inner: SceneNode;
			batch: PathBatchNode<PathBatchItemsProps>;
		};
		outer.update({ clip: sweepClip } as never);
		inner.update({ clip: run.clip } as never);
		batch.update({
			items: run.items,
			...batchProps,
		} as Partial<PathBatchItemsProps>);
	};
	const children: SceneNode[] = [];
	children.push(
		...ctx.list("series", runs, {
			key: (_run, i) => i,
			create: (run) => {
				const batch = pathBatch.create({ items: [] });
				const inner = group.create({ children: [batch] });
				const outer = group.create({ children: [inner] });
				state.runs.set(outer, { inner, batch });
				fillRun(outer, run);
				return outer;
			},
			update: fillRun,
		}),
	);

	return children;
}
