import type { SceneNode, Track } from "@sophistry/core";
import { coordsOf, derive, track, watch } from "@sophistry/core";
import {
	Axes,
	Dot,
	FunctionGraph,
	Line,
	Stage,
	Text,
	useScene,
	useTheme,
} from "@sophistry/solidjs";
import { onCleanup } from "solid-js";

export const meta = {
	title: "Small multiples with a shared cursor",
	description:
		"Four charts, each on its own stage, share one track for the cursor's x. Hover any of them and a vertical cursor and a dot appear at the same x on all four.",
};

const X_RANGE: [number, number] = [0, 10];
const Y_RANGE: [number, number] = [-1.5, 1.5];

const series = [
	{ name: "sin x", f: (x: number) => Math.sin(x) },
	{ name: "cos x", f: (x: number) => Math.cos(x) },
	{ name: "sin 2x", f: (x: number) => Math.sin(2 * x) },
	{ name: "damped", f: (x: number) => Math.exp(-x / 5) * Math.cos(3 * x) },
];

/** One chart. It reads the pointer on its own stage and writes the shared x. */
function Panel(props: {
	name: string;
	f: (x: number) => number;
	color: string;
	cursor: Track<number>;
}) {
	const scene = useScene();
	let plot: SceneNode | undefined;
	onCleanup(
		watch(scene.pointer, (pointer) => {
			const coords = plot && coordsOf(plot);
			if (!pointer || !coords) return;
			const { x, y } = coords.pointToCoords(pointer.scene);
			const inside =
				x >= X_RANGE[0] &&
				x <= X_RANGE[1] &&
				y >= Y_RANGE[0] &&
				y <= Y_RANGE[1];
			if (inside) props.cursor.set(x);
		}),
	);

	return (
		<>
			<Axes
				xRange={[X_RANGE[0], X_RANGE[1], 2]}
				yRange={[Y_RANGE[0], Y_RANGE[1], 1]}
				width={6.4}
				height={3.2}
				center={{ x: 0, y: -0.2 }}
				ref={(node) => {
					plot = node;
				}}
			>
				<FunctionGraph function={props.f} stroke={props.color} />
				<Line
					from={derive(props.cursor, (x) => ({ x, y: Y_RANGE[0] }))}
					to={derive(props.cursor, (x) => ({ x, y: Y_RANGE[1] }))}
					dash={[0.1, 0.1]}
				/>
				<Dot
					center={derive(props.cursor, (x) => ({ x, y: props.f(x) }))}
					radius={0.09}
					color={props.color}
				/>
			</Axes>
			<Text text={props.name} y={2.05} fontSize={0.4} />
		</>
	);
}

export default function SharedCursor() {
	const theme = useTheme();
	const cursor = track(3.2);

	return (
		<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem">
			{series.map((item, index) => (
				<Stage units={8}>
					<Panel
						name={item.name}
						f={item.f}
						color={theme().palette.series[index] ?? theme().palette.foreground}
						cursor={cursor}
					/>
				</Stage>
			))}
		</div>
	);
}
