import type { SceneNode } from "@sophistry/core";
import { track, valueTo } from "@sophistry/core";
import { Axes, FunctionGraph, Stage, usePlayer } from "@sophistry/solidjs";
import { CurveLabel } from "@sophistry/solidjs/latex";
import { onSettled } from "solid-js";

export const meta = {
	title: "Curve labels",
	description:
		"Formulas sit beside a curve, pushed off along its normal, and one slides along the graph with its x.",
};

export default function CurveLabels() {
	const { play } = usePlayer();
	const graph = track<SceneNode | undefined>(undefined);
	const x = track(0.6);

	onSettled(() => {
		void play(valueTo(x, 5.4, { duration: 6, easing: "smooth" }));
	});

	return (
		<Stage units={14}>
			<Axes xRange={[0, 6.5, 1]} yRange={[-1, 3.5, 1]} width={10} height={5.5}>
				<FunctionGraph
					function={(t) => Math.sin(t) + t / 3}
					ref={(node) => graph.set(node)}
				/>
				<CurveLabel
					graph={graph}
					x={x}
					tex="f(x) = \sin x + \tfrac{x}{3}"
					fontSize={0.4}
				/>
				<CurveLabel
					graph={graph}
					x={1.9}
					tex="\text{local max}"
					fontSize={0.3}
					offset={0.25}
				/>
			</Axes>
		</Stage>
	);
}
