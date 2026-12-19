import { derive, random, text, track } from "@sophistry/core";
import { CellGrid, Stage, Text, useTrackValue } from "@sophistry/solidjs";

/** "2,5": a cell's key in the picked set. */
const key = (row: number, column: number) => `${row},${column}`;

/**
 * Two dice's 36 outcomes as a `CellGrid` (tap or use the arrow keys and Enter to pick; the
 * outcomes that sum to 7 are lit), 60 seeded rolls shaded beside it (reload and the rolls are
 * the same), and a triangle of non-square cells with hidden cells, disabled cells and a label in
 * each cell.
 */
export function CellsDemo() {
	const picked = track<readonly string[]>([]);
	const count = useTrackValue(picked);
	const rng = random("playground dice");
	const rolls = rng.repeat(60, () => [rng.int(1, 6), rng.int(1, 6)] as const);
	const times = (row: number, column: number) =>
		rolls.filter(
			([first, second]) => first === column + 1 && second === 6 - row,
		).length;
	const most = Math.max(
		...Array.from({ length: 36 }, (_, k) => times(Math.floor(k / 6), k % 6)),
	);
	return (
		<>
			<Stage units={16}>
				<CellGrid
					rows={6}
					columns={6}
					center={{ x: -4, y: 0.4 }}
					label="Outcomes of two dice"
					lit={(row, column) => column + 1 + (6 - row) === 7}
					cellLabel={(row, column) =>
						`first die ${column + 1}, second die ${6 - row}`
					}
					selected={derive(
						picked,
						(keys) => (row: number, column: number) =>
							keys.includes(key(row, column)),
					)}
					onCell={(row, column) => {
						const k = key(row, column);
						const now = picked.peek();
						picked.set(
							now.includes(k) ? now.filter((x) => x !== k) : [...now, k],
						);
					}}
				/>
				<CellGrid
					rows={6}
					columns={6}
					center={{ x: 4, y: 0.4 }}
					fill={(row, column) =>
						`color-mix(in srgb, #4f7cff ${Math.round((100 * times(row, column)) / most)}%, transparent)`
					}
					cellLabel={(row, column) => `${times(row, column)} of 60 rolls`}
					label="Sixty seeded rolls"
				/>
				<Text text="pick outcomes" x={-4} y={-3.6} />
				<Text text="60 seeded rolls" x={4} y={-3.6} />
			</Stage>
			<Stage units={16}>
				<CellGrid
					rows={5}
					columns={5}
					cellWidth={1.6}
					cellHeight={0.8}
					center={{ x: 0, y: 0 }}
					label="Triangle of choices"
					visible={(row, column) => column <= row}
					enabled={(row, column) => (row + column) % 2 === 0}
					cellOpacity={(_row, column) => (column === 0 ? 0.7 : 1)}
					stroke="#888888"
					strokeWidth={0.04}
					cell={(row, column) =>
						text.create({ text: `${row},${column}`, fontSize: 0.4 })
					}
					cellLabel={(row, column) => `row ${row}, position ${column}`}
					onCell={() => {}}
				/>
			</Stage>
			<p class="text-sm text-muted">{count().length} picked</p>
		</>
	);
}
