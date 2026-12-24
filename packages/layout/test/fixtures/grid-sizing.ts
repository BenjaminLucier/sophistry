import type { Fixture } from "../fixture.ts";
import { node, repeat, words } from "../fixture.ts";

export const fixtures: Fixture[] = [
	{
		name: "content does not outgrow a fixed maximum track",
		root: node(
			{ display: "grid", gridTemplateColumns: [{ minmax: ["auto", 20] }, 30] },
			words([[49, 14]]),
			node({}),
		),
	},
	{
		name: "a definite size counts whole, whatever the minimum",
		root: node(
			{ display: "grid", height: 60 },
			node({ height: 100, minHeight: 20 }),
			node({ height: 10 }),
		),
	},
	{
		name: "a percentage minimum counts as zero while sizing tracks",
		root: node(
			{ display: "grid", height: 60 },
			node({ height: 60 }),
			words([[38, 9]], { minHeight: "25%" }),
		),
	},
	{
		name: "fractions shrink to fit the space available",
		available: { width: 400, height: 300 },
		root: node(
			{ display: "grid", gridTemplateColumns: [{ fr: 2 }, { fr: 2 }] },
			node({ width: 220, height: 10 }),
		),
	},
	{
		name: "a definite item spanning fractions widens them",
		root: node(
			{ display: "grid", gridTemplateColumns: [{ fr: 1 }, { fr: 1 }] },
			node({ width: 100, height: 10, gridColumn: { span: 2 } }),
			node({ margin: { left: 13 } }),
		),
	},
	{
		name: "content spanning min-content fractions fits",
		root: node(
			{
				display: "grid",
				gridTemplateColumns: [
					{ minmax: ["min-content", { fr: 1 }] },
					{ minmax: ["min-content", { fr: 3 }] },
				],
			},
			words([[80, 10]], { gridColumn: { span: 2 } }),
		),
	},
	{
		name: "a spanning item grows only the tracks nothing else limits",
		root: node(
			{ display: "grid" },
			node({ height: 10 }),
			words(repeat(2, 40, 10), { gridColumn: { span: 2 } }),
		),
	},
	{
		name: "a spanning item does not push fit-content past its limit",
		root: node(
			{ display: "grid", gridTemplateColumns: [60, { fitContent: 40 }] },
			words(
				[
					[36, 11],
					[21, 12],
					[49, 13],
				],
				{ gridColumn: { span: 2 } },
			),
		),
	},
	{
		name: "collapsed auto-fit tracks take no share of the free space",
		root: node(
			{
				display: "grid",
				width: 400,
				gridTemplateColumns: [{ repeat: "auto-fit", tracks: [60] }],
				justifyContent: "space-evenly",
			},
			node({ height: 10 }),
			node({ height: 10 }),
		),
	},
	{
		name: "space between with collapsed auto-fit tracks",
		root: node(
			{
				display: "grid",
				width: 400,
				gridTemplateColumns: [{ repeat: "auto-fit", tracks: [60] }],
				justifyContent: "space-between",
			},
			node({ height: 10 }),
			node({ height: 10 }),
		),
	},
	{
		name: "auto-fill counts against a nested grid's maximum width",
		root: node(
			{},
			node(
				{
					display: "grid",
					maxWidth: 150,
					gridTemplateColumns: [{ repeat: "auto-fill", tracks: [40] }],
				},
				...Array.from({ length: 4 }, () => node({ height: 10 })),
			),
		),
	},
	{
		name: "rows overflow a maximum height at their natural sizes",
		root: node(
			{ display: "grid", maxHeight: 40 },
			words([[55, 20]], { overflow: "hidden" }),
			words([[14, 18]]),
			words([[54, 16]]),
		),
	},
	{
		name: "an overflowing item with an auto margin starts at its area",
		root: node(
			{
				display: "grid",
				gridTemplateColumns: [40],
				justifyItems: "end",
				alignItems: "center",
			},
			node({ width: 60, height: 10, margin: { left: "auto" } }),
		),
	},
	{
		name: "an item with an aspect ratio fills its column",
		root: node(
			{
				display: "grid",
				width: 200,
				gridTemplateColumns: [{ fr: 1 }, { fr: 1 }],
			},
			node({ aspectRatio: 2 }),
			node({ aspectRatio: 1, maxHeight: 40 }),
		),
	},
];
