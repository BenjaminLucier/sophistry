import {
	derive,
	draw,
	hold,
	parallel,
	roles,
	sequence,
	type Track,
	track,
	valueTo,
} from "@sophistry/core";
import type { MathTexNode } from "@sophistry/core/latex";
import {
	Circle,
	ComplexPlane,
	DecimalNumber,
	Dot,
	Group,
	Line,
	ParametricGraph,
	Stage,
	usePlayer,
	useScene,
	Vector,
} from "@sophistry/solidjs";
import { MathTex } from "@sophistry/solidjs/latex";
import { onSettled } from "solid-js";

export const meta = {
	title: "Why e^iπ + 1 = 0",
	description:
		"Euler's identity is written out, then a unit vector turns through π radians to land on −1, and adding 1 brings it home to 0.",
};

const EULER = "e^{i\\pi} + 1 = 0";
// Parts of EULER in reading order: e, i, π, +, 1, =, 0.
const POWER = [0, 1, 2];
const PLUS_ONE = [3, 4];
const hidden = "rgba(0, 0, 0, 0)";
const CAPTIONS = [
	"\\text{turn by } \\theta \\text{ around the unit circle}",
	"\\text{half a turn lands on } -1",
	"\\text{add } 1 \\text{ and you are back at } 0",
];

