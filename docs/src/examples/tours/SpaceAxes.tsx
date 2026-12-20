import { track } from "@sophistry/core";
import {
	Axes3D,
	Camera3D,
	Dot3D,
	Label3D,
	Line3D,
	Stage,
	useOrbitControls3D,
	Vector3D,
} from "@sophistry/solidjs";

export const meta = {
	title: "A point in space",
	description:
		"A camera whose eye is a track, three ticked axes and a point placed by its coordinates. Drag to orbit.",
};

const point = { x: 3, y: 2, z: 1 };
const foot = { x: 3, y: 0, z: 1 };

function Scene() {
	const eye = track({ x: 6, y: 4.5, z: 8 });
	// Dragging empty space writes `eye`; the camera is bound to it.
	useOrbitControls3D({ eye });

	return (
		<Camera3D eye={eye}>
			<Axes3D length={4} ticks />
			<Line3D from={point} to={foot} dash={[0.12, 0.1]} />
			<Vector3D to={point} />
			<Dot3D center={point} radius={0.12} shaded />
			<Label3D at={{ x: 3, y: 2.5, z: 1 }} text="(3, 2, 1)" />
		</Camera3D>
	);
}

export default function SpaceAxes() {
	return (
		<Stage units={10}>
			<Scene />
		</Stage>
	);
}
