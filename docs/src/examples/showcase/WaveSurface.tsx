import { derive, forever, type Point3, track, valueTo } from "@sophistry/core";
import {
	Axes3D,
	Camera3D,
	Stage,
	SurfacePlot3D,
	useOrbitControls3D,
	usePlayer,
	useScene,
} from "@sophistry/solidjs";
import { onSettled } from "solid-js";

export const meta = {
	title: "Wave surface",
	description:
		"Two ripples spread across a surface and pass through each other; drag to orbit around it.",
};

/** Half the width of the sampled square, in world units. */
const SIZE = 3;
/** Where the two ripples start, on the floor. */
const SOURCES = [
	{ x: -1.1, z: -0.6 },
	{ x: 1.2, z: 0.8 },
];

function Waves() {
	const eye = track({ x: 5.8, y: 3.4, z: 6.9 });
	useOrbitControls3D({ eye });

	const phase = track(0);
	const { play } = usePlayer();
	onSettled(() => {
		// Relative steps continue from the last cycle, so the phase keeps growing and never jumps.
		void play(
			forever(
				valueTo(phase, (p) => p + 2 * Math.PI, {
					duration: 2.6,
					easing: "linear",
				}),
			),
		);
	});

	// A new function each frame makes the surface rebuild its faces with the new phase.
	const surface = derive(phase, (p) => (u: number, v: number): Point3 => {
		const x = (u - 0.5) * 2 * SIZE;
		const z = (v - 0.5) * 2 * SIZE;
		let y = 0;
		for (const s of SOURCES) {
			const r = Math.hypot(x - s.x, z - s.z);
			y += Math.cos(2.4 * r - p) * Math.exp(-0.35 * r);
		}
		return { x, y: 0.6 * y, z };
	});

	// The mesh takes plain colours, not roles: read them off the live theme.
	const theme = useScene().theme;
	const fill = derive(theme, (t) => t.palette.accent);
	const edges = derive(theme, (t) => t.palette.background);

	return (
		<Camera3D eye={eye}>
			<Axes3D length={SIZE + 0.4} />
			<SurfacePlot3D
				resolution={36}
				function={surface}
				fill={fill}
				fillOpacity={0.9}
				stroke={edges}
				strokeWidth={0.012}
			/>
		</Camera3D>
	);
}

export default function WaveSurface() {
	return (
		<Stage units={10} label="Two ripples crossing on a surface">
			<Waves />
		</Stage>
	);
}
