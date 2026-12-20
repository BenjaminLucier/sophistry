import { roles } from "@sophistry/core";
import { Stage, VennDiagram, VennRegion } from "@sophistry/solidjs";

export const meta = {
	title: "A Venn diagram with true areas",
	description:
		"A Venn diagram with circle areas proportional to set sizes, highlighting A and B but not C.",
};

export default function VennOverlap() {
	return (
		<Stage units={10}>
			<VennDiagram
				sets={[
					{ size: 12, label: "Rain" },
					{ size: 8, label: "Wind" },
					{ size: 5, label: "Hail" },
				]}
				overlaps={{ "A&B": 3.5, "A&C": 1.6, "B&C": 1.1 }}
				width={6}
				height={4}
				center={{ x: 0, y: -0.3 }}
				labelFontSize={0.4}
			>
				<VennRegion
					of={["A", "B"]}
					op="only"
					fill={roles.accent}
					fillOpacity={0.85}
					stroke={roles.foreground}
				/>
			</VennDiagram>
		</Stage>
	);
}
