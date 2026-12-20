import { derive, draggable, roles, scalarParam, track } from "@sophistry/core";
import {
	Axes,
	Dot,
	FunctionGraph,
	Line,
	Stage,
	Text,
} from "@sophistry/solidjs";

export const meta = {
	title: "Lesson: drag the frequency and the height",
	description:
		"Two knobs write two tracks: drag them, or Tab to one and press the arrow keys.",
};

const FREQ_FROM = { x: -2, y: -2.2 };
const FREQ_TO = { x: 2, y: -2.2 };
const AMP_FROM = { x: -4.4, y: 0.85 };
const AMP_TO = { x: -4.4, y: 2.1 };

export default function LessonDraggable() {
	// The rules live on the tracks: every writer obeys them.
	const frequency = track(1, { range: [0.5, 3], step: 0.1 });
	const amplitude = track(1, { range: [0.25, 1.5], step: 0.05 });
	const wave = derive(
		[frequency, amplitude],
		(w, a) => (x: number) => a * Math.sin(w * x),
	);
	const freqKnob = derive(frequency, (w) => ({
		x: FREQ_FROM.x + ((w - 0.5) / 2.5) * (FREQ_TO.x - FREQ_FROM.x),
		y: FREQ_FROM.y,
	}));
	const ampKnob = derive(amplitude, (a) => ({
		x: AMP_FROM.x,
		y: AMP_FROM.y + ((a - 0.25) / 1.25) * (AMP_TO.y - AMP_FROM.y),
	}));

	return (
		<Stage
			units={10}
			label="A sine wave with a frequency knob and a height knob"
		>
			<Axes
				xRange={[0, 10, 2]}
				yRange={[-1.5, 1.5, 0.5]}
				width={8}
				height={3}
				center={{ x: 0.9, y: 0.6 }}
			>
				<FunctionGraph function={wave} stroke={roles.accent} />
			</Axes>
			<Line from={FREQ_FROM} to={FREQ_TO} stroke={roles.muted} />
			<Dot
				center={freqKnob}
				radius={0.2}
				color={roles.highlight}
				label="frequency"
				{...draggable(frequency, {
					param: scalarParam(FREQ_FROM, FREQ_TO),
				})}
			/>
			<Line from={AMP_FROM} to={AMP_TO} stroke={roles.muted} />
			<Dot
				center={ampKnob}
				radius={0.2}
				color={roles.highlight}
				label="height"
				{...draggable(amplitude, {
					param: scalarParam(AMP_FROM, AMP_TO),
				})}
			/>
			<Text
				text="frequency"
				x={-3.4}
				y={FREQ_FROM.y}
				color={roles.muted}
				fontSize={0.4}
			/>
			<Text
				text="height"
				x={-4.2}
				y={2.55}
				color={roles.muted}
				fontSize={0.35}
			/>
		</Stage>
	);
}
