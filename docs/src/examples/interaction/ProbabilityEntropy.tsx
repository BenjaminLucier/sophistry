import { derive, roles, track } from "@sophistry/core";
import { PartitionBar, Rect, Stage, Text } from "@sophistry/solidjs";

export const meta = {
	title: "A probability vector that drives an entropy readout",
	description:
		"Drag a divider to move probability between two neighbours. The shares always sum to one, snap to 0.05, and the entropy below follows them.",
};

const bits = (probabilities: number[]) =>
	-probabilities.reduce((sum, p) => (p > 0 ? sum + p * Math.log2(p) : sum), 0);

export default function ProbabilityEntropy() {
	const probabilities = track([0.5, 0.3, 0.2]);
	const entropy = derive(probabilities, bits);
	const maximum = Math.log2(3);
	const meterLength = 6;
	const filled = derive(entropy, (h) => (h / maximum) * meterLength);

	return (
		<Stage units={10}>
			<PartitionBar
				values={probabilities}
				step={0.05}
				min={0.05}
				length={7.5}
				center={{ x: 0, y: 1.1 }}
				labels={(p, i) => `p${i + 1} = ${p.toFixed(2)}`}
				labelFontSize={0.34}
			/>
			<Rect
				from={{ x: -3, y: -1.35 }}
				to={{ x: 3, y: -1.65 }}
				fill={roles.grid}
				stroke="none"
			/>
			<Rect
				from={{ x: -3, y: -1.35 }}
				to={derive(filled, (length) => ({ x: -3 + length, y: -1.65 }))}
				fill={roles.highlight}
				stroke="none"
			/>
			<Text
				text={derive(
					entropy,
					(h) => `H(p) = ${h.toFixed(2)} bits of ${maximum.toFixed(2)}`,
				)}
				y={-0.8}
				fontSize={0.5}
			/>
			<Text
				text="drag a divider, or focus it and use the arrow keys"
				y={-2.5}
				fontSize={0.26}
				color={roles.muted}
			/>
		</Stage>
	);
}
