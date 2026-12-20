/**
 * The chart gallery: every chart example, grouped by the kind of chart it is. A chart's page
 * lives at /charts/<slug>/, where the slug is its file name in kebab case.
 */
import { type ExampleEntry, getExample } from "./examples";

export interface ChartGroup {
	slug: string;
	title: string;
	blurb: string;
	/** Example names in `src/examples/plotting/`, in display order. */
	ids: readonly string[];
}

export const CHART_GROUPS: readonly ChartGroup[] = [
	{
		slug: "function-graphs",
		title: "Function graphs and calculus",
		blurb:
			"Axes, function and polar graphs, areas, tangents and vector fields.",
		ids: [
			"SinAndCosFunctionPlot",
			"LogScaleAxes",
			"PolarRose",
			"AreaUnderCurve",
			"SecantToTangent",
			"GaussianContours",
			"DraggableTangent",
			"CurveLabels",
			"PiecewiseHolesAndJumps",
			"VectorFieldPendulum",
		],
	},
	{
		slug: "bars-and-parts",
		title: "Bars, pies and part-to-whole",
		blurb:
			"Bar, histogram, waterfall, funnel, waffle, mosaic, pie and gauge charts.",
		ids: [
			"BarChartReveal",
			"HorizontalBars",
			"GroupedAndStackedBars",
			"StackedBarLabels",
			"DivergingBars",
			"HistogramBins",
			"WaterfallSteps",
			"BulletChart",
			"FunnelStages",
			"Waffle",
			"MosaicShares",
			"PieAndRadar",
			"Gauge",
			"VennOverlap",
		],
	},
	{
		slug: "lines-and-areas",
		title: "Lines, areas and time series",
		blurb:
			"Line and area charts, time axes, stacks, streamgraphs and candlesticks.",
		ids: [
			"ChartAutoFit",
			"LineCurves",
			"SeriesLegend",
			"TimeSeries",
			"AnnotatedSeries",
			"SweepReveal",
			"DualAxis",
			"StackedAreas",
			"Streamgraph",
			"CandlestickPrices",
		],
	},
	{
		slug: "scatter-and-distributions",
		title: "Scatter and distributions",
		blurb:
			"Scatter plots, fits, strip and swarm plots, boxes, violins and densities.",
		ids: [
			"ScatterWithErrorBars",
			"BinomialNormalMean",
			"RunningAverage",
			"RegressionBand",
			"RobustLoess",
			"StripAndSwarm",
			"BoxAndViolin",
			"GroupedBoxes",
			"DensityAndRug",
			"Ridgeline",
			"ParallelCoordinates",
		],
	},
	{
		slug: "facets-and-linked-views",
		title: "Facets and linked views",
		blurb:
			"Small multiples, pair and joint plots, and brushes that drive other charts.",
		ids: [
			"FacetGrid",
			"FacetRowCol",
			"FacetGridScales",
			"FacetFreeSpace",
			"PairPlotMatrix",
			"JointDensity",
			"LinkedBrush",
			"BoxBrush",
			"CategoryBrush",
			"SharedCursor",
		],
	},
	{
		slug: "heatmaps-and-contours",
		title: "Heatmaps and contours",
		blurb:
			"Gridded and scattered fields as colour, iso-lines and colour norms.",
		ids: [
			"HeatmapAnnotated",
			"HeatmapContours",
			"ClusteredHeatmap",
			"ColorNorms",
			"TriangulatedField",
		],
	},
	{
		slug: "hierarchies-and-networks",
		title: "Hierarchies, networks and flows",
		blurb:
			"Treemaps, sunbursts, trees, network layouts, Sankey and chord diagrams.",
		ids: [
			"Treemap",
			"Sunburst",
			"TreeDendrogram",
			"RadialTree",
			"TreemapTransition",
			"TreemapResquarify",
			"SunburstDrillDown",
			"TreeTransition",
			"ProbabilityTree",
			"NetworkLayouts",
			"CustomNetworkNodes",
			"Sankey",
			"ChordDiagram",
			"DirectedChord",
		],
	},
	{
		slug: "chart-transitions",
		title: "Chart transitions",
		blurb:
			"Data that morphs, keyed updates, rescaling axes, sorting, races and streams.",
		ids: [
			"BarChartMorph",
			"LineMorph",
			"StackMorph",
			"BarsToScatter",
			"AxisRescale",
			"KeyedScatter",
			"KeyedBubbles",
			"KeyedBeeswarm",
			"KeyedBoxes",
			"KeyedPie",
			"RadarAxes",
			"SortedBars",
			"BarChartRace",
			"AnimatedScatterTrails",
			"StreamingSeries",
		],
	},
];

export interface Chart {
	slug: string;
	group: ChartGroup;
	example: ExampleEntry;
}

/** "GroupedAndStackedBars" -> "grouped-and-stacked-bars". */
export const chartSlug = (id: string) =>
	id
		.replace(/([a-z0-9])([A-Z])/g, "$1-$2")
		.replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
		.toLowerCase();

/** Every chart, in gallery order. */
export const CHARTS: readonly Chart[] = CHART_GROUPS.flatMap((group) =>
	group.ids.map((id) => ({
		slug: chartSlug(id),
		group,
		example: getExample(`plotting/${id}`),
	})),
);
