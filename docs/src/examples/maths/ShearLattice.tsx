import { derive, track, valueTo } from "@sophistry/core";
import {
	lerpFromIdentity,
	linearMap,
	matrixRows,
} from "@sophistry/core/geometry";
import {
	Lattice,
	LinearImage,
	NumberPlane,
	Stage,
	usePlayer,
} from "@sophistry/solidjs";
import { Matrix } from "@sophistry/solidjs/latex";
import { onSettled } from "solid-js";

export const meta = {
	title: "A shear on the lattice",
	description:
		"The integer lattice, the unit circle's image and the matrix itself, all driven by one animated matrix. The grid fills the whole view, and the shear entry is highlighted.",
};

const SHEAR = linearMap([
	[1, 0.8],
	[0, 1],
]);

export default function ShearLattice() {
	const { play } = usePlayer();
	const t = track(0);
	// One readable map feeds the lattice, the ellipse and the matrix readout.
	const map = derive(t, (progress) => lerpFromIdentity(SHEAR, progress));

	onSettled(() => {
		void play(valueTo(t, 1, { duration: 2.5 }));
	});

	return (
		<Stage units={16}>
			<NumberPlane
				xRange={[-4, 4, 1]}
				yRange={[-3, 3, 1]}
				width={8}
				height={6}
				center={{ x: -2.5, y: 0 }}
				gridOpacity={0.12}
			>
				<Lattice matrix={map} />
				<LinearImage
					matrix={map}
					of="unitSquare"
					fill="#58c4dd"
					fillOpacity={0.25}
				/>
				<LinearImage matrix={map} of="unitCircle" strokeWidth={0.05} />
			</NumberPlane>
			<Matrix
				values={derive(map, matrixRows)}
				digits={2}
				fontSize={0.8}
				highlight={{ entries: [[0, 1]] }}
				center={{ x: 5.2, y: 0 }}
			/>
		</Stage>
	);
}
