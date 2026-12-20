import { Bars, Chart } from "@sophistry/charts/solid";
import { draw, track } from "@sophistry/core";
import { Stage, usePlayer } from "@sophistry/solidjs";
import { onSettled } from "solid-js";

export const meta = {
	title: "Power mix as bars",
	description:
		"Four plain records become a bar chart: one channel names the category, one holds the value.",
};

const mix = [
	{ source: "coal", gw: 12 },
	{ source: "gas", gw: 18 },
	{ source: "wind", gw: 9 },
	{ source: "solar", gw: 5 },
];

export default function PowerMixBars() {
	const { play } = usePlayer();
	const shown = track(0);
	onSettled(() => {
		void play(draw(shown, { duration: 2 }));
	});

	return (
		<Stage units={12}>
			<Chart
				width={9}
				height={4.4}
				yLabel="GW"
				legend={false}
				grid="y"
				progress={shown}
			>
				<Bars
					data={mix}
					category="source"
					value="gw"
					series="source"
					labels
					stagger={0.5}
				/>
			</Chart>
		</Stage>
	);
}
