import { Axes, FunctionGraph, Stage, Text } from "@sophistry/solidjs";

export const meta = {
	title: "Piecewise function with holes and jumps",
	description:
		"A hole with its displaced point, a jump with open and closed limits, and dots at the domain ends.",
};

/** A line, a descending segment with a hole at 1, and a lower line after a jump at 3. */
const piecewise = (x: number) =>
	x < 1 ? x + 1 : x < 3 ? 3 - x : 2.5 - (x - 3) / 2;

export default function PiecewiseHolesAndJumps() {
	return (
		<Stage units={14}>
			<Axes xRange={[-1, 5, 1]} yRange={[-1, 4, 1]} width={10} height={6}>
				<FunctionGraph
					function={piecewise}
					holes={[1]}
					jumps={[3]}
					points={[{ x: 1, y: 0.5 }]}
					ends={{ start: "closed", end: "open" }}
					stroke="tomato"
					strokeWidth={0.06}
					markerRadius={0.1}
				/>
			</Axes>
			<Text text="hole at x = 1, jump at x = 3" y={3.7} fontSize={0.4} />
		</Stage>
	);
}
