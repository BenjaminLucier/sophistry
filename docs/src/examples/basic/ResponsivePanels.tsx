import { BLUE, GREEN } from "@sophistry/core";
import {
	Axes,
	Box,
	FunctionGraph,
	Stage,
	Text,
	useResponsive,
} from "@sophistry/solidjs";

export const meta = {
	title: "Responsive panels",
	description:
		"Two graphs side by side that stack on a narrow screen: breakpoints on the box's style, a taller stage when they stack, and an Axes in each panel sized by the stage's width.",
};

/** One panel: a title over an Axes sized by the stage's width. */
function Panel(props: {
	title: string;
	color: string;
	function: (x: number) => number;
	yRange: [number, number, number];
}) {
	const width = useResponsive({ base: 13, 600: 6 });
	const height = useResponsive({ base: 7, 600: 5 });
	return (
		<Box
			style={{
				flex: 1,
				flexDirection: "column",
				alignItems: "center",
				gap: 24,
				padding: 32,
				background: "#16202e",
				borderRadius: 32,
			}}
		>
			<Text text={props.title} fontSize={52} fontWeight={700} />
			<Axes
				xRange={[-3, 3, 1]}
				yRange={props.yRange}
				width={width()}
				height={height()}
				axis={{ numbers: true }}
			>
				<FunctionGraph
					function={props.function}
					stroke={props.color}
					strokeWidth={0.06}
				/>
			</Axes>
		</Box>
	);
}

export default function ResponsivePanels() {
	return (
		// 3:4 below 600 px, so stacked panels get room; 16:9 from there.
		<Stage aspect={{ base: 3 / 4, 600: 16 / 9 }}>
			<Box
				style={{
					width: "100%",
					height: "100%",
					flexDirection: { base: "column", 600: "row" },
					gap: 48,
					padding: 48,
					color: "#e6edf5",
					fontSize: 36,
				}}
			>
				<Panel
					title="f(x) = x²"
					color={BLUE}
					function={(x) => x * x}
					yRange={[0, 9, 3]}
				/>
				<Panel
					title="f′(x) = 2x"
					color={GREEN}
					function={(x) => 2 * x}
					yRange={[-6, 6, 3]}
				/>
			</Box>
		</Stage>
	);
}
