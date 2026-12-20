/**
 * Small multiples: one `chart` per category, laid out in a grid, sharing
 * scales, one colour scale and one legend.
 *
 * Each panel is a `chart` inside a plain `group` that provides the panel's
 * {@link ChartGroupScope} (its share keys and grid place); the panels and
 * the facet meet in one {@link ChartGroup}. The facet watches the group, so
 * a panel whose guide room or axis span changed lays the grid out again in
 * the same commit.
 */

import type { CompositeContext, ContextKey, SceneNode } from "@sophistry/core";
import { createContextKey, defineComposite, Invalidate } from "@sophistry/core";
import type {
	BandKey,
	Point,
	Range,
	RangeTransition,
} from "@sophistry/core/geometry";
import type { Channel } from "../data/channels.js";
import type {
	ChartAxisOptions,
	ChartColorOptions,
	ChartSizeLegendOptions,
	ChartXAxisOptions,
	ChartYAxisOptions,
} from "../frame/types.js";
import type { AnyDatum, LayersReveal } from "../props.js";
import { visibilityDescriptor } from "../props.js";
import { createChartGroup } from "./chart-group.js";
import { drawFacet } from "./facet-draw.js";
import type { FacetState } from "./facet-layout.js";
import { facetStates } from "./facet-layout.js";
import { createGroupGuides } from "./group-guides.js";

/**
 * How a {@link facet}'s panels share their axes, for both axes or per axis: `"shared"` panels
 * fit one range (numbers on the outer panels only), `"independent"` each fit their own; x may
 * be `"column"` (shared down each column) and y `"row"` (shared along each row). `size` sets
 * whether sized marks (`scatter`'s `size`) share one size scale; it is `"shared"` by default.
 *
 * @category Charts
 */
export type FacetScales =
	| "shared"
	| "independent"
	| {
			x?: "shared" | "independent" | "column";
			y?: "shared" | "independent" | "row";
			size?: "shared" | "independent";
	  };

/**
 * How a {@link facet} sizes its panels along an axis: `"fixed"` (equal, or by
 * `widths`/`heights`) or `"free"` (by the length of the panels' ranges). For both axes or per axis.
 *
 * @category Charts
 */
export type FacetSpace =
	"fixed" | "free" | { x?: "fixed" | "free"; y?: "fixed" | "free" };

/**
 * One panel of a {@link facet}, as its `panel` builder receives it.
 *
 * @category Charts
 */
export interface FacetPanel<T> {
	/** The rows of `data` in this panel. */
	readonly data: T[];
	/** The rows of `to` in this panel (empty when `to` has none here); undefined without `to`. */
	readonly to: T[] | undefined;
	/** The panel's `row` category, when faceting by rows. */
	readonly row: BandKey | undefined;
	/** The panel's `column` category, when faceting by columns. */
	readonly column: BandKey | undefined;
	/** Reading-order index (row-major). */
	readonly index: number;
}

/**
 * Props for {@link facet}.
 *
 * @category Charts
 */
