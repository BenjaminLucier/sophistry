/**
 * `chord`: flows between groups round a circle.
 *
 * Two path batches: the ribbons (each its own fill and fade, paint order
 * under the ring) and the group arcs (each its own fill). Hover, taps,
 * tooltips and accessible names resolve per ribbon and per arc through
 * `event.item` / `itemLabel`. Group names are anchored `text` nodes.
 */

import type {
	ColorSpec,
	CompositeContext,
	PathBatchItem,
	PathBatchItemsProps,
	PathBatchNode,
	SceneNode,
} from "@sophistry/core";
import {
	besideLabelProps,
	defineComposite,
	Invalidate,
	pathBatch,
	resolveColor as resolveThemeColor,
} from "@sophistry/core";
import type { Point } from "@sophistry/core/geometry";
import { clamp01, formatTick, polarPoint } from "@sophistry/core/geometry";
import type {
	Channel,
	ColorChannel,
	RequiredUnless,
} from "../data/channels.js";
import { resolveColor } from "../data/channels.js";
import type { FlowMatrix, NodeList, ResolvedFlows } from "../data/flows.js";
import { flowMatrixOf, resolveFlows, resolveNodeList } from "../data/flows.js";
import type { ItemTooltipHandlers } from "../item-tooltip.js";
import { itemTooltipHandlers, listItemsOf } from "../item-tooltip.js";
import type { ChordGroup, ChordLayout, ChordLink } from "../math/chord.js";
import { chordLayout, chordRibbon } from "../math/chord.js";
import type { SankeyId } from "../math/sankey.js";
import type { AnyDatum } from "../props.js";
import { visibilityDescriptor } from "../props.js";
import { ranks, staggered } from "../stagger.js";
import type { TooltipSpec } from "../tooltip.js";
import { tooltipText } from "../tooltip.js";
import type { KeyedLabel } from "./shared.js";
import {
	createItemCache,
	createOwnTooltip,
	labelList,
	wedgeItem,
} from "./shared.js";

const DEFAULT_RADIUS = 2;
const DEFAULT_THICKNESS = 0.08;
const DEFAULT_LINK_OPACITY = 0.55;
const DEFAULT_LABEL_FONT_SIZE = 0.22;
const DEFAULT_STAGGER = 0.5;
/** Arrowhead length, as a fraction of the radius. */
const DEFAULT_ARROW_SIZE = 0.08;
/** Gap between the ring and the ribbons' ends, as a fraction of the radius. */
const RIBBON_GAP = 0.01;
const LABEL_GAP = 0.12;
/** Share of `progress` spent sweeping the ring before any ribbon shows. */
const RING_SHARE = 0.5;

