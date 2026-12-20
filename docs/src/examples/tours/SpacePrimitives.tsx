import { draw, track } from "@sophistry/core";
import {
	Axes3D,
	Camera3D,
	Cone3D,
	Cube3D,
	Curve3D,
	Dot3D,
	Sphere3D,
	Stage,
	useOrbitControls3D,
	usePlayer,
	Vector3D,
} from "@sophistry/solidjs";
import { onSettled } from "solid-js";

export const meta = {
	title: "Solids and a curve",
	description:
		"The scene grows: a sphere, a cube and a cone sit in space, and a parametric helix draws itself between them.",
};

const point = { x: 3, y: 2, z: 1 };

function Scene() {
	const { play } = usePlayer();
	const eye = track({ x: 6, y: 4.5, z: 8 });
	const drawn = track(0);
	useOrbitControls3D({ eye });

	onSettled(() => {
		void play(draw(drawn, { duration: 3 }));
	});

	return (
		<Camera3D eye={eye}>
			<Axes3D length={4} ticks />
			<Vector3D to={point} />
			<Dot3D center={point} radius={0.12} shaded />
			<Sphere3D center={{ x: -2, y: 0.8, z: 0 }} radius={0.8} />
			<Cube3D center={{ x: 0, y: 0.5, z: -2 }} size={1} />
			<Cone3D center={{ x: -2.5, y: 0.6, z: 2.5 }} radius={0.6} height={1.2} />
			<Curve3D
				samples={160}
				progress={drawn}
				worldWidth={0.06}
				function={(t) => ({
					x: 1.6 * Math.cos(t * 4 * Math.PI) + 1,
					y: t * 3,
					z: 1.6 * Math.sin(t * 4 * Math.PI) + 1,
				})}
			/>
		</Camera3D>
	);
}

export default function SpacePrimitives() {
	return (
		<Stage units={10}>
			<Scene />
		</Stage>
	);
}