export interface FacetProps<T> {
	/** The rows, split into panels by `row` and `column`. */
	data: readonly T[];
	/**
	 * A keyed transition's far end, split like `data` and handed to each panel as `panel.to`.
	 * @see https://sophistry.dev/tours/data-story/charts-that-change/
	 */
	to?: readonly T[];
	/** The category that picks a panel's grid row. */
	row?: Channel<T, BandKey>;
	/** The category that picks a panel's grid column. */
	column?: Channel<T, BandKey>;
	/** The row categories, in order. Defaults to the order first seen. */
	rows?: readonly BandKey[];
	/** The column categories, in order. Defaults to the order first seen. */
	columns?: readonly BandKey[];
	/**
	 * When faceting by one variable: panels per line, filling left to right, then top to bottom.
	 * Defaults to one line.
	 */
	wrap?: number;
	/** Width of the grid of plots (a right-hand legend fits inside; see `autosize`). */
	width: number;
	/** Height of the grid of plots. */
	height: number;
	/** Centre of the grid. Defaults to the origin. */
	center?: Point;
	/**
	 * How the panels share their axes; see {@link FacetScales}. Read once, at creation.
	 * @default "shared"
	 */
	scales?: FacetScales;
	/**
	 * Relative column widths, left to right: `[2, 1]` makes the first column twice as wide. Missing
	 * or non-positive entries count as 1. Defaults to equal columns.
	 */
	widths?: readonly number[];
	/** Relative row heights, top to bottom, as `widths`. */
	heights?: readonly number[];
	/**
	 * `"free"` sizes columns by their panels' x ranges and rows by their y ranges (or per axis), so
	 * one band or unit is equally long in every panel. Pair with `scales: { x: "column" }` for
	 * exact sizing. `widths`/`heights` win.
	 * @default "fixed"
	 */
	space?: FacetSpace;
	/**
	 * Space between neighbouring panels, beyond their titles and numbers. Defaults to 0.55 across,
	 * 0.25 down.
	 */
	gap?: number | { x?: number; y?: number };
	/**
	 * As `chart`'s `autosize`, over the whole grid: `"fit"` fits legend, colour bar and right-hand
	 * numbers inside `width`; `"contain"` fits everything inside `width × height`; `"pad"` makes
	 * the grid of plots exactly `width × height`.
	 * @default "fit"
	 */
	autosize?: "fit" | "pad" | "contain";
	/**
	 * Each panel's title, as a function of the panel, or `false` for none. Defaults to its category
	 * (`"row · column"`, or the column only when rows are titled in the margin).
	 */
	panelTitle?: ((panel: FacetPanel<T>) => string) | false;
	/**
	 * Font size of the panel and row titles.
	 * @default 0.3
	 */
	panelTitleFontSize?: number;
	/**
	 * When faceting by `row` (without `wrap`): write each row's category once in the right margin
	 * and the column categories above the top row only. `false` titles every panel `"row ·
	 * column"`.
	 * @default true
	 */
	marginTitles?: boolean;
	/** A row's title in the margin. Defaults to `String(row)`. */
	rowTitle?: (row: BandKey, index: number) => string;
	/** Fixed x range for every panel, or a `{ from, to, t }` transition. Omitted, fitted. */
	xRange?: Range | RangeTransition;
	/** Fixed y range for every panel. */
	yRange?: Range | RangeTransition;
	/** As `chart`'s `axis`, for every panel. */
	axis?: ChartAxisOptions;
	/** As `chart`'s `xAxis`, for every panel. */
	xAxis?: ChartXAxisOptions;
	/** As `chart`'s `yAxis`, for every panel. */
	yAxis?: ChartYAxisOptions;
	/** As `chart`'s `grid`, for every panel. */
	grid?: boolean | "x" | "y";
	gridColor?: string;
	/** As `chart`'s `clip`, for every panel. */
	clip?: boolean;
	/** As `chart`'s `reveal`, for every panel. */
	reveal?: LayersReveal;
	tip?: boolean;
	/** The shared colour scale: order, colours and legend names. */
	color?: ChartColorOptions;
	/**
	 * One legend for every panel: on the right (`true`, `"right"`) or in a row over the grid
	 * (`"top"`). `false` never draws one. On the right by default whenever a layer reports a
	 * series.
	 */
	legend?: boolean | "right" | "top";
	legendTitle?: string;
	legendFontSize?: number;
	/**
	 * Size keys shared by every panel, for layers sized by value (`scatter`'s `size`), placed with
	 * the legend as `chart`'s `sizeLegend`. Drawn only while the panels share a size scale. `false`
	 * hides them; an object sets title, values and format.
	 * @default true
	 */
	sizeLegend?: boolean | ChartSizeLegendOptions;
	/**
	 * One colour bar for every panel, from the first value-coloured layer.
	 * @default false
	 */
	colorbar?: boolean;
	colorbarLabel?: string;
	/** A title over the grid. */
	title?: string;
	titleFontSize?: number;
	/** One x-axis title, centred under the grid. */
	xLabel?: string;
	/** One y-axis title, centred left of the grid, reading upward. */
	yLabel?: string;
	axisLabelFontSize?: number;
	/**
	 * Reveal, 0..1: every panel draws its frame, then its data; the legend, size key and colour bar
	 * come last.
	 * @see https://sophistry.dev/tours/data-story/charts-that-change/
	 */
	progress?: number;
	/**
	 * Fraction of the data reveal spent staggering panels in reading order, 0..0.95.
	 * @default 0
	 */
	stagger?: number;
	zIndex?: number;
	visible?: boolean;
	/**
	 * Draws one panel's layers: called with the panel when it is
	 * made, and again when its rows change, returning the layer nodes (`scatter.create(...)`).
	 * A plain value prop: the bindings pass the function through untouched, so in Solid or React
	 * give it a function returning nodes made with the definitions' `create`.
	 */
	panel: (panel: FacetPanel<T>) => readonly SceneNode[];
}

/** Why the facet reruns: its group published something. */
const GROUP_LAYOUT: ContextKey<unknown> = createContextKey("facetGroup");

