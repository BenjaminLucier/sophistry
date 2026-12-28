import {
	fitCamera,
	functionGraph3D,
	type PlanePoint,
	track,
} from "@sophistry/core";
import {
	Stage,
	SurfaceGraph3D,
	SurfacePoint3D,
	useOrbitControls3D,
} from "@sophistry/solidjs";

export const meta = {
	title: "A surface z = f(x, y)",
	description:
		"One function of two variables becomes a surface with axes and a floor grid; drag the point along it.",
};

const f = (x: number, y: number) => Math.sin(x) * Math.cos(y);
const range = [-3, 3] as [number, number];

// The graph frames itself; the orbit controls need that same view as a track.
const bounds = functionGraph3D({
	function: f,
	xRange: range,
	yRange: range,
}).bounds;
const start = fitCamera(bounds, { direction: { x: 1, y: -1.4, z: 1.6 } });

function Graph() {
	const eye = track(start.eye);
	const at = track<PlanePoint>([1.2, 0.8]);
	useOrbitControls3D({ eye, target: start.target, up: "z" });

	return (
		<SurfaceGraph3D
			function={f}
			xRange={range}
			yRange={range}
			eye={eye}
			target={start.target}
			fillOpacity={0.92}
			ticks={{ step: 1 }}
		>
			<SurfacePoint3D
				at={at}
				levelCurve
				draggable
				label="point on the surface"
				onMove={(next) => at.set(next)}
			/>
		</SurfaceGraph3D>
	);
}

export default function SpaceSurface() {
	return (
		<Stage units={10}>
			<Graph />
		</Stage>
	);
}
