/** `alignSelf` and `justifySelf` of absolute boxes between two set insets. */

import type { LayoutStyle } from "../../src/index.ts";
import { type Fixture, type FixtureNode, node, words } from "../fixture.ts";

const insets: LayoutStyle = {
	position: "absolute",
	left: 20,
	right: 40,
	top: 10,
	bottom: 30,
};

const text = (style: LayoutStyle): FixtureNode =>
	words(
		[
			[30, 10],
			[20, 10],
		],
		{ ...insets, ...style },
	);

/** One absolute child per style, in containers of 200 by 100. */
const each = (
	name: string,
	styles: LayoutStyle[],
	container: LayoutStyle = {},
): Fixture => ({
	name,
	root: node(
		{ flexDirection: "column" },
		...styles.map((style) =>
			node({ width: 200, height: 100, ...container }, text(style)),
		),
	),
});

const JUSTIFY = ["start", "center", "end", "stretch"] as const;
const ALIGN = ["flex-start", "center", "flex-end", "stretch"] as const;

export const fixtures: Fixture[] = [
	each(
		"an aligned box takes its content's size",
		JUSTIFY.flatMap((justifySelf) =>
			ALIGN.map((alignSelf) => ({ justifySelf, alignSelf })),
		),
	),
	each(
		"a box with sizes aligns between its insets",
		JUSTIFY.map((justifySelf, i) => ({
			justifySelf,
			alignSelf: ALIGN[i],
			width: 100,
			height: 20,
		})),
	),
	each(
		"the start and end sides ignore reversed directions",
		[
			{ justifySelf: "start", alignSelf: "flex-start" },
			{ justifySelf: "end", alignSelf: "flex-end" },
		],
		{ flexDirection: "row-reverse", flexWrap: "wrap-reverse" },
	),
	each("the container's own alignment does not reach the box", [{}], {
		alignItems: "center",
		justifyContent: "center",
	}),
	each(
		"a grid container's alignment does not reach the box",
		[{}, { justifySelf: "center", alignSelf: "center" }],
		{ display: "grid", alignItems: "flex-end", justifyItems: "end" },
	),
	each(
		"margins count towards the aligned box",
		JUSTIFY.map((justifySelf, i) => ({
			justifySelf,
			alignSelf: ALIGN[i],
			margin: { left: 5, right: 7, top: 3, bottom: 4 },
		})),
	),
	each("auto margins win over the alignment", [
		{ justifySelf: "end", width: 100, margin: { left: "auto", right: "auto" } },
		{ justifySelf: "start", margin: { left: "auto" } },
		{ alignSelf: "flex-end", margin: { bottom: "auto" } },
		{ justifySelf: "stretch", margin: { left: "auto" } },
	]),
	each(
		"a box larger than its area shifts to stay in the container",
		JUSTIFY.flatMap((justifySelf, i) =>
			[170, 190, 300].map((width) => ({
				justifySelf,
				alignSelf: ALIGN[i],
				width,
				height: width / 2,
			})),
		),
	),
	each(
		"a box larger than its area may run past the end of a clipped container",
		JUSTIFY.flatMap((justifySelf, i) =>
			[170, 300].map((width) => ({
				justifySelf,
				alignSelf: ALIGN[i],
				width,
				height: width / 2,
			})),
		),
		{ overflow: "hidden" },
	),
	each(
		"insets outside the container widen the room for a large box",
		JUSTIFY.map((justifySelf) => ({
			justifySelf,
			left: -30,
			right: 20,
			width: 300,
		})),
	),
	each("an alignment without two insets on its axis has no effect", [
		{
			justifySelf: "center",
			alignSelf: "center",
			right: undefined,
			bottom: undefined,
		},
		{
			justifySelf: "center",
			alignSelf: "center",
			left: undefined,
			top: undefined,
		},
	]),
	each("a ratio follows the axis that stretches", [
		{ aspectRatio: 2 },
		{ aspectRatio: 2, justifySelf: "center" },
		{ aspectRatio: 2, alignSelf: "center" },
		{ aspectRatio: 2, justifySelf: "center", alignSelf: "center" },
		{ aspectRatio: 2, alignSelf: "stretch" },
		{ aspectRatio: 2, justifySelf: "center", alignSelf: "stretch" },
		{ aspectRatio: 2, justifySelf: "stretch", alignSelf: "stretch" },
	]),
	each("a stretched width keeps the ratio within height limits", [
		{ aspectRatio: 1, minHeight: 150 },
		{ aspectRatio: 1, maxHeight: 60 },
	]),
];
