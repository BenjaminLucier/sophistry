import { track } from "@sophistry/core";
import {
	fitCamera,
	functionGraph3D,
	type GraphPoint,
} from "@sophistry/core/3d";
import { Stage } from "@sophistry/solidjs";
import {
	SurfaceGraph3D,
	SurfacePoint3D,
	TangentPlane3D,
	useOrbitControls3D,
} from "@sophistry/solidjs/3d";

export const meta = {
	title: "Saddle with a tangent plane",
	description:
		"z = x² − y²: drag the point along the saddle to move its stem, shadow, level curve and tangent plane; drag the background to orbit.",
};

const saddle = (x: number, y: number) => x * x - y * y;

// The graph frames itself; the orbit controls need that same view as a track.
const bounds = functionGraph3D({
	f: saddle,
	xRange: [-1.5, 1.5],
	yRange: [-1.5, 1.5],
}).bounds;
const start = fitCamera(bounds, { direction: { x: 1, y: -1.4, z: 1 } });

function Saddle() {
	const eye = track(start.eye);
	const at = track<GraphPoint>([0.8, 0.4]);
	useOrbitControls3D({ eye, target: start.target, up: "z" });

	return (
		<SurfaceGraph3D
			f={saddle}
			xRange={[-1.5, 1.5]}
			yRange={[-1.5, 1.5]}
			eye={eye}
			target={start.target}
			fillOpacity={0.9}
		>
			<TangentPlane3D at={at} size={0.5} />
			<SurfacePoint3D
				at={at}
				levelCurve
				draggable
				label="point on the saddle"
				onMove={(next) => at.set(next)}
			/>
		</SurfaceGraph3D>
	);
}

export default function SaddleTangentPlane() {
	return (
		<Stage units={10}>
			<Saddle />
		</Stage>
	);
}