function setupFacet(ctx: CompositeContext<FacetProps<AnyDatum>>): SceneNode[] {
	const mode = (axis: "x" | "y") => {
		const scales = ctx.props.scales ?? "shared";
		return typeof scales === "string" ? scales : (scales[axis] ?? "shared");
	};
	// Read once: how the axes are shared is the grid's structure.
	const modes = { x: mode("x"), y: mode("y") };
	const group = createChartGroup();
	const state: FacetState = {
		group,
		guides: createGroupGuides(),
		modes,
		/**
		 * Whether an axis's inner panels leave out its numbers: shared along the line the
		 * panels stack in, so the outer panel's serve them all.
		 */
		stacked: {
			x: modes.x === "shared" || modes.x === "column",
			y: modes.y === "shared" || modes.y === "row",
		},
		panels: new Map(),
		rowTitles: [],
		split: null,
		ratios: {},
	};
	facetStates.set(ctx.node, state);
	ctx.onDispose(group.watch(() => ctx.invalidate(GROUP_LAYOUT)));
	ctx.onDispose(() => state.guides.dispose());
	return drawFacet(ctx, state);
}

/**
 * Small multiples: `data` split by `row` and/or `column`, one `chart` per panel whose layers
 * `panel(info)` builds. Panels share scales by default (see `scales`), one colour scale and one
 * legend, so they compare directly.
 *
 * @see https://sophistry.dev/tours/data-story/linked-views/
 * @category Charts
 */
export const facet = defineComposite<FacetProps<AnyDatum>>({
	name: "Facet",
	props: {
		data: { default: [], invalidates: Invalidate.UPDATE },
		to: { invalidates: Invalidate.UPDATE },
		row: { invalidates: Invalidate.UPDATE },
		column: { invalidates: Invalidate.UPDATE },
		rows: { invalidates: Invalidate.UPDATE },
		columns: { invalidates: Invalidate.UPDATE },
		wrap: { invalidates: Invalidate.UPDATE },
		width: { default: 8, invalidates: Invalidate.UPDATE },
		height: { default: 4, invalidates: Invalidate.UPDATE },
		center: { invalidates: Invalidate.UPDATE },
		scales: { invalidates: Invalidate.NONE },
		widths: { invalidates: Invalidate.UPDATE },
		heights: { invalidates: Invalidate.UPDATE },
		space: { invalidates: Invalidate.UPDATE },
		gap: { invalidates: Invalidate.UPDATE },
		autosize: { invalidates: Invalidate.UPDATE },
		panelTitle: { invalidates: Invalidate.UPDATE },
		panelTitleFontSize: { invalidates: Invalidate.UPDATE },
		marginTitles: { invalidates: Invalidate.UPDATE },
		rowTitle: { invalidates: Invalidate.UPDATE },
		xRange: { invalidates: Invalidate.UPDATE },
		yRange: { invalidates: Invalidate.UPDATE },
		axis: { invalidates: Invalidate.UPDATE },
		xAxis: { invalidates: Invalidate.UPDATE },
		yAxis: { invalidates: Invalidate.UPDATE },
		grid: { invalidates: Invalidate.UPDATE },
		gridColor: { invalidates: Invalidate.UPDATE },
		clip: { invalidates: Invalidate.UPDATE },
		reveal: { invalidates: Invalidate.UPDATE },
		tip: { invalidates: Invalidate.UPDATE },
		color: { invalidates: Invalidate.UPDATE },
		legend: { invalidates: Invalidate.UPDATE },
		legendTitle: { invalidates: Invalidate.UPDATE },
		legendFontSize: { invalidates: Invalidate.UPDATE },
		sizeLegend: { invalidates: Invalidate.UPDATE },
		colorbar: { invalidates: Invalidate.UPDATE },
		colorbarLabel: { invalidates: Invalidate.UPDATE },
		title: { invalidates: Invalidate.UPDATE },
		titleFontSize: { invalidates: Invalidate.UPDATE },
		xLabel: { invalidates: Invalidate.UPDATE },
		yLabel: { invalidates: Invalidate.UPDATE },
		axisLabelFontSize: { invalidates: Invalidate.UPDATE },
		progress: { invalidates: Invalidate.UPDATE },
		stagger: { invalidates: Invalidate.UPDATE },
		...visibilityDescriptor,
		panel: { invalidates: Invalidate.UPDATE },
	},
	setup: setupFacet,
	update: (_changed, ctx) =>
		drawFacet(ctx, facetStates.get(ctx.node) as FacetState),
});
