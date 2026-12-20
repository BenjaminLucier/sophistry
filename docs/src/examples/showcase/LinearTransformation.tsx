import {
	derive,
	fadeIn,
	fadeOut,
	hold,
	parallel,
	roles,
	sequence,
	track,
	valueTo,
} from "@sophistry/core";
import {
	compose,
	determinant,
	lerpFromIdentity,
	linearMap,
	matrixRows,
} from "@sophistry/core/geometry";
import {
	BasisVectors,
	DecimalNumber,
	Lattice,
	LinearImage,
	NumberPlane,
	Stage,
	usePlayer,
	useScene,
} from "@sophistry/solidjs";
import { MathTex, Matrix } from "@sophistry/solidjs/latex";
import { onSettled } from "solid-js";

export const meta = {
	title: "Composing linear transformations",
	description:
		"The plane stretches under one matrix and turns under a second, the grid lines staying parallel and evenly spaced while the unit square's area reads off the determinant.",
};

/** Sends î to (2, 1) and ĵ to (1, 2): it triples every area. */
const A = linearMap([
	[2, 1],
	[1, 2],
]);
/** A quarter turn, applied after A. */
const R = linearMap([
	[0, -1],
	[1, 0],
]);
const RA = compose(R, A);

const X_AXIS = [
	{ x: -30, y: 0 },
	{ x: 30, y: 0 },
];
const Y_AXIS = [
	{ x: 0, y: -30 },
	{ x: 0, y: 30 },
];

/** The plane's origin on the stage: the arrows and the area label sit outside it. */
const O = { x: -3, y: 0 };

function Scene() {
	const { play, signal } = usePlayer();
	const scene = useScene();
	const reduced = scene.reducedMotion.peek();
	// Entries coloured by column, so each column reads as the arrow it is.
	// (Matrix takes plain colours, not roles: read them off the live theme.)
	const byColumn = {
		color: derive(scene.theme, (t) => t.palette.positive),
		highlight: { columns: [1] },
		highlightColor: derive(scene.theme, (t) => t.palette.negative),
		bracketColor: derive(scene.theme, (t) => t.palette.foreground),
	};

	const stretch = track(reduced ? 1 : 0); // identity to A
	const turn = track(reduced ? 1 : 0); // A to R·A
	const undo = track(0); // R·A back to the identity
	const showA = track(reduced ? 1 : 0);
	const showR = track(reduced ? 1 : 0);
	const showProduct = track(reduced ? 1 : 0);

	// One matrix drives the grid, the axes, the square, the arrows and the area.
	const map = derive([stretch, turn, undo], (s, t, u) =>
		u > 0
			? lerpFromIdentity(RA, 1 - u)
			: compose(lerpFromIdentity(R, t), lerpFromIdentity(A, s)),
	);
	const area = derive(map, determinant);
	const areaX = derive(map, (m) => O.x + (m.a + m.c) / 2);
	const areaY = derive(map, (m) => O.y + (m.b + m.d) / 2);
	// A slides right to make room for R on its left: R acts second.
	const aCenter = derive(showR, (r) => ({ x: 5.25 + 1.35 * r, y: 2.4 }));

	onSettled(() => {
		if (reduced) return;
		void (async () => {
			while (!signal.aborted) {
				stretch.set(0);
				turn.set(0);
				undo.set(0);
				await play(
					sequence(
						hold(0.6),
						fadeIn(showA, { duration: 0.8 }),
						hold(0.8),
						valueTo(stretch, 1, { duration: 2.4 }),
						hold(1.6),
						fadeIn(showR, { duration: 0.9 }),
						hold(0.6),
						valueTo(turn, 1, { duration: 2.4 }),
						hold(0.6),
						fadeIn(showProduct, { duration: 0.8 }),
						hold(2.4),
						parallel(
							fadeOut(showProduct, { duration: 0.8 }),
							fadeOut(showR, { duration: 0.8 }),
							fadeOut(showA, { duration: 0.8 }),
							valueTo(undo, 1, { duration: 2.6 }),
						),
						hold(1),
					),
				);
			}
		})();
	});

	return (
		<>
			<NumberPlane
				xRange={[-5, 5, 1]}
				yRange={[-4.5, 4.5, 1]}
				width={10}
				height={9}
				center={O}
				gridOpacity={0.12}
				axis={{ opacity: 0.35 }}
			>
				<Lattice
					matrix={map}
					stroke={roles.accent}
					strokeWidth={0.03}
					opacity={0.75}
				/>
				<LinearImage
					matrix={map}
					of={X_AXIS}
					stroke={roles.foreground}
					strokeWidth={0.04}
				/>
				<LinearImage
					matrix={map}
					of={Y_AXIS}
					stroke={roles.foreground}
					strokeWidth={0.04}
				/>
				<LinearImage
					matrix={map}
					of="unitSquare"
					fill={roles.highlight}
					fillOpacity={0.3}
					stroke={roles.highlight}
					strokeWidth={0.035}
				/>
			</NumberPlane>
			<DecimalNumber
				value={area}
				x={areaX}
				y={areaY}
				fontSize={0.36}
				decimalPlaces={2}
			/>
			<BasisVectors
				origin={O}
				matrix={map}
				iColor={roles.positive}
				jColor={roles.negative}
				strokeWidth={0.07}
				labels
				iLabel={<MathTex tex="\hat{\imath}" fontSize={0.45} halo />}
				jLabel={<MathTex tex="\hat{\jmath}" fontSize={0.45} halo />}
			/>
			<Matrix
				values={matrixRows(R)}
				center={{ x: 3.75, y: 2.4 }}
				fontSize={0.55}
				opacity={showR}
			/>
			<Matrix
				values={matrixRows(A)}
				{...byColumn}
				center={aCenter}
				fontSize={0.55}
				opacity={showA}
			/>
			<MathTex
				tex="="
				fontSize={0.55}
				at={{ x: 3.55, y: -0.1 }}
				opacity={showProduct}
			/>
			<Matrix
				values={matrixRows(RA)}
				{...byColumn}
				center={{ x: 5.25, y: -0.1 }}
				fontSize={0.55}
				opacity={showProduct}
			/>
			<MathTex
				tex="\det ="
				fontSize={0.5}
				at={{ x: 5.0, y: -2.7 }}
				anchor="right"
			/>
			<DecimalNumber
				value={area}
				x={5.2}
				y={-2.7}
				align="left"
				fontSize={0.5}
				color={roles.highlight}
			/>
		</>
	);
}

export default function LinearTransformation() {
	return (
		<Stage units={16} aspect={16 / 9}>
			<Scene />
		</Stage>
	);
}
