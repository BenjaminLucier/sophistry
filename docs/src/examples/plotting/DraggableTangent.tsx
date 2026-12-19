import { derive, track } from "@sophistry/core";
import {
	Axes,
	FunctionGraph,
	GraphPoint,
	Stage,
	Tangent,
} from "@sophistry/solidjs";
import { MathTex } from "@sophistry/solidjs/latex";

export const meta = {
	title: "Draggable tangent",
	description:
		"Drag the point along the curve: the tangent runs to the edge of the plot, and its labels are typeset formulas.",
};

const f = (x: number) => Math.sin(x) + x / 3;

export default function DraggableTangent() {
	const x = track(1.2);
	const slope = derive(x, (value) => Math.cos(value) + 1 / 3);

	return (
		<Stage units={14}>
			<Axes
				xRange={[0, 6.5, 1]}
				yRange={[-1, 3.5, 1]}
				width={10}
				height={5.5}
				xLabel={<MathTex tex="x" fontSize={0.4} />}
				yLabel={<MathTex tex="f(x)" fontSize={0.4} />}
			>
				<FunctionGraph function={f} />
				<Tangent of={f} at={x} label={<MathTex tex="f'(x)" fontSize={0.4} />} />
				<GraphPoint of={f} x={x} range={[0, 6.5]} step={0.05} radius={0.14} />
			</Axes>
			<MathTex
				tex={derive(slope, (value) => `f'(x) = ${value.toFixed(2)}`)}
				fontSize={0.5}
				y={3.6}
			/>
		</Stage>
	);
}
