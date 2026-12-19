import { derive, track, valueTo } from "@sophistry/core";
import { random } from "@sophistry/core/random";
import { Axes, Dots, Path, Stage, Text, usePlayer } from "@sophistry/solidjs";
import { onSettled } from "solid-js";

export const meta = {
	title: "Running average",
	description:
		"A dot per sample and a line for the average so far, drawn as the samples arrive: `<Dots>` and `<Path>` follow one array, in data units, so the average settles on the true mean as the dots pile up.",
};

const COUNT = 400;
const rng = random("running-average");
const samples = Array.from({ length: COUNT }, () => rng.normal(0.5, 0.18));
const averages = samples.map(
	(_, n) => samples.slice(0, n + 1).reduce((sum, y) => sum + y, 0) / (n + 1),
);

export default function RunningAverage() {
	const { play } = usePlayer();
	const seen = track(1);
	const dots = derive(seen, (n) =>
		samples.slice(0, Math.round(n)).map((y, x) => ({ x, y })),
	);
	const line = derive(seen, (n) =>
		averages.slice(0, Math.round(n)).map((y, x) => ({ x, y })),
	);
	onSettled(() => {
		void play(valueTo(seen, COUNT, { duration: 4, easing: "linear" }));
	});

	return (
		<Stage units={12}>
			<Axes
				xRange={[0, COUNT, 100]}
				yRange={[0, 1, 0.25]}
				width={10}
				height={5}
				xLabel="samples"
				yLabel="value"
			>
				<Dots points={dots} radius={0.045} opacity={0.45} />
				<Path points={line} stroke="tomato" strokeWidth={0.06} />
				<Text
					text="running average"
					x={COUNT * 0.62}
					y={0.93}
					fontSize={0.3}
					color="tomato"
				/>
			</Axes>
		</Stage>
	);
}
