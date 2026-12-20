import { Chart, StackPlot } from "@sophistry/charts/solid";
import { derive, hold, sequence, track, valueTo } from "@sophistry/core";
import { Stage, Text, usePlayer } from "@sophistry/solidjs";
import { onSettled } from "solid-js";

export const meta = {
	title: "Power mix morphing between years",
	description:
		"The weekly mix as a stacked area, and one blend track morphs the 2020 data into the 2030 data.",
};

const SOURCES = ["coal", "gas", "wind", "solar", "hydrogen"];

const mix2020: Record<string, (week: number) => number> = {
	coal: (w) => 12 - 0.25 * w + Math.sin(w),
	gas: (w) => 9 + 2 * Math.sin(w / 3),
	wind: (w) => 5 + 2.5 * Math.sin(w / 4 + 1),
	solar: (w) => 1 + 0.2 * w,
};
const mix2030: Record<string, (week: number) => number> = {
	gas: (w) => 6 + 1.5 * Math.sin(w / 3),
	wind: (w) => 10 + 3 * Math.sin(w / 4 + 1),
	solar: (w) => 5 + 0.3 * w,
	hydrogen: (w) => 2 + 0.1 * w,
};
const rowsOf = (mix: Record<string, (week: number) => number>) =>
	Object.entries(mix).flatMap(([source, gw]) =>
		Array.from({ length: 26 }, (_, week) => ({ source, week, gw: gw(week) })),
	);

const from2020 = rowsOf(mix2020);
const to2030 = rowsOf(mix2030);

export default function PowerMixMorph() {
	const { play, signal } = usePlayer();
	const blend = track(0);
	const year = derive(blend, (t) => (t < 0.5 ? "2020" : "2030"));

	onSettled(() => {
		void (async () => {
			while (!signal.aborted) {
				await play(
					sequence(
						hold(0.8),
						valueTo(blend, 1, { duration: 3, easing: "linear" }),
						hold(1.2),
						valueTo(blend, 0, { duration: 3, easing: "linear" }),
					),
				);
			}
		})();
	});

	return (
		<Stage units={12}>
			<Chart
				width={9.5}
				height={4.4}
				xLabel="week"
				yLabel="GW"
				xAxis={{ nice: "tight" }}
				yRange={[0, 40, 10]}
				color={{ domain: SOURCES }}
				legendTitle="Source"
			>
				<StackPlot
					data={from2020}
					to={to2030}
					blend={blend}
					x="week"
					y="gw"
					series="source"
				/>
			</Chart>
			<Text text={year} y={2.85} fontSize={0.6} opacity={0.5} />
		</Stage>
	);
}
