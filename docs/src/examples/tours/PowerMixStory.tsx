import { Chart, StackPlot } from "@sophistry/charts/solid";
import {
	createClock,
	derive,
	draw,
	hold,
	sequence,
	timeline,
	track,
	valueTo,
} from "@sophistry/core";
import { Stage, Text } from "@sophistry/solidjs";
import { onCleanup } from "solid-js";

export const meta = {
	title: "The power mix as a scrolled story",
	description:
		"Scroll the box: one seekable timeline reveals the 2020 mix, morphs it into 2030 and adds a note.",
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

const CAPTIONS = [
	"Weekly output by source, 2020.",
	"Gas and coal supply most of the power.",
	"By 2030 coal is gone and hydrogen arrives.",
	"Wind and solar now supply most of the power.",
];

export default function PowerMixStory() {
	const clock = createClock();
	const shown = track(0);
	const blend = track(0);
	const progress = track(0);

	const tl = timeline(
		sequence(
			draw(shown, { duration: 1 }),
			hold(0.5),
			valueTo(blend, 1, { duration: 2, easing: "linear" }),
			hold(0.5),
		),
		{ clock },
	);
	onCleanup(() => tl.dispose());

	const caption = derive(progress, (p) =>
		p < 0.01
			? CAPTIONS[0]
			: p < 0.37
				? CAPTIONS[1]
				: p < 0.87
					? CAPTIONS[2]
					: CAPTIONS[3],
	);

	// Scroll position (0..1) maps straight onto timeline time.
	const onScroll = (el: HTMLElement) => {
		const range = el.scrollHeight - el.clientHeight;
		const p = range > 0 ? el.scrollTop / range : 0;
		progress.set(p);
		tl.seek(p * tl.duration);
	};

	return (
		<section
			aria-label="Scrollable story: scroll to move through the chart"
			// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be reachable by keyboard
			tabindex={0}
			style={{
				"aspect-ratio": "2",
				"overflow-y": "auto",
				border: "1px solid rgba(127,127,127,0.4)",
				"border-radius": "0.5rem",
			}}
			onScroll={(e) => onScroll(e.currentTarget)}
		>
			<div style={{ height: "80rem", position: "relative" }}>
				<div style={{ position: "sticky", top: "0" }}>
					<Stage units={12} aspect={2}>
						<Chart
							width={9.5}
							height={3.6}
							center={{ x: -0.3, y: -0.2 }}
							xLabel="week"
							yLabel="GW"
							xAxis={{ nice: "tight" }}
							yRange={[0, 40, 10]}
							color={{ domain: SOURCES }}
							legendTitle="Source"
							progress={shown}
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
						<Text text={caption} y={2.45} fontSize={0.42} />
						<Text
							text="scroll down"
							y={-3.1}
							fontSize={0.26}
							opacity={derive(progress, (p) => (p < 0.05 ? 0.6 : 0))}
						/>
					</Stage>
				</div>
			</div>
		</section>
	);
}
