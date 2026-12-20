import {
	createClock,
	derive,
	draggable,
	fadeIn,
	fadeOut,
	roles,
	scalarParam,
	track,
} from "@sophistry/core";
import {
	Axes,
	Dot,
	FunctionGraph,
	Line,
	Stage,
	Text,
	usePlayer,
	useTrackValue,
} from "@sophistry/solidjs";
import { createSignal } from "solid-js";

export const meta = {
	title: "Lesson: steps the reader drives",
	description:
		"Each step asks the reader to change the wave. Next unlocks when the wave shows the idea.",
};

const FREQ_FROM = { x: -2, y: -2.2 };
const FREQ_TO = { x: 2, y: -2.2 };
const AMP_FROM = { x: -4.4, y: 0.85 };
const AMP_TO = { x: -4.4, y: 2.1 };

// The lesson is data. `done` reads tracks through accessors, so a step unlocks as soon as
// the wave shows the idea, however the reader got there.
const STEPS = [
	{
		title: "A sine wave",
		text: "The wave is y = h sin(ωx). Two knobs set it. Press Next.",
		done: () => true,
	},
	{
		title: "Raise the frequency",
		text: "Drag the frequency knob until ω is 2 or more.",
		done: (w: number) => w >= 2,
	},
	{
		title: "Raise the height",
		text: "Drag the height knob until h is 1.2 or more.",
		done: (_w: number, a: number) => a >= 1.2,
	},
	{
		title: "Read the period",
		text: "The gold line is one period, 2π / ω. A higher frequency makes it shorter.",
		done: () => true,
	},
];

export default function LessonSteps() {
	const frequency = track(1, { range: [0.7, 3], step: 0.1 });
	const amplitude = track(1, { range: [0.25, 1.5], step: 0.05 });
	const clock = createClock();
	const { play } = usePlayer();
	const [step, setStep] = createSignal(0);
	const periodShown = track(0);

	const w = useTrackValue(frequency);
	const a = useTrackValue(amplitude);
	const current = () => STEPS[step()];
	const unlocked = () => current().done(w(), a());

	function go(to: number) {
		setStep(to);
		// Only the last step shows the period: an animation writes the same tracks
		// the stage reads.
		const show = to === STEPS.length - 1;
		void play(show ? fadeIn(periodShown) : fadeOut(periodShown), { clock });
	}

	const period = derive(frequency, (v) => (2 * Math.PI) / v);
	const wave = derive(
		[frequency, amplitude],
		(v, h) => (x: number) => h * Math.sin(v * x),
	);
	const freqKnob = derive(frequency, (v) => ({
		x: FREQ_FROM.x + ((v - 0.7) / 2.3) * (FREQ_TO.x - FREQ_FROM.x),
		y: FREQ_FROM.y,
	}));
	const ampKnob = derive(amplitude, (h) => ({
		x: AMP_FROM.x,
		y: AMP_FROM.y + ((h - 0.25) / 1.25) * (AMP_TO.y - AMP_FROM.y),
	}));

	return (
		<div>
			<Stage
				units={10}
				clock={clock}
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
					<Line
						from={{ x: 0, y: 0 }}
						to={derive(period, (t) => ({ x: t, y: 0 }))}
						stroke={roles.highlight}
						strokeWidth={0.1}
						opacity={periodShown}
					/>
				</Axes>
				<Line from={FREQ_FROM} to={FREQ_TO} stroke={roles.muted} />
				<Dot
					center={freqKnob}
					radius={0.2}
					color={roles.highlight}
					label="frequency"
					{...draggable(frequency, { param: scalarParam(FREQ_FROM, FREQ_TO) })}
				/>
				<Line from={AMP_FROM} to={AMP_TO} stroke={roles.muted} />
				<Dot
					center={ampKnob}
					radius={0.2}
					color={roles.highlight}
					label="height"
					{...draggable(amplitude, { param: scalarParam(AMP_FROM, AMP_TO) })}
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
				<Text
					text={derive(
						[frequency, amplitude],
						(v, h) => `ω = ${v.toFixed(1)}   h = ${h.toFixed(2)}`,
					)}
					x={3.6}
					y={-2.2}
					fontSize={0.32}
				/>
			</Stage>
			<div
				style={{
					display: "flex",
					gap: "1rem",
					"align-items": "center",
					"margin-top": "0.5rem",
				}}
			>
				<div style={{ flex: "1" }} role="status" aria-live="polite">
					<strong>{current().title}.</strong> {current().text}
				</div>
				<span>
					{step() + 1} / {STEPS.length}
				</span>
				<button
					type="button"
					disabled={step() === 0}
					onClick={() => go(step() - 1)}
				>
					Back
				</button>
				<button
					type="button"
					disabled={step() === STEPS.length - 1 || !unlocked()}
					onClick={() => go(step() + 1)}
				>
					Next
				</button>
			</div>
		</div>
	);
}
