import type { TreeNodeSpec } from "@sophistry/core";
import { mathTex } from "@sophistry/core/latex";
import { Stage, Tree } from "@sophistry/solidjs";

export const meta = {
	title: "Probability tree",
	description:
		"Two draws from an urn of 2 red and 3 blue balls. Edge labels are formulas, nodes make room for them, and one root-to-leaf path is picked out in the highlight colour.",
};

/** The probability of each draw, as a formula over its edge. */
const fraction = (tex: string) => mathTex.create({ tex, fontSize: 0.34 });

function urnTree(): TreeNodeSpec {
	const draw = (id: string, tex: string, children?: TreeNodeSpec[]) => ({
		id,
		label: id.endsWith("R") ? "R" : "B",
		edgeLabel: fraction(tex),
		children,
	});
	return {
		id: "start",
		label: "draw",
		children: [
			draw("R", "\\frac{2}{5}", [
				draw("RR", "\\frac{1}{4}"),
				draw("RB", "\\frac{3}{4}"),
			]),
			draw("B", "\\frac{3}{5}", [
				draw("BR", "\\frac{2}{4}"),
				draw("BB", "\\frac{2}{4}"),
			]),
		],
	};
}

export default function ProbabilityTree() {
	const root = urnTree();
	return (
		<Stage units={11}>
			<Tree
				root={root}
				highlight={["start", "R", "RB"]}
				levelGap={1.3}
				siblingGap={0.5}
				nodeStyle={{ labelFontSize: 0.34 }}
			/>
		</Stage>
	);
}