function Story() {
	const { play, signal } = usePlayer();
	const reduced = useScene().reducedMotion.peek();
	const end = reduced ? 1 : 0;

	const written = track(end); // the identity, stroke by stroke
	const docked = track(end); // 0 centred and large, 1 in its corner
	const plane = track(end);
	const circle = track(end);
	const shown = track(end); // the vector, its label and the readout
	const theta = track(reduced ? Math.PI : 0);
	const landed = track(end); // θ reads as π
	const power = track(end); // e^{iπ} takes the vector's colour
	const step = track(end); // the "+1" step from −1 towards 0
	const ring = track(0); // the flash at 0
	const scene = track(1); // the whole picture, for the fade between loops
	const captions = CAPTIONS.map((_, i) => track(reduced && i === 2 ? 1 : 0));

	const tip = derive(theta, (t) => ({ x: Math.cos(t), y: Math.sin(t) }));
	const point = derive([theta, step], (t, s) => ({
		x: Math.cos(t) + s,
		y: Math.sin(t),
	}));
	const arc = derive(theta, (t) => [0, Math.max(t, 1e-3)] as [number, number]);
	const foot = derive(tip, (p) => ({ x: p.x, y: 0 }));
	const labelOffset = derive(theta, (t) => ({
		x: 0.55 * Math.cos(t),
		y: 0.45 * Math.sin(t) + 0.05,
	}));
	const shownLess = (k: number) =>
		derive([shown, landed], (s, l) => s * (1 - k * l));
	const wedge = derive(
		theta,
		(t) => [0, Math.max(t, 1e-3)] as [number, number],
	);
	const thetaAt = derive(theta, (t) => ({
		x: 0.42 * Math.cos(t / 2),
		y: 0.42 * Math.sin(t / 2),
	}));
	const thetaShown = derive(
		[theta, shown],
		(t, s) => s * Math.min(1, Math.max(0, (t - 0.35) * 3)),
	);
	const say = (i: number) =>
		sequence(
			parallel(...captions.map((c) => valueTo(c, 0, { duration: 0.4 }))),
			valueTo(captions[i] as Track<number>, 1, { duration: 0.6 }),
		);

	const formulas: MathTexNode[] = [];
	const keep = (f: MathTexNode) => formulas.push(f);

	onSettled(() => {
		if (reduced) return;
		void (async () => {
			// `ready()` rejects (AbortError) if the scene goes away first.
			if (
				await Promise.all(formulas.map((f) => f.ready())).then(
					() => false,
					() => true,
				)
			)
				return;
			while (!signal.aborted) {
				for (const t of [
					written,
					docked,
					plane,
					circle,
					shown,
					landed,
					power,
					step,
					...captions,
				])
					t.set(0);
				theta.set(0);
				scene.set(1);

				// The identity, as a claim.
				await play(hold(0.4));
				await play(draw(written, { duration: 2.4 }));
				await play(hold(1.4));

				// Make room, then lay down the plane and the unit circle.
				await play(
					parallel(
						valueTo(docked, 1, { duration: 1.4 }),
						sequence(hold(0.6), draw(plane, { duration: 1.6 })),
						sequence(hold(1.1), draw(circle, { duration: 1.4 })),
					),
				);
				await play(parallel(valueTo(shown, 1, { duration: 0.8 }), say(0)));
				await play(hold(1));

				// Turn: e^{iθ} walks the circle as θ grows from 0 to π.
				await play(valueTo(theta, Math.PI, { duration: 4 }));
				await play(hold(0.5));
				await play(parallel(valueTo(landed, 1, { duration: 0.8 }), say(1)));
				await play(hold(0.6));
				await play(valueTo(power, 1, { duration: 0.9 }));
				await play(hold(1));

				// Add one: from −1, a step of length 1 lands on 0.
				await play(say(2));
				await play(valueTo(step, 1, { duration: 1.6 }));
				ring.set(0);
				await play(valueTo(ring, 1, { duration: 0.9, easing: "linear" }));
				await play(hold(3));

				await play(valueTo(scene, 0, { duration: 1 }));
				await play(hold(0.4));
			}
		})();
	});

	// The identity: centred and large while it is written, then docked
	// top-right. The coloured copies sit on top and fade in over the plain one.
	const formulaX = derive(docked, (d) => 3.9 * d);
	const formulaY = derive(docked, (d) => 2.9 * d + 0.2 * (1 - d));
	const formulaScale = derive(docked, (d) => 1.6 - 0.6 * d);

	return (
		<Group opacity={scene}>
			<Group
				x={formulaX}
				y={formulaY}
				scale={formulaScale}
				origin={{ x: 0, y: 0 }}
			>
				<MathTex tex={EULER} fontSize={1} progress={written} ref={keep} />
				<MathTex
					tex={EULER}
					fontSize={1}
					opacity={power}
					partFill={(_, i) => (POWER.includes(i) ? roles.accent : hidden)}
				/>
				<MathTex
					tex={EULER}
					fontSize={1}
					opacity={step}
					partFill={(_, i) => (PLUS_ONE.includes(i) ? roles.highlight : hidden)}
				/>
			</Group>

			<Group opacity={shown}>
				<MathTex
					tex="e^{i\theta} = \cos\theta + i\sin\theta"
					fontSize={0.5}
					x={3.9}
					y={1.4}
					fill={roles.muted}
					ref={keep}
				/>
				<MathTex
					tex="\theta ="
					fontSize={0.6}
					anchor="right"
					x={3.55}
					y={0.1}
					ref={keep}
				/>
				<DecimalNumber
					value={theta}
					fontSize={0.6}
					align="left"
					x={3.75}
					y={0.1}
					color={roles.accent}
					opacity={derive(landed, (l) => 1 - l)}
				/>
				<MathTex
					tex="\pi"
					fontSize={0.6}
					anchor="left"
					x={3.75}
					y={0.1}
					fill={roles.accent}
					opacity={landed}
					ref={keep}
				/>
				{CAPTIONS.map((tex, i) => (
					<MathTex
						tex={tex}
						fontSize={0.42}
						x={3.9}
						y={-1.5}
						fill={roles.muted}
						opacity={captions[i]}
						ref={keep}
					/>
				))}
			</Group>

			<ComplexPlane
				xRange={[-1.5, 1.5, 1]}
				yRange={[-1.5, 1.5, 1]}
				width={8}
				height={8}
				center={{ x: -3.6, y: 0 }}
				progress={plane}
			>
				<ParametricGraph
					function={(t) => ({ x: Math.cos(t), y: Math.sin(t) })}
					domain={[0, 2 * Math.PI]}
					progress={circle}
					strokeWidth={0.045}
					opacity={0.7}
				/>
				<Line
					from={tip}
					to={foot}
					dash={[0.08, 0.08]}
					opacity={shownLess(1)}
					strokeWidth={0.03}
				/>
				<ParametricGraph
					function={(t) => ({ x: Math.cos(t), y: Math.sin(t) })}
					domain={arc}
					stroke={roles.accent}
					strokeWidth={0.09}
					opacity={derive(theta, (t) => (t > 0.01 ? 0.8 : 0))}
				/>
				<ParametricGraph
					function={(t) => ({ x: 0.2 * Math.cos(t), y: 0.2 * Math.sin(t) })}
					domain={wedge}
					strokeWidth={0.035}
					opacity={thetaShown}
				/>
				<MathTex
					tex="\theta"
					fontSize={0.4}
					at={thetaAt}
					halo
					opacity={thetaShown}
					ref={keep}
				/>
				<MathTex
					tex="-1"
					fontSize={0.4}
					at={{ x: -1, y: 0 }}
					offset={{ x: -0.42, y: -0.38 }}
					fill={roles.muted}
					halo
					opacity={landed}
					ref={keep}
				/>
				<MathTex
					tex="0"
					fontSize={0.4}
					at={{ x: 0, y: 0 }}
					offset={{ x: 0.3, y: -0.4 }}
					fill={roles.muted}
					halo
					opacity={step}
					ref={keep}
				/>
				<Vector
					to={tip}
					stroke={roles.accent}
					strokeWidth={0.07}
					opacity={shown}
				/>
				<Vector
					from={{ x: -1, y: 0 }}
					to={point}
					stroke={roles.highlight}
					strokeWidth={0.07}
					opacity={derive(step, (s) => Math.min(1, s * 8))}
				/>
				<Circle
					center={{ x: 0, y: 0 }}
					radius={derive(ring, (r) => 0.1 + 0.6 * r)}
					stroke={roles.highlight}
					strokeWidth={0.05}
					opacity={derive(ring, (r) => (r > 0 && r < 1 ? 1 - r : 0))}
				/>
				<Dot
					center={point}
					radius={0.11}
					color={roles.foreground}
					opacity={shown}
				/>
				<MathTex
					tex="e^{i\theta}"
					fontSize={0.55}
					at={tip}
					offset={labelOffset}
					fill={roles.accent}
					halo
					opacity={shownLess(1)}
					ref={keep}
				/>
				<MathTex
					tex="e^{i\pi}"
					fontSize={0.55}
					at={{ x: -1, y: 0 }}
					offset={{ x: -0.1, y: 0.5 }}
					fill={roles.accent}
					halo
					opacity={landed}
					ref={keep}
				/>
			</ComplexPlane>
		</Group>
	);
}

export default function EulerIdentity() {
	return (
		<Stage aspect={16 / 9} units={16}>
			<Story />
		</Stage>
	);
}
