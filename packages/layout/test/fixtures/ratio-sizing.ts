/** Boxes whose aspect ratio meets percentages, limits, content and grid areas. */

import type { LayoutStyle } from "../../src/index.ts";
import { type Fixture, node, words } from "../fixture.ts";

const text = (style: LayoutStyle = {}) =>
	words(
		[
			[40, 12],
			[30, 12],
		],
		style,
	);

export const fixtures: Fixture[] = [
	{
		name: "percentage heights resolve against the ratio's height, not the content's",
		root: node(
			{ width: 200, alignItems: "flex-start", columnGap: 10 },
			node(
				{ width: 60, aspectRatio: 2 },
				node({ width: 10, height: "50%" }),
				node({ width: 10, height: 80 }),
			),
			node(
				{ width: 60, aspectRatio: 1, flexDirection: "column" },
				node({ height: "50%" }),
				text({ maxHeight: "25%" }),
			),
		),
	},
	{
		name: "a ratio starts from a size that covers the padding and border",
		root: node(
			{ flexDirection: "column", alignItems: "flex-start", rowGap: 5 },
			node({ width: 10, aspectRatio: 2, padding: { left: 20, right: 20 } }),
			node({ height: 10, aspectRatio: 2, padding: { top: 16, bottom: 8 } }),
			node({ height: 6, aspectRatio: 0.5, border: { top: 8, bottom: 8 } }),
		),
	},
	{
		name: "an absolute box with both sizes and a ratio is as wide as its content",
		root: node(
			{ width: 200, height: 100 },
			text({ position: "absolute", width: 10, height: 20, aspectRatio: 1 }),
			text({
				position: "absolute",
				width: 10,
				height: 20,
				aspectRatio: 1,
				minWidth: 0,
			}),
		),
	},
	{
		name: "a column item shrinks no further than the height its ratio gives",
		root: node(
			{ width: 100, height: 60, flexDirection: "column" },
			text({ aspectRatio: 1, height: 200, alignSelf: "flex-start" }),
			node({ height: 100 }),
		),
	},
	{
		name: "a maximum height leaves an absolute ratio box as wide as its content",
		root: node(
			{ height: 60, alignItems: "flex-start" },
			text({
				position: "absolute",
				top: 0,
				bottom: 0,
				aspectRatio: 1,
				maxHeight: 20,
			}),
		),
	},
	{
		name: "a ratio item's width follows its row where it does not fill the column",
		root: node(
			{
				width: 300,
				display: "grid",
				gridTemplateColumns: [100, 100],
				gridTemplateRows: [40, "auto"],
				justifyItems: "start",
			},
			node({ aspectRatio: 2 }),
			node({ aspectRatio: 1, justifySelf: "end" }),
			node({ aspectRatio: 0.5, justifySelf: "center" }),
			node({ height: 60 }),
		),
	},
	{
		name: "percentage heights of ratio items size automatic columns",
		root: node(
			{
				width: 300,
				display: "grid",
				gridTemplateColumns: ["max-content", { fr: 1 }],
				gridTemplateRows: [80],
			},
			node({ aspectRatio: 1.5, height: "50%" }),
			node({ height: 10 }),
		),
	},
	{
		name: "explicit stretching on both axes overrides a grid item's ratio",
		root: node(
			{
				width: 200,
				display: "grid",
				gridTemplateColumns: [100, 100],
				gridTemplateRows: [30],
			},
			node({ aspectRatio: 2, alignSelf: "stretch" }),
			node({ aspectRatio: 2, alignSelf: "stretch", justifySelf: "stretch" }),
		),
	},
	{
		name: "rows of a ratio grid share the ratio's height",
		root: node(
			{ width: 400, alignItems: "flex-start", columnGap: 10 },
			node(
				{
					width: 80,
					aspectRatio: 1,
					display: "grid",
					gridTemplateRows: ["25%", { fr: 1 }, { fr: 2 }],
				},
				node({}),
				node({}),
				node({ height: 90 }),
			),
			node(
				{
					width: 80,
					aspectRatio: 1,
					display: "grid",
					gridAutoFlow: "column",
					gridTemplateRows: [{ repeat: "auto-fill", tracks: [20] }],
				},
				...Array.from({ length: 6 }, () => node({ width: 10 })),
			),
		),
	},
	{
		name: "a percentage row gap takes its share of a maximum height",
		root: node(
			{
				width: 100,
				maxHeight: 60,
				display: "grid",
				rowGap: "20%",
				gridAutoRows: [{ minmax: [10, 40] }],
			},
			node({}),
			node({}),
		),
	},
	{
		name: "fractions that sum below one leave room free",
		root: node(
			{
				width: 200,
				height: 100,
				display: "grid",
				gridTemplateColumns: [{ fr: 0.25 }, { fr: 0.5 }],
				gridTemplateRows: [{ fr: 0.5 }],
			},
			node({}),
			node({}),
		),
	},
	{
		name: "a ratio item that does not fill its row keeps rows above a maximum",
		root: node(
			{ width: 100, maxHeight: 60, display: "grid" },
			node({ aspectRatio: 1, overflow: "hidden", alignSelf: "center" }),
		),
	},
];
