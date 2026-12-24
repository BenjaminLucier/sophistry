import type { Fixture } from "../fixture.ts";
import { node, repeat, words } from "../fixture.ts";

export const fixtures: Fixture[] = [
	{
		name: "auto margins center a sized box between its insets",
		root: node(
			{ width: 200, height: 100 },
			node({
				position: "absolute",
				top: 0,
				right: 0,
				bottom: 0,
				left: 0,
				width: 60,
				height: 40,
				margin: { top: "auto", right: "auto", bottom: "auto", left: "auto" },
			}),
		),
	},
	{
		name: "one auto margin takes the free space",
		root: node(
			{ width: 200, height: 100 },
			node({
				position: "absolute",
				top: 10,
				bottom: 10,
				left: 20,
				right: 30,
				width: 60,
				height: 40,
				margin: { top: "auto", bottom: 5, left: "auto", right: 5 },
			}),
		),
	},
	{
		name: "auto margins of an overflowing box",
		root: node(
			{ width: 100, height: 50 },
			node({
				position: "absolute",
				top: 0,
				bottom: 0,
				left: 0,
				right: 0,
				width: 160,
				height: 90,
				margin: { top: "auto", right: "auto", bottom: "auto", left: "auto" },
			}),
		),
	},
	{
		name: "the static position leaves less room to fit in",
		root: node(
			{ width: 90, padding: { left: 30 } },
			words(repeat(4, 20, 10), { position: "absolute" }),
		),
	},
	{
		name: "a centered static position fits around its center",
		root: node(
			{ width: 90, padding: { left: 30 }, justifyContent: "center" },
			words(repeat(4, 20, 10), { position: "absolute" }),
		),
	},
	{
		name: "insets with an aspect ratio stretch the width only",
		root: node(
			{ width: 200, height: 200 },
			node({
				position: "absolute",
				top: 10,
				right: 10,
				bottom: 10,
				left: 10,
				aspectRatio: 2,
			}),
		),
	},
	{
		name: "a maximum width wraps the content it holds",
		root: node(
			{ width: 200, height: 100 },
			words(repeat(4, 20, 10), { position: "absolute", maxWidth: 40 }),
		),
	},
	{
		name: "an absolute grid child justifies itself",
		root: node(
			{ display: "grid", width: 100, height: 50 },
			node({
				position: "absolute",
				width: 20,
				height: 10,
				justifySelf: "center",
			}),
			node({ position: "absolute", width: 20, height: 10, justifySelf: "end" }),
		),
	},
];
