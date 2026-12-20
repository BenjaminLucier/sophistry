import { derive, hold, roles, sequence, track, valueTo } from "@sophistry/core";
import {
	Axes,
	Dot,
	FunctionGraph,
	Line,
	Stage,
	Text,
	usePlayer,
} from "@sophistry/solidjs";
import { onSettled } from "solid-js";

export const meta = {
	title: "Lesson: one track, three readers",
	description:
		"A wave, a number and a marker on a scale all read the frequency track, which an animation writes.",
};

const FROM = { x: -2, y: -2.1 };
const TO = { x: 2, y: -2.1 };

function Lesson() {
	const { play } = usePlayer();
	const frequency = track(1);

	const wave = derive(frequency, (w) => (x: number) => Math.sin(w * x));
	const marker = derive(frequency, (w) => ({
		x: FROM.x + ((w - 0.5) / 2.5) * (TO.x - FROM.x),
		y: FROM.y,
	}));

	onSettled(() => {
		void play(
			sequence(
				valueTo(frequency, 2.5, { duration: 3, easing: "smooth" }),
				hold(0.4),
				valueTo(frequency, 1, { duration: 2, easing: "smooth" }),
			),
		);
	});

	return (
		<>
			<Axes
				xRange={[0, 10, 2]}
				yRange={[-1, 1, 1]}
				width={8}
				height={2.8}
				center={{ x: 0, y: 0.5 }}
			>
				<FunctionGraph function={wave} stroke={roles.accent} />
			</Axes>
			<Line from={FROM} to={TO} stroke={roles.muted} />
			<Dot center={marker} radius={0.16} color={roles.highlight} />
			<Text
				text="frequency"
				x={-3.4}
				y={FROM.y}
				color={roles.muted}
				fontSize={0.4}
			/>
			<Text
				text={derive(frequency, (w) => `ω = ${w.toFixed(1)}`)}
				x={3.4}
				y={FROM.y}
				fontSize={0.4}
			/>
		</>
	);
}

export default function LessonSharedTrack() {
	return (
		<Stage units={10} label="A sine wave whose frequency rises and falls">
			<Lesson />
		</Stage>
	);
}
