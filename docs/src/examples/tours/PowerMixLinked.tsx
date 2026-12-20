import {
	Bars,
	Chart,
	ChartLink,
	LinePlot,
	RangeBrush,
	StackPlot,
} from "@sophistry/charts/solid";
import {
	derive,
	draw,
	parallel,
	sequence,
	track,
	valueTo,
} from "@sophistry/core";
import { Stage, usePlayer } from "@sophistry/solidjs";
import { onSettled } from "solid-js";

export const meta = {
	title: "Linked views of the power mix",
	description:
		"Drag the brush on the overview: the stacked detail follows its range and the bars show the average inside it.",
};

const SOURCES = ["coal", "gas", "wind", "solar"];
const WEEKS = 52;
const output: Record<string, (week: number) => number> = {
	coal: (w) => 12 - 0.12 * w + Math.sin(w / 2),
	gas: (w) => 9 + 2 * Math.sin(w / 6),
	wind: (w) => 5 + 3 * Math.sin(w / 8 + 1),
	solar: (w) => 1 + 4 * Math.sin((w / WEEKS) * Math.PI),
};
const rows = SOURCES.flatMap((source) =>
	Array.from({ length: WEEKS }, (_, week) => ({
		source,
		week,
		gw: output[source](week),
	})),
);
const totals = Array.from({ length: WEEKS }, (_, week) => ({
	week,
	gw: SOURCES.reduce((sum, source) => sum + output[source](week), 0),
}));

/** The mean output of each source over the weeks from `low` to `high`. */
const averages = (low: number, high: number) =>
	SOURCES.map((source) => {
		const inside = rows.filter(
			(d) => d.source === source && d.week >= low && d.week <= high,
		);
		const sum = inside.reduce((total, d) => total + d.gw, 0);
		return { source, gw: inside.length ? sum / inside.length : 0 };
	});

export default function PowerMixLinked() {
	const { play } = usePlayer();
	const shown = track(0);
	const from = track(4);
	const to = track(20);
	const weeks = derive(
		[from, to],
		(low, high) => [low, high] as [number, number],
	);
	const means = derive([from, to], averages);

	onSettled(() => {
		void play(
			sequence(
				draw(shown, { duration: 2 }),
				parallel(
					valueTo(from, 30, { duration: 3 }),
					valueTo(to, 48, { duration: 3 }),
				),
			),
		);
	});

	return (
		<Stage units={12}>
			<ChartLink xRange={weeks} color={{ domain: SOURCES }}>
				<Chart
					width={6.4}
					height={3}
					center={{ x: -1.9, y: 0.7 }}
					yLabel="GW"
					yRange={[0, 40, 10]}
					legend={false}
					clip
					progress={shown}
				>
					<StackPlot data={rows} x="week" y="gw" series="source" />
				</Chart>
			</ChartLink>
			<Chart
				width={3}
				height={3}
				center={{ x: 4.2, y: 0.7 }}
				yLabel="mean GW"
				yRange={[0, 20, 5]}
				legend={false}
				color={{ domain: SOURCES }}
				progress={shown}
			>
				<Bars
					data={means}
					category="source"
					value="gw"
					series="source"
					key="source"
				/>
			</Chart>
			<Chart
				width={9.4}
				height={0.9}
				center={{ x: -0.3, y: -2.3 }}
				xLabel="week"
				xAxis={{ nice: "tight" }}
				yAxis={{ visible: false }}
				progress={shown}
			>
				<LinePlot data={totals} x="week" y="gw" />
				<RangeBrush from={from} to={to} minSpan={4} label="weeks shown" />
			</Chart>
		</Stage>
	);
}
