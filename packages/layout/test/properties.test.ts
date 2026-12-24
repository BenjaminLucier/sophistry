/** Properties every layout has, over seeded random trees. */

import { describe, expect, it } from "vitest";
import { type Random, random } from "../../core/src/geometry/random.js";
import type {
	Dimension,
	GridPlacement,
	LayoutBox,
	LayoutNode,
	LayoutStyle,
	TrackSize,
} from "../src/index.ts";
import { computeLayout } from "../src/index.ts";
import { measureWords } from "./measure.ts";

const available = { width: 400, height: 300 };

function randomTree(rng: Random, depth: number): LayoutNode {
	const pick = <T>(...items: T[]) => rng.pick(items) as T;
	const some = <T>(p: number, make: () => T) =>
		rng.chance(p) ? make() : undefined;
	const size = (): Dimension => pick<Dimension>(0, 20, 60, 150, "25%", "150%");
	const small = () => pick<number | `${number}%`>(0, 3, 12, "5%");
	const track = (): TrackSize =>
		pick<TrackSize>(
			40,
			"20%",
			"auto",
			"min-content",
			{ fr: 1 },
			{ fr: 0.5 },
			{ minmax: ["auto", { fr: 2 }] },
			{ minmax: [20, "max-content"] },
			{ fitContent: 50 },
		);
	const style: LayoutStyle = {
		width: some(0.3, size),
		height: some(0.3, size),
		minWidth: some(0.1, size),
		maxWidth: some(0.1, size),
		minHeight: some(0.1, size),
		maxHeight: some(0.1, size),
		aspectRatio: some(0.1, () => pick(0.5, 1, 2)),
		margin: some(0.2, () => ({ left: pick<Dimension>(4, "auto"), top: 3 })),
		padding: some(0.2, () => ({ left: small(), bottom: small() })),
		position: some(0.1, () => "absolute" as const),
		left: some(0.1, () => 5),
		right: some(0.1, () => 5),
		display: rng.chance(0.4) ? "grid" : "flex",
		flexDirection: pick("row", "row-reverse", "column", "column-reverse"),
		flexWrap: pick("nowrap", "nowrap", "wrap", "wrap-reverse"),
		justifyContent: some(0.4, () =>
			pick("center", "flex-end", "space-between", "space-around"),
		),
		alignItems: some(0.4, () => pick("center", "flex-end", "flex-start")),
		alignContent: some(0.2, () => pick("center", "space-evenly")),
		rowGap: some(0.3, small),
		columnGap: some(0.3, small),
		flexGrow: pick(0, 0, 0.3, 1),
		flexShrink: pick(0, 1, 1),
		flexBasis: some(0.2, size),
		gridTemplateColumns: some(0.7, () => rng.repeat(rng.int(0, 3), track)),
		gridTemplateRows: some(0.4, () => rng.repeat(rng.int(0, 3), track)),
		gridAutoFlow: pick("row", "column", "row dense", "column dense"),
		gridColumn: some(0.2, () =>
			pick<GridPlacement>(-2, 3, { span: 2 }, { start: 1, end: -1 }),
		),
		gridRow: some(0.2, () => pick<GridPlacement>(-1, 2, { span: 2 })),
	};
	if (depth === 0 || rng.chance(0.3)) {
		const words = rng.repeat(rng.int(0, 5), (): [number, number] => [
			rng.int(5, 60),
			rng.int(5, 20),
		]);
		return { style, measure: measureWords(words) };
	}
	return {
		style,
		children: rng.repeat(rng.int(0, 4), () => randomTree(rng, depth - 1)),
	};
}

const boxes = (box: LayoutBox): LayoutBox[] => [
	box,
	...box.children.flatMap(boxes),
];
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe("layout properties", () => {
	it("gives every node a finite place and a non-negative size", () => {
		const rng = random(1);
		for (let i = 0; i < 1500; i++) {
			const tree = randomTree(rng, 3);
			for (const box of boxes(computeLayout(tree, available))) {
				const values = [box.x, box.y, box.width, box.height];
				if (!values.every(Number.isFinite) || box.width < 0 || box.height < 0) {
					expect.fail(`tree ${i}: ${values} in ${JSON.stringify(tree)}`);
				}
			}
		}
	});

	it("depends on the tree alone, not on earlier layouts", () => {
		const rng = random(2);
		for (let i = 0; i < 300; i++) {
			const tree = randomTree(rng, 3);
			const before = JSON.stringify(tree);
			const first = computeLayout(tree, available);
			computeLayout(tree, { width: 90, height: 40 });
			expect(computeLayout(tree, available)).toEqual(first);
			expect(JSON.stringify(tree)).toBe(before);
		}
	});

	it("shares all the free space of a line among growing items", () => {
		const rng = random(3);
		for (let i = 0; i < 500; i++) {
			const row = rng.chance(0.5);
			const gap = rng.int(0, 10);
			const count = rng.int(1, 6);
			const layout = computeLayout(
				{
					style: {
						width: 400,
						height: 400,
						flexDirection: row ? "row" : "column",
						columnGap: gap,
						rowGap: gap,
					},
					children: rng.repeat(count, () => ({
						style: {
							flexGrow: rng.uniform(1, 3),
							flexBasis: rng.int(0, 40),
							margin: { left: rng.int(0, 5), top: rng.int(0, 5) },
						},
					})),
				},
				available,
			);
			const used = layout.children.map((box) =>
				row ? box.width + box.margin.left : box.height + box.margin.top,
			);
			expect(sum(used) + gap * (count - 1)).toBeCloseTo(400, 6);
		}
	});

	it("shrinks a line to fit unless every item is at its minimum", () => {
		const rng = random(4);
		for (let i = 0; i < 500; i++) {
			const minimums = rng.repeat(rng.int(1, 6), () => rng.int(0, 80));
			const layout = computeLayout(
				{
					style: { width: 200 },
					children: minimums.map((minWidth) => ({
						style: { flexBasis: 220, minWidth, flexShrink: rng.uniform(1, 3) },
					})),
				},
				available,
			);
			const widths = layout.children.map((box) => box.width);
			expect(sum(widths)).toBeCloseTo(Math.max(200, sum(minimums)), 6);
			widths.forEach((width, k) => {
				expect(width).toBeGreaterThanOrEqual((minimums[k] as number) - 1e-6);
			});
		}
	});

	it("fills a grid's width with its fractions", () => {
		const rng = random(5);
		for (let i = 0; i < 500; i++) {
			const gap = rng.int(0, 10);
			const tracks = rng.repeat(rng.int(1, 6), () => ({
				fr: rng.uniform(1, 4),
			}));
			const layout = computeLayout(
				{
					style: {
						display: "grid",
						width: 400,
						columnGap: gap,
						gridTemplateColumns: tracks,
					},
					children: tracks.map(() => ({})),
				},
				available,
			);
			const widths = layout.children.map((box) => box.width);
			expect(sum(widths) + gap * (tracks.length - 1)).toBeCloseTo(400, 6);
		}
	});
});
