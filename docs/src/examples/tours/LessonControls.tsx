import {
	derive,
	draggable,
	roles,
	scalarParam,
	type Track,
	track,
} from "@sophistry/core";
import {
	Axes,
	Dot,
	FunctionGraph,
	Line,
	Stage,
	Text,
	useTrackControl,
	useTrackValue,
} from "@sophistry/solidjs";

export const meta = {
	title: "Lesson: sliders and a derived period",
	description:
		"Page sliders and stage knobs write the same two tracks, and the period is derived from the frequency.",
};

const FREQ_FROM = { x: -2, y: -2.2 };
const FREQ_TO = { x: 2, y: -2.2 };
const AMP_FROM = { x: -4.4, y: 0.85 };
const AMP_TO = { x: -4.4, y: 2.1 };

function Slider(props: { label: string; source: Track<number> }) {
	const control = useTrackControl(props.source);
	return (
		<label style={{ display: "flex", gap: "0.5rem", "align-items": "center" }}>
			{props.label}
			<input
				type="range"
				min={control.min()}
				max={control.max()}
				step={control.step()}
				value={control.value()}
				onInput={(e) => control.set(e.currentTarget.valueAsNumber)}
			/>
			<output>{control.value().toFixed(2)}</output>
		</label>
	);
}

export default function LessonControls() {
	const frequency = track(1, { range: [0.7, 3], step: 0.1 });
	const amplitude = track(1, { range: [0.25, 1.5], step: 0.05 });
	// Derived from the frequency: one period of the wave is 2π / ω.
	const period = derive(frequency, (w) => (2 * Math.PI) / w);
	const wave = derive(
		[frequency, amplitude],
		(w, a) => (x: number) => a * Math.sin(w * x),
	);
	const freqKnob = derive(frequency, (w) => ({
		x: FREQ_FROM.x + ((w - 0.7) / 2.3) * (FREQ_TO.x - FREQ_FROM.x),
		y: FREQ_FROM.y,
	}));
	const ampKnob = derive(amplitude, (a) => ({
		x: AMP_FROM.x,
		y: AMP_FROM.y + ((a - 0.25) / 1.25) * (AMP_TO.y - AMP_FROM.y),
	}));
	const periodText = useTrackValue(period);

	return (
		<div>
			<Stage
				units={10}
				label="A sine wave with a frequency knob, a height knob and its period marked"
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
					/>
					<Dot
						center={derive(period, (t) => ({ x: t, y: 0 }))}
						radius={0.12}
						color={roles.highlight}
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
					text={derive(period, (t) => `period T = ${t.toFixed(2)}`)}
					x={3.55}
					y={-2.2}
					color={roles.highlight}
					fontSize={0.32}
				/>
			</Stage>
			<div
				style={{
					display: "flex",
					gap: "1.5rem",
					"flex-wrap": "wrap",
					"margin-top": "0.5rem",
				}}
			>
				<Slider label="Frequency" source={frequency} />
				<Slider label="Height" source={amplitude} />
				<span role="status">
					One period is {periodText().toFixed(2)} units wide.
				</span>
			</div>
		</div>
	);
}
