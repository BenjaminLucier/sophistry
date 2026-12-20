import {
	derive,
	draw,
	hold,
	parallel,
	roles,
	sequence,
	track,
	valueTo,
} from "@sophistry/core";
import type { MathTexNode, MathTransformNode } from "@sophistry/core/latex";
import {
	AreaUnderGraph,
	Axes,
	FunctionGraph,
	Group,
	Stage,
	usePlayer,
	useScene,
} from "@sophistry/solidjs";
import { MathTex, MathTransform } from "@sophistry/solidjs/latex";
import { onSettled } from "solid-js";

export const meta = {
	title: "Taylor polynomials of sin x",
	description:
		"Each new term of the Taylor series bends the polynomial further along sin x, and the gap between them shrinks away.",
};

const DEGREES = [1, 3, 5, 7, 9, 11];

/** The Taylor polynomial of sin x up to x^degree, as a function. */
function taylor(degree: number, x: number) {
	let sum = 0;
	let term = x;
	for (let n = 1; n <= degree; n += 2) {
		sum += term;
		term *= (-x * x) / ((n + 1) * (n + 2));
	}
	return sum;
}

/** The same polynomial as TeX: `P_5(x) = x - \frac{x^3}{3!} + \frac{x^5}{5!}`. */
function taylorTex(degree: number) {
	let tex = `P_{${degree}}(x) = x`;
	for (let n = 3; n <= degree; n += 2)
		tex += ` ${n % 4 === 3 ? "-" : "+"} \\frac{x^{${n}}}{${n}!}`;
	return tex;
}

function Story() {
	const { play, signal } = usePlayer();
	const reduced = useScene().reducedMotion.peek();
	const last = DEGREES.length - 1;

	const axes = track(reduced ? 1 : 0);
	const sine = track(reduced ? 1 : 0);
	const first = track(0); // writes P_1
	const curve = track(reduced ? 1 : 0); // draws the polynomial
	const band = track(reduced ? 1 : 0); // the gap between the two
	const step = track(reduced ? last - 1 : 0); // morphing DEGREES[step] into the next
	const blend = track(reduced ? 1 : 0);
	const morphing = track(reduced); // a transform is on screen, not P_1
	const shown = track(1); // the polynomial's layer, for the fade between loops

	// One function per frame while it moves: the blend of two polynomials.
	const polynomial = derive([step, blend], (k, b) => {
		const from = DEGREES[k] as number;
		const to = DEGREES[k + 1] as number;
		return (x: number) => (1 - b) * taylor(from, x) + b * taylor(to, x);
	});

	const formulas: (MathTexNode | MathTransformNode)[] = [];
	const keep = (f: MathTexNode | MathTransformNode) => formulas.push(f);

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
			await play(draw(axes, { duration: 1.6 }));
			await play(draw(sine, { duration: 1.8 }));
			await play(hold(0.6));
			while (!signal.aborted) {
				step.set(0);
				blend.set(0);
				morphing.set(false);
				for (const t of [first, curve, band]) t.set(0);
				shown.set(1);

				// P_1: the tangent line at 0.
				await play(
					parallel(
						draw(first, { duration: 1.4 }),
						sequence(hold(0.4), draw(curve, { duration: 1.6 })),
					),
				);
				await play(valueTo(band, 1, { duration: 0.8 }));
				await play(hold(1.2));
				morphing.set(true);

				// Each new term bends the curve further along the sine.
				for (let k = 0; k < last && !signal.aborted; k++) {
					step.set(k);
					blend.set(0);
					await play(valueTo(blend, 1, { duration: 1.8 }));
					await play(hold(k === last - 1 ? 3 : 1.2));
				}

				await play(valueTo(shown, 0, { duration: 1 }));
				await play(hold(0.5));
			}
		})();
	});

	return (
		<>
			<Group opacity={shown}>
				<MathTex
					tex={taylorTex(1)}
					fontSize={0.62}
					y={3.35}
					progress={first}
					visible={derive(morphing, (m) => !m)}
					partFill={{ P: roles.accent }}
					ref={keep}
				/>
				{DEGREES.slice(0, -1).map((degree, k) => (
					<MathTransform
						from={taylorTex(degree)}
						to={taylorTex(DEGREES[k + 1] as number)}
						blend={blend}
						fontSize={0.62}
						y={3.35}
						opacity={derive([morphing, step], (m, s) => (m && s === k ? 1 : 0))}
						partFill={(part) => (part.char === "P" ? roles.accent : undefined)}
						ref={keep}
					/>
				))}
			</Group>
			<Axes
				xRange={[-8, 8, 2]}
				yRange={[-2.5, 2.5, 1]}
				width={15.2}
				height={6.2}
				center={{ x: 0, y: -1 }}
				progress={axes}
			>
				<AreaUnderGraph
					function={polynomial}
					bounded={Math.sin}
					fill={roles.accent}
					fillOpacity={derive([band, shown], (b, s) => 0.13 * b * s)}
					samples={240}
				/>
				<FunctionGraph
					function={Math.sin}
					progress={sine}
					strokeWidth={0.06}
					opacity={0.85}
				/>
				<MathTex
					tex="\sin x"
					fontSize={0.48}
					at={{ x: 3, y: 1.05 }}
					opacity={sine}
					halo
					ref={keep}
				/>
				<FunctionGraph
					function={polynomial}
					stroke={roles.accent}
					strokeWidth={0.075}
					progress={curve}
					opacity={shown}
					samples={240}
				/>
			</Axes>
		</>
	);
}

export default function TaylorSeries() {
	return (
		<Stage aspect={16 / 9} units={16}>
			<Story />
		</Stage>
	);
}