/** @category Charts */
export interface ChordBaseProps<L, N> {
	/** The flows, one per datum; flows between the same two groups (same direction) add up. */
	data: readonly L[];
	/** The group a flow leaves. */
	source: Channel<L, SankeyId>;
	/** The group a flow enters. */
	target: Channel<L, SankeyId>;
	/** The flow's size; non-finite and negative values count as 0. */
	value: Channel<L, number>;
	/**
	 * The groups, in the order they go round the circle and are coloured. Every id a flow names
	 * must be here (else throws). Defaults to the flows' endpoints in first-seen order.
	 */
	nodes?: readonly N[];
	/**
	 * A group's id, matched against `source`/`target`. Defaults to the datum itself, when `nodes`
	 * is `(string | number)[]`.
	 */
	nodeId?: Channel<N, SankeyId>;
	/** The text beside a group's arc. Defaults to its id. */
	nodeLabel?: Channel<N, string>;
	/** Centre of the diagram. Defaults to the origin. */
	center?: Point;
	/**
	 * Outer radius of the ring; labels sit outside it.
	 * @default 2
	 */
	radius?: number;
	/** Thickness of the ring. Defaults to 0.08 × `radius`. */
	thickness?: number;
	/**
	 * Gap between neighbouring groups, in radians.
	 * @default 0.04
	 */
	padAngle?: number;
	/**
	 * Angle the first group begins at, in radians from +x. The default is 12 o'clock.
	 * @default Math.PI / 2
	 */
	startAngle?: number;
	/**
	 * Go round clockwise.
	 * @default true
	 */
	clockwise?: boolean;
	/**
	 * One chord per flow direction, and arcs sized by inflow plus outflow, so a group that only
	 * receives still shows. Otherwise one chord per pair of groups, arcs sized by outflow.
	 * @default false
	 */
	directed?: boolean;
	/**
	 * With `directed`: draw each chord's receiving end as an arrowhead.
	 * @default false
	 */
	arrows?: boolean;
	/** Length of an arrowhead. Defaults to 0.08 × `radius`. */
	arrowSize?: number;
	/** Group colours, cycled by group order. Defaults to the theme's categorical colours. */
	colors?: readonly ColorSpec[];
	/**
	 * A chord's colour: its `"source"` group's (the larger end, or the sender when `directed`), its
	 * `"target"` group's, or a colour channel given the chord's first flow.
	 * @default "source"
	 */
	linkColor?: "source" | "target" | ColorChannel<L>;
	/**
	 * Fill opacity of the chords, 0..1.
	 * @default 0.55
	 */
	linkOpacity?: number;
	/**
	 * Draw group labels.
	 * @default true
	 */
	labels?: boolean;
	/**
	 * Font size of group labels.
	 * @default 0.22
	 */
	labelFontSize?: number;
	/**
	 * Reveal, 0..1: the ring sweeps round from `startAngle` with its labels, then the chords fade
	 * in.
	 * @default 1
	 * @see https://sophistry.dev/tours/data-story/charts-that-change/
	 */
	progress?: number;
	/**
	 * Fraction of the chords' reveal spent staggering them, 0..0.95.
	 * @default 0.5
	 */
	stagger?: number;
	/**
	 * Hover tooltip: `true` shows "A → B: value" on a chord and "name: value" on a group; a
	 * function replaces the chord text, given its first flow.
	 */
	tooltip?: TooltipSpec<L>;
	/** Paint order of the chords; the ring paints above them. */
	zIndex?: number;
	visible?: boolean;
}

/**
 * Props of {@link chord}: `nodeId` is required when `nodes` holds records.
 *
 * @category Charts
 */
export type ChordProps<L, N = SankeyId> = ChordBaseProps<L, N> &
	RequiredUnless<N, SankeyId, "nodeId">;

/** The flow matrix, plus the first datum behind each cell (for tooltips and colour channels). */
function flowsOf(
	data: readonly unknown[],
	sourceChannel: unknown,
	targetChannel: unknown,
	valueChannel: unknown,
	groups: NodeList,
): ResolvedFlows & FlowMatrix {
	const resolved = resolveFlows(
		data,
		sourceChannel,
		targetChannel,
		valueChannel,
		groups,
		(_source, _target, id) =>
			new Error(
				`chord: flow names group "${String(id)}", which is not in \`nodes\`.`,
			),
	);
	return { ...resolved, ...flowMatrixOf(resolved) };
}

/** What a chord diagram keeps between updates. */
interface ChordState {
	tooltip: ReturnType<typeof createOwnTooltip>;
	ribbons: PathBatchNode<PathBatchItemsProps>;
	arcs: PathBatchNode<PathBatchItemsProps>;
	ribbonItems: ReturnType<typeof createItemCache<PathBatchItem>>;
	arcItems: ReturnType<typeof createItemCache<PathBatchItem | undefined>>;
	groups: typeof resolveNodeList;
	flows: typeof flowsOf;
	layout: (
		matrix: number[][],
		padAngle: number | undefined,
		startAngle: number | undefined,
		clockwise: boolean | undefined,
		directed: boolean | undefined,
	) => ChordLayout;
	chordRank: (
		layout: ChordLayout,
		start: number,
		direction: number,
	) => number[];
	/** The chord and group behind each drawn item, by item index. */
	drawnChords: DrawnChord[];
	drawnGroups: DrawnGroup[];
}

/** One drawn ribbon and the ids of the groups it joins, from its source. */
interface DrawnChord {
	link: ChordLink;
	from: SankeyId | undefined;
	to: SankeyId | undefined;
}

/** One drawn arc and its group's id. */
interface DrawnGroup {
	group: ChordGroup;
	id: SankeyId | undefined;
}

const states = new WeakMap<object, ChordState>();

