/**
 * Dense grid placement against its definition: every item goes to the first
 * hole, in row order, that takes it.
 */

import { describe, expect, it } from "vitest";
import { random } from "../../core/src/geometry/random.js";
import { computeLayout } from "../src/index.js";

const TRACK = 10;

describe("dense grid placement", () => {
	it("puts each item in the first hole that takes it (seeded)", () => {
		for (let seed = 1; seed <= 60; seed++) {
			const rng = random(seed);
			const columns = rng.int(1, 6);
			const items = Array.from({ length: rng.int(1, 40) }, () => {
				const width = rng.int(1, columns);
				return {
					width,
					height: rng.int(1, 3),
					column: rng.chance(0.2) ? rng.int(0, columns - width) : undefined,
				};
			});
			const layout = computeLayout(
				{
					style: {
						display: "grid",
						gridTemplateColumns: Array.from({ length: columns }, () => TRACK),
						gridAutoRows: [TRACK],
						gridAutoFlow: "row dense",
					},
					children: items.map((item) => ({
						style: {
							gridRow: { span: item.height },
							gridColumn:
								item.column === undefined
									? { span: item.width }
									: { start: item.column + 1, span: item.width },
						},
					})),
				},
				{ width: 1000, height: 1000 },
			);

			const taken = new Set<string>();
			const placed = items.map((item) => {
				for (let row = 0; ; row++) {
					const from = item.column ?? 0;
					const last = item.column ?? columns - item.width;
					for (let column = from; column <= last; column++) {
						const cells: string[] = [];
						for (let r = 0; r < item.height; r++)
							for (let c = 0; c < item.width; c++)
								cells.push(`${row + r},${column + c}`);
						if (cells.some((cell) => taken.has(cell))) continue;
						for (const cell of cells) taken.add(cell);
						return { x: column * TRACK, y: row * TRACK };
					}
				}
			});
			expect(layout.children.map(({ x, y }) => ({ x, y }))).toEqual(placed);
		}
	});
});
