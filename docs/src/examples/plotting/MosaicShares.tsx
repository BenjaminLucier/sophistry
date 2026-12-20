import { Mosaic } from "@sophistry/charts/solid";
import { draw, track } from "@sophistry/core";
import { Stage, usePlayer } from "@sophistry/solidjs";
import { onSettled } from "solid-js";

export const meta = {
	title: "Mosaic (Marimekko) chart",
	description:
		"Sales by region and product: column width is market share and tile area is sales.",
};

const regions = {
	Americas: [42, 30, 18],
	Europe: [25, 28, 12],
	Asia: [20, 14, 26],
};
const products = ["Phones", "Laptops", "Tablets"];
const sales = Object.entries(regions).flatMap(([region, units]) =>
	units.map((n, k) => ({ region, product: products[k], units: n })),
);

export default function MosaicShares() {
	const { play } = usePlayer();
	const progress = track(0);

	onSettled(() => {
		void play(draw(progress, { duration: 2.5 }));
	});

	return (
		<Stage units={10}>
			<Mosaic
				data={sales}
				x="region"
				y="product"
				value="units"
				width={8}
				height={4}
				center={{ x: 0, y: 0.4 }}
				shares
				progress={progress}
				tooltip
			/>
		</Stage>
	);
}
