import { Chart, Density, Rug } from "@sophistry/charts/solid";
import { draw, track } from "@sophistry/core";
import { Stage, usePlayer } from "@sophistry/solidjs";
import { onSettled } from "solid-js";

export const meta = {
	title: "Density with a rug",
	description:
		"A kernel density estimate per series sweeps in along x, above a rug of the raw sample.",
};

// Two overlapping clusters, from a deterministic sine hash.
const waits = Array.from({ length: 80 }, (_, i) => {
	const u = (Math.sin((i + 1) * 12.9898) + Math.sin((i + 1) * 78.233)) / 2;
	return i % 3 === 0
		? { when: "evening", minutes: 7.5 + u * 1.5 }
		: { when: "morning", minutes: 3.5 + u * 1.8 };
});

export default function DensityAndRug() {
	const { play } = usePlayer();
	const shown = track(0);
	onSettled(() => {
		void play(draw(shown, { duration: 2.5 }));
	});

	return (
		<Stage units={12}>
			<Chart
				width={8}
				height={4}
				xLabel="minutes"
				grid="y"
				legend="top"
				progress={shown}
			>
				<Density data={waits} x="minutes" series="when" />
				<Rug data={waits} value="minutes" series="when" stagger={0.6} />
			</Chart>
		</Stage>
	);
}
