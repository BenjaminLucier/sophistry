import type { Fixture } from "../fixture.ts";
import { node, repeat, words } from "../fixture.ts";

/** Sizes that depend on whether another size is definite. */
export const fixtures: Fixture[] = [
	{
		name: "percentage height of an auto-height row is not stretched",
		root: node(
			{},
			node({ height: "50%", width: 20 }),
			words([[40, 18]], { height: "25%" }),
			node({ height: 60, width: 20 }),
		),
	},
	{
		name: "percentage height inside an unstretched item behaves as auto",
		root: node(
			{ alignItems: "flex-start" },
			node({}, words([[57, 18]], { height: "25%" })),
			node({}, words([[52, 16]], { maxHeight: "25%" })),
			node({ height: 60, width: 10 }),
		),
	},
	{
		name: "percentage height inside an auto-height column item behaves as auto",
		root: node(
			{ flexDirection: "column" },
			node({}, words([[45, 10]], { height: "50%" })),
			node({ flexBasis: 40 }, node({ height: "50%" })),
		),
	},
	{
		name: "percentage row gap in an auto-height column is zero",
		root: node(
			{},
			node(
				{ flexDirection: "column", rowGap: "20%", alignSelf: "flex-start" },
				node({ height: 20 }),
				node({ height: 80 }),
			),
		),
	},
	{
		name: "percentage basis of an indefinite column is the content",
		root: node(
			{ flexDirection: "column" },
			words([[31, 10]], { height: 60, flexBasis: "50%" }),
			node({ height: 60, flexBasis: "100%" }),
		),
	},
	{
		name: "basis caps the intrinsic width of an item that cannot grow",
		root: node(
			{},
			words(repeat(4, 20, 10), { flexBasis: 50 }),
			node({ width: 120, flexBasis: 40 }),
			words(repeat(4, 20, 10), { flexBasis: 50, flexGrow: 1 }),
		),
	},
	{
		name: "basis is the least intrinsic width of an item that cannot shrink",
		root: node(
			{},
			node({ flexBasis: 100, flexShrink: 0 }),
			words(repeat(2, 20, 10), { flexBasis: 60, flexShrink: 0 }),
		),
	},
	{
		name: "wrapping row uses base sizes for its widest layout",
		root: node(
			{ flexWrap: "wrap" },
			node({ width: 100, height: 10, flexBasis: 60 }),
			node({ width: 20, height: 10 }),
		),
	},
	{
		name: "content is as tall as it is at its maximum width",
		root: node(
			{ flexDirection: "column", alignItems: "flex-start" },
			words(
				[
					[11, 8],
					[39, 6],
					[58, 7],
				],
				{ maxWidth: 20 },
			),
			words(repeat(3, 40, 10), { width: 120, maxWidth: 60 }),
			words(repeat(3, 40, 10), { minWidth: 120 }),
		),
	},
	{
		name: "negative margins never make a container negative",
		root: node(
			{},
			node({ flexDirection: "column" }, node({ margin: { bottom: -9 } })),
			node({}, node({ margin: { left: -4 } })),
		),
	},
	{
		name: "space around falls back to the start edge of a reversed row",
		root: node(
			{ width: 100 },
			node(
				{
					width: 100,
					flexDirection: "row-reverse",
					justifyContent: "space-around",
				},
				node({ width: 140, height: 10, flexShrink: 0 }),
			),
		),
	},
	{
		name: "space evenly falls back to the start edge of reversed lines",
		root: node(
			{ height: 20, flexWrap: "wrap-reverse", alignContent: "space-evenly" },
			node({ width: 30, height: 50 }),
		),
	},
	{
		name: "wrapping column with percentage heights is as wide as its lines",
		root: node(
			{ height: 100, flexDirection: "column", flexWrap: "wrap" },
			node({ height: "60%", width: 40 }),
			node({ height: "60%", width: 30 }),
			node({ flexBasis: 60, width: 20 }),
		),
	},
	{
		name: "wrapping column stretched to a definite height",
		root: node(
			{ height: 40 },
			node(
				{ flexDirection: "column", flexWrap: "wrap" },
				node({ width: 20, height: 30 }),
				node({ width: 30, height: 30 }),
			),
		),
	},
	{
		name: "percentage minimum of an indefinite height turns off the automatic one",
		root: node(
			{ maxHeight: 60, flexDirection: "column" },
			words([[43, 40]], { minHeight: "50%" }),
			node({ height: 40, width: 10, flexShrink: 0 }),
		),
	},
];