function draw(
	ctx: CompositeContext<ChordProps<AnyDatum, AnyDatum>>,
): SceneNode[] {
	const state = states.get(ctx.node) as ChordState;
	const props = ctx.props;
	const theme = ctx.theme;
	const tooltip = state.tooltip(ctx);

	const groups = state.groups(props.nodes, props.nodeId, props.nodeLabel);
	const flows = state.flows(
		props.data,
		props.source,
		props.target,
		props.value,
		groups,
	);
	const layout = state.layout(
		flows.matrix,
		props.padAngle,
		props.startAngle,
		props.clockwise,
		props.directed,
	);

	const cx = props.center?.x ?? 0;
	const cy = props.center?.y ?? 0;
	const center = { x: cx, y: cy };
	const radius = props.radius ?? DEFAULT_RADIUS;
	const thickness = props.thickness ?? DEFAULT_THICKNESS * radius;
	const inner = Math.max(0, radius - thickness);
	/** The arrowheads' length, or 0 for plain ribbons. */
	const headRadius =
		props.arrows && props.directed
			? Math.max(0, props.arrowSize ?? DEFAULT_ARROW_SIZE * radius)
			: 0;
	const visible = props.visible !== false;
	const zIndex = props.zIndex ?? 0;

	const nameOf = (index: number) => {
		const id = flows.order[index];
		return id === undefined ? "" : (groups.labels.get(id) ?? String(id));
	};
	const palette = props.colors ?? theme.palette.series;
	const groupColor = (index: number): string =>
		resolveThemeColor(
			palette.length === 0
				? theme.palette.foreground
				: (palette[index % palette.length] as ColorSpec),
			theme,
		);
	/** The first datum behind a chord: its source direction's, else its target's. */
	const datumOf = (link: ChordLink): number | undefined => {
		const { source: s, target: t } = link;
		return (
			flows.first[s.index]?.[s.subindex] ?? flows.first[t.index]?.[t.subindex]
		);
	};
	const linkColorOf = resolveColor(
		typeof props.linkColor === "function" ||
			(props.linkColor !== undefined &&
				props.linkColor !== "source" &&
				props.linkColor !== "target")
			? (props.linkColor as ColorChannel<unknown>)
			: undefined,
		theme,
	);
	const linkColor = (link: ChordLink): string => {
		const spec = props.linkColor;
		if (spec === undefined || spec === "source")
			return groupColor(link.source.index);
		if (spec === "target") return groupColor(link.target.index);
		const i = datumOf(link);
		return (
			(i === undefined ? undefined : linkColorOf?.(props.data[i], i)) ??
			groupColor(link.source.index)
		);
	};
	const chordText = (link: ChordLink): string => {
		const { source: s, target: t } = link;
		const a = `${nameOf(s.index)} → ${nameOf(s.subindex)}: ${formatTick(s.value)}`;
		if (props.directed || s.index === t.index || !(t.value > 0)) return a;
		return `${a} · ${nameOf(t.index)} → ${nameOf(t.subindex)}: ${formatTick(t.value)}`;
	};

	const progress = clamp01(props.progress ?? 1);
	const ringSweep = clamp01(progress / RING_SHARE);
	const ribbonPhase = clamp01((progress - RING_SHARE) / (1 - RING_SHARE));
	const start = props.startAngle ?? Math.PI / 2;
	const direction = props.clockwise === false ? 1 : -1;
	/** Turn fraction (0..1) of an angle from the start, in the sweep's direction. */
	const turnOf = (angle: number) =>
		((angle - start) * direction) / (Math.PI * 2);
	/** Chords ranked by where the sweep met their nearer end. */
	const chordRank = state.chordRank(layout, start, direction);

	// The ribbons, each fading in on its own turn.
	const ribbons: PathBatchItem[] = [];
	const drawnChords: DrawnChord[] = [];
	const ribbonRadius = inner * (1 - RIBBON_GAP);
	layout.chords.forEach((link, i) => {
		const t = staggered(
			ribbonPhase,
			chordRank[i] ?? 0,
			layout.chords.length,
			props.stagger ?? DEFAULT_STAGGER,
		);
		if (!(t > 0)) return;
		const fill = linkColor(link);
		const outline = state.ribbonItems.get(
			i,
			[link, ribbonRadius, cx, cy, headRadius, fill],
			() => ({
				polylines: [chordRibbon(link, ribbonRadius, { center, headRadius })],
				closed: true,
				fill,
			}),
		);
		ribbons.push(t >= 1 ? outline : { ...outline, opacity: t });
		drawnChords.push({
			link,
			from: flows.order[link.source.index],
			to: flows.order[link.source.subindex],
		});
	});
	state.ribbonItems.sweep();
	state.drawnChords = drawnChords;

	// The ring, swept round from the start, and each group's name.
	const arcs: PathBatchItem[] = [];
	const drawnGroups: DrawnGroup[] = [];
	const names: KeyedLabel[] = [];
	const fontSize = props.labelFontSize ?? DEFAULT_LABEL_FONT_SIZE;
	for (const group of layout.groups) {
		if (group.endAngle === group.startAngle) continue;
		// The part of this arc the sweep has uncovered, 0..1.
		const a = turnOf(group.startAngle);
		const b = turnOf(group.endAngle);
		const shown = !(b > a)
			? ringSweep >= a
				? 1
				: 0
			: clamp01((ringSweep - a) / (b - a));
		const mid = (group.startAngle + group.endAngle) / 2;
		if (shown > 0) {
			const angle = (group.endAngle - group.startAngle) * shown;
			const fill = groupColor(group.index);
			const arc = state.arcItems.get(
				group.index,
				[cx, cy, inner, radius, group.startAngle, angle, fill],
				() =>
					wedgeItem(
						{
							cx,
							cy,
							innerRadius: inner,
							outerRadius: radius,
							startAngle: group.startAngle,
							angle,
						},
						{ fill },
						true,
					),
			);
			if (arc) {
				arcs.push(arc);
				drawnGroups.push({ group, id: flows.order[group.index] });
			}
		}
		if (props.labels !== false && visible) {
			const text = nameOf(group.index);
			const at = polarPoint(cx, cy, radius, mid);
			names.push({
				key: group.index,
				props: {
					text,
					...besideLabelProps(
						at,
						{ x: Math.cos(mid), y: Math.sin(mid) },
						LABEL_GAP,
					),
					fontSize,
					color: theme.palette.foreground,
					opacity: shown,
					zIndex: zIndex + 2,
				},
			});
		}
	}
	state.arcItems.sweep();
	state.drawnGroups = drawnGroups;

	const tipped = props.tooltip !== undefined || !!tooltip.config();
	const ribbonHandlers = itemTooltipHandlers(
		tooltip,
		listItemsOf(
			() => state.drawnChords,
			// The source is the larger flow's end, so new values can turn a pair round.
			(a, b) =>
				(a.from === b.from && a.to === b.to) ||
				(!props.directed && a.from === b.to && a.to === b.from),
		),
		({ link }) => {
			if (!props.tooltip) return undefined;
			const index = datumOf(link);
			return index === undefined
				? chordText(link)
				: tooltipText(
						props.tooltip,
						() => chordText(link),
						props.data[index],
						index,
						tooltip,
					);
		},
		({ link }) => {
			const s = link.source;
			return polarPoint(cx, cy, inner, (s.startAngle + s.endAngle) / 2);
		},
		() => "Chord ribbons",
		state,
		"ribbons",
	);
	const arcHandlers = itemTooltipHandlers(
		tooltip,
		listItemsOf(
			() => state.drawnGroups,
			(a, b) => a.id === b.id,
		),
		({ group }) =>
			props.tooltip
				? `${nameOf(group.index)}: ${formatTick(group.value)}`
				: undefined,
		({ group }) =>
			polarPoint(cx, cy, radius, (group.startAngle + group.endAngle) / 2),
		() => "Chord groups",
		state,
		"groups",
	);
	const interaction = (handlers: ItemTooltipHandlers) =>
		tipped
			? {
					label: handlers.label,
					onEnter: handlers.onEnter,
					onLeave: handlers.onLeave,
					onTap: handlers.onTap,
					itemLabel: handlers.itemLabel,
				}
			: {
					label: undefined,
					onEnter: undefined,
					onLeave: undefined,
					onTap: undefined,
					itemLabel: undefined,
				};
	state.ribbons.update({
		items: ribbons,
		stroke: "none",
		fillOpacity: props.linkOpacity ?? DEFAULT_LINK_OPACITY,
		zIndex,
		visible,
		...interaction(ribbonHandlers),
	} as Partial<PathBatchItemsProps>);
	state.arcs.update({
		items: arcs,
		stroke: "none",
		zIndex: zIndex + 1,
		visible,
		...interaction(arcHandlers),
	} as Partial<PathBatchItemsProps>);
	ribbonHandlers.refresh();
	arcHandlers.refresh();
	return [
		state.ribbons,
		state.arcs,
		...labelList(ctx, "names", names),
		...state.tooltip.overlay(ctx),
	];
}

