import {
	Axes,
	DashedLine,
	FunctionGraph,
	LabeledDot,
	Stage,
} from "@sophistry/solidjs";

export const meta = {
	title: "Coordinate plane",
	description:
		"Everything inside Axes is placed in data units: plot a function, then put a dashed line and a labelled point at (2, 4) by writing exactly that.",
};

export default function CoordinatePlane() {
	return (
		<Stage units={10}>
			<Axes
				xRange={[-3, 3, 1]}
				yRange={[0, 9, 3]}
				width={8}
				height={4.5}
				xLabel="x"
				yLabel="y"
			>
				<FunctionGraph function={(x) => x * x} />
				<DashedLine from={{ x: 2, y: 0 }} to={{ x: 2, y: 4 }} />
				<LabeledDot center={{ x: 2, y: 4 }} minRadius={0.22} text="P" />
			</Axes>
		</Stage>
	);
}
