import type { Fixture } from "../fixture.ts";
import { node, repeat, words } from "../fixture.ts";

export const fixtures: Fixture[] = [
	{
		name: "container without sizes takes its height from its width",
		root: node({}, node({ aspectRatio: 1 }, node({ width: 80 }))),
	},
	{
		name: "grid container takes its height from its width",
		root: node(
			{ alignItems: "flex-start" },
			node({ display: "grid", width: 80, aspectRatio: 2 }, node({})),
		),
	},
	{
		name: "content taller than the ratio wins",
		root: node(
			{ alignItems: "flex-start" },
			words([[10, 30]], { aspectRatio: 1 }),
			words(repeat(3, 20, 10), { width: 20, aspectRatio: 1 }),
		),
	},
	{
		name: "content wider than the ratio wins",
		root: node(
			{ alignItems: "flex-start" },
			words([[56, 7]], { height: 10, aspectRatio: 1 }),
		),
	},
	{
		name: "hidden overflow turns off the content minimum",
		root: node(
			{ alignItems: "flex-start" },
			words([[10, 30]], { width: 10, aspectRatio: 1, overflow: "hidden" }),
		),
	},
	{
		name: "a maximum height limits the width through the ratio",
		root: node(
			{ alignItems: "flex-start" },
			words(repeat(3, 20, 10), { maxHeight: 100, aspectRatio: 0.5 }),
			node({ height: 40, maxWidth: 30, aspectRatio: 2 }),
		),
	},
	{
		name: "an auto height stretches past the ratio",
		root: node(
			{},
			node({ width: 40, aspectRatio: 0.5 }),
			node({ height: 150, width: 10 }),
		),
	},
	{
		name: "a stretched height decides the width",
		root: node(
			{ height: 60 },
			node({ aspectRatio: 2 }),
			node({ flexBasis: 20 }),
		),
	},
	{
		name: "a shrunk width decides the height",
		root: node(
			{ width: 100, alignItems: "flex-start" },
			node({ width: 150, aspectRatio: 2 }),
			node({ width: 50, flexShrink: 1, height: 10 }),
		),
	},
	{
		name: "an item keeps the width its height gives it",
		root: node(
			{ width: 50 },
			node({ height: 100, aspectRatio: 2 }),
			node({ width: 20, height: 10 }),
		),
	},
	{
		name: "column items are as tall as the ratio makes them",
		root: node(
			{ flexDirection: "column", alignItems: "center" },
			words([[34, 17]], { aspectRatio: 0.5 }),
			node({ width: 60, height: 5 }),
		),
	},
];
