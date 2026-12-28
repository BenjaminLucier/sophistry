import {
	derive,
	fitCamera,
	functionGraph3D,
	hold,
	parallel,
	rotateBy,
	sequence,
	track,
	valueTo,
} from "@sophistry/core";
import {
	Dot3D,
	Label3D,
	Stage,
	SurfaceGraph3D,
	usePlayer,
} from "@sophistry/solidjs";
import { onSettled } from "solid-js";

export const meta = {
	title: "Flying round the surface",
	description:
		"The camera orbits and dips while two labels stay upright, the same size and beside the points they name.",
};

const f = (x: number, y: number) => Math.sin(x) * Math.cos(y);
const range = [-3, 3] as [number, number];

const bounds = functionGraph3D({
	function: f,
	xRange: range,
	yRange: range,
}).bounds;
const start = fitCamera(bounds, { direction: { x: 1, y: -1.4, z: 1.6 } });
// The eye keeps its distance from the target and turns about the z axis.
const dx = start.eye.x - start.target.x;
const dy = start.eye.y - start.target.y;
const radius = Math.hypot(dx, dy);
const phase = Math.atan2(dy, dx);

const peak = { x: Math.PI / 2, y: 0, z: 1 };
const valley = { x: -Math.PI / 2, y: 0, z: -1 };

function Flight() {
	const { play, signal } = usePlayer();
	const angle = track(0);
	const lift = track(1);
	const eye = derive([angle, lift], (turn, rise) => ({
		x: start.target.x + radius * Math.cos(phase + turn),
		y: start.target.y + radius * Math.sin(phase + turn),
		z: start.eye.z * rise,
	}));

	onSettled(() => {
		void (async () => {
			while (!signal.aborted) {
				await play(
					parallel(
						rotateBy(angle, 2 * Math.PI, { duration: 12, easing: "linear" }),
						sequence(
							hold(2),
							valueTo(lift, 0.45, { duration: 3 }),
							hold(2),
							valueTo(lift, 1, { duration: 3 }),
						),
					),
				);
			}
		})();
	});

	return (
		<SurfaceGraph3D
			function={f}
			xRange={range}
			yRange={range}
			eye={eye}
			target={start.target}
			fillOpacity={0.7}
			ticks={{ step: 1 }}
		>
			<Dot3D center={peak} radius={0.1} />
			<Label3D at={{ ...peak, z: peak.z + 0.6 }} text="peak" />
			<Dot3D center={valley} radius={0.1} />
			<Label3D at={{ ...valley, z: valley.z + 0.6 }} text="valley" />
		</SurfaceGraph3D>
	);
}

export default function SpaceFlight() {
	return (
		<Stage units={10}>
			<Flight />
		</Stage>
	);
}
