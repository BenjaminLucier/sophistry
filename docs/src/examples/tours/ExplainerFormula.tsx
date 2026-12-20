import {
	derive,
	draw,
	fadeIn,
	hold,
	parallel,
	roles,
	sequence,
	track,
	valueTo,
} from "@sophistry/core";
import type { MathTexNode, MathTransformNode } from "@sophistry/core/latex";
import {
	Arc,
	Circle,
	Dot,
	Line,
	Plot,
	Stage,
	usePlayer,
} from "@sophistry/solidjs";
import { MathTex, MathTransform } from "@sophistry/solidjs/latex";
import { onSettled } from "solid-js";

export const meta = {
	title: "Explainer: a formula that writes and morphs",
	description:
		"The formula y = sin θ is written with matching colours, then morphs into its value at a right angle.",
};

const R = 1.8;
const CENTER = { x: -3.4, y: 0 };
const WAVE_X = -1.2;
const SPREAD = 0.8;
const FORMULA = { x: 2.3, y: 2.5 };
// Matching colours: y is the height, θ is the turn.
const INK = { y: roles.highlight, θ: roles.accent };

function Figure() {
	const { play } = usePlayer();
	const drawn = track(0);
	const shown = track(0);
	const written = track(0);
	const blend = track(0);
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

	let plain: MathTexNode | undefined;
	let morph: MathTransformNode | undefined;
	onSettled(() => {
		void (async () => {
			// Both formulas must be typeset before the script means anything.
			// `ready()` rejects (AbortError) if the scene goes away first.
			try {
				await Promise.all([plain?.ready(), morph?.ready()]);
			} catch {
				return;
			}
			await play(
				sequence(
					draw(drawn, { duration: 1.2 }),
					parallel(
						fadeIn(shown, { duration: 0.6 }),
						draw(written, { duration: 1.4 }),
					),
					valueTo(theta, Math.PI / 2, { duration: 2, easing: "smooth" }),
					hold(0.4),
					valueTo(blend, 1, { duration: 1.4 }),
					hold(1.4),
					parallel(
						valueTo(blend, 0, { duration: 1 }),
						valueTo(theta, 2 * Math.PI, { duration: 4.5, easing: "smooth" }),
					),
				),
			);
		})();
	});

	return (
		<>
			<Line
				from={{ x: -5.5, y: 0 }}
				to={{ x: 5.2, y: 0 }}
				stroke={roles.grid}
			/>
			<Circle center={CENTER} radius={R} stroke={roles.grid} progress={drawn} />
			<Arc
				center={CENTER}
				radius={0.6}
				angle={theta}
				stroke={roles.accent}
				opacity={shown}
			/>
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
			{/* Two copies at one spot: the written formula until the blend starts. */}
			<MathTex
				tex="y = \sin\theta"
				fontSize={0.8}
				{...FORMULA}
				progress={written}
				partFill={INK}
				visible={derive(blend, (b) => b === 0)}
				ref={(node) => (plain = node)}
			/>
			<MathTransform
				from="y = \sin\theta"
				to="y = \sin\,90^{\circ} = 1"
				fontSize={0.8}
				{...FORMULA}
				blend={blend}
				partFill={(part) => INK[part.char as keyof typeof INK]}
				visible={derive([blend, written], (b, w) => b > 0 && w === 1)}
				ref={(node) => (morph = node)}
			/>
		</>
	);
}

export default function ExplainerFormula() {
	return (
		<Stage
			units={12}
			label="A point turns on a circle. The formula y equals sine theta is written, then evaluated at a right angle."
		>
			<Figure />
		</Stage>
	);
}