/**
 * A chord diagram: flows between groups round a circle. Each group is an
 * arc as long as its total, and each pair with any flow is joined by a
 * ribbon as wide as the flow each way. Takes `source`/`target`/`value` like
 * `sankey`; draws in scene units. Ribbons and arcs are one path batch each.
 * See {@link chordLayout} and {@link chordRibbon} for the geometry alone.
 *
 * @example
 * ```ts
 * import { chord } from "@sophistry/charts";
 *
 * chord.create({
 * 	data: [{ from: "north", to: "south", n: 5 }],
 * 	source: "from", target: "to", value: "n", tooltip: true,
 * });
 * ```
 *
 * @see https://sophistry.dev/reference/charts/
 * @category Charts
 */
export const chord = defineComposite<ChordProps<AnyDatum, AnyDatum>>({
	name: "Chord",
	props: {
		data: { default: [], invalidates: Invalidate.UPDATE },
		source: { invalidates: Invalidate.UPDATE },
		target: { invalidates: Invalidate.UPDATE },
		value: { invalidates: Invalidate.UPDATE },
		nodes: { invalidates: Invalidate.UPDATE },
		nodeId: { invalidates: Invalidate.UPDATE },
		nodeLabel: { invalidates: Invalidate.UPDATE },
		center: { invalidates: Invalidate.UPDATE },
		radius: { invalidates: Invalidate.UPDATE },
		thickness: { invalidates: Invalidate.UPDATE },
		padAngle: { invalidates: Invalidate.UPDATE },
		startAngle: { invalidates: Invalidate.UPDATE },
		clockwise: { invalidates: Invalidate.UPDATE },
		directed: { invalidates: Invalidate.UPDATE },
		arrows: { invalidates: Invalidate.UPDATE },
		arrowSize: { invalidates: Invalidate.UPDATE },
		colors: { invalidates: Invalidate.UPDATE },
		linkColor: { invalidates: Invalidate.UPDATE },
		linkOpacity: { invalidates: Invalidate.UPDATE },
		labels: { invalidates: Invalidate.UPDATE },
		labelFontSize: { invalidates: Invalidate.UPDATE },
		progress: { default: 1, invalidates: Invalidate.UPDATE },
		stagger: { invalidates: Invalidate.UPDATE },
		tooltip: { invalidates: Invalidate.UPDATE },
		...visibilityDescriptor,
	},
	setup: (ctx) => {
		states.set(ctx.node, {
			tooltip: createOwnTooltip(),
			ribbons: pathBatch.create({ items: [] }),
			arcs: pathBatch.create({ items: [] }),
			ribbonItems: createItemCache<PathBatchItem>(),
			arcItems: createItemCache<PathBatchItem | undefined>(),
			groups: ctx.memo(resolveNodeList),
			flows: ctx.memo(flowsOf),
			layout: ctx.memo(
				(
					matrix: number[][],
					padAngle: number | undefined,
					startAngle: number | undefined,
					clockwise: boolean | undefined,
					directed: boolean | undefined,
				) => chordLayout(matrix, { padAngle, startAngle, clockwise, directed }),
			),
			chordRank: ctx.memo(
				(layout: ChordLayout, start: number, direction: number) => {
					const turnOf = (angle: number) =>
						((angle - start) * direction) / (Math.PI * 2);
					return ranks(
						layout.chords.map((c) =>
							Math.min(
								turnOf(c.source.startAngle),
								turnOf(c.target.startAngle),
							),
						),
					);
				},
			),
			drawnChords: [],
			drawnGroups: [],
		});
		return draw(ctx);
	},
	update: (_changed, ctx) => draw(ctx),
});
