import { Chart, LinePlot } from "@sophistry/charts/solid";
import { draw, track } from "@sophistry/core";
import { Stage, usePlayer } from "@sophistry/solidjs";
import { onSettled } from "solid-js";

export const meta = {
	title: "Power mix as lines",
	description:
		"The same four sources over twenty-six weeks: one series channel gives one line, one colour and one legend entry each.",
};

const output: Record<string, (week: number) => number> = {
	coal: (w) => 12 - 0.25 * w + Math.sin(w),
	gas: (w) => 9 + 2 * Math.sin(w / 3),
	wind: (w) => 5 + 2.5 * Math.sin(w / 4 + 1),
	solar: (w) => 1 + 0.2 * w,
};
const rows = Object.entries(output).flatMap(([source, gw]) =>
	Array.from({ length: 26 }, (_, week) => ({ source, week, gw: gw(week) })),
);

export default function PowerMixLines() {
	const { play } = usePlayer();
	const shown = track(0);
	onSettled(() => {
		void play(draw(shown, { duration: 3 }));
	});

	return (
		<Stage units={12}>
			<Chart
				width={9.5}
				height={4.4}
				xLabel="week"
				yLabel="GW"
				grid="y"
				legendTitle="Source"
				progress={shown}
			>
				<LinePlot data={rows} x="week" y="gw" series="source" />
			</Chart>
		</Stage>
	);
}
