import {
	derive,
	draw,
	fadeIn,
	roles,
	sequence,
	track,
	valueTo,
} from "@sophistry/core";
import { Circle, Dot, Line, Plot, Stage, usePlayer } from "@sophistry/solidjs";
import { onSettled } from "solid-js";

export const meta = {
	title: "Explainer: the point travels",
	description:
		"The circle draws on, the radius and point fade in, and the point turns once while its height traces a sine wave.",
};

const R = 1.8;
const CENTER = { x: -3.4, y: 0 };
const WAVE_X = -1.2;
const SPREAD = 0.8;

function Figure() {
	const { play } = usePlayer();
	const drawn = track(0);
	const shown = track(0);
	const theta = track(0);

	const dot = derive(theta, (a) => ({
		x: CENTER.x + R * Math.cos(a),
		y: R * Math.sin(a),
	}));
	const foot = derive(dot, (p) => ({ x: p.x, y: 0 }));
	const tip = derive(theta, (a) => ({
		x: WAVE_X + SPREAD * a,
		y: R * Math.sin(a),
	}));

	onSettled(() => {
		void play(
			sequence(
				draw(drawn, { duration: 1.2 }),
				fadeIn(shown, { duration: 0.6 }),
				valueTo(theta, 2 * Math.PI, { duration: 6, easing: "smooth" }),
			),
		);
	});

	return (
		<>
			<Line
				from={{ x: -5.5, y: 0 }}
				to={{ x: 5.2, y: 0 }}
				stroke={roles.grid}
			/>
			<Circle center={CENTER} radius={R} stroke={roles.grid} progress={drawn} />
			<Line from={CENTER} to={dot} stroke={roles.accent} opacity={shown} />
			<Line from={dot} to={foot} stroke={roles.highlight} opacity={shown} />
			<Line
				from={dot}
				to={tip}
				stroke={roles.muted}
				dash={[0.1, 0.1]}
				opacity={shown}
			/>
			<Plot
				function={(a) => ({ x: WAVE_X + SPREAD * a, y: R * Math.sin(a) })}
				domain={derive(
					theta,
					(end) => [0, Math.max(end, 1e-3)] as [number, number],
				)}
				stroke={roles.highlight}
			/>
			<Dot center={dot} color={roles.accent} opacity={shown} />
			<Dot center={tip} color={roles.highlight} opacity={shown} />
		</>
	);
}

export default function ExplainerMotion() {
	return (
		<Stage
			units={12}
			label="A point turns on a circle and its height traces a sine wave"
		>
			<Figure />
		</Stage>
	);
}
