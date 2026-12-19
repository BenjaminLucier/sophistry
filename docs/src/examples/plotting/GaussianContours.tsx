import { derive, track, valueTo } from "@sophistry/core";
import {
	Axes,
	ContourPlot,
	CovarianceEllipse,
	Region,
	Stage,
	Text,
	usePlayer,
} from "@sophistry/solidjs";
import { onSettled } from "solid-js";

export const meta = {
	title: "Gaussian contours",
	description:
		"Density contours of a bivariate normal as the correlation grows, with its 95% covariance ellipse and the shaded region x + y > 2.",
};

const varianceY = 1.5;

export default function GaussianContours() {
	const { play } = usePlayer();
	const correlation = track(0);

	onSettled(() => {
		void play(valueTo(correlation, 0.7, { duration: 3 }));
	});

	// Covariance [[1, c], [c, 1.5]] with c = rho * sqrt(1 * 1.5).
	const covariance = derive(correlation, (rho) => {
		const c = rho * Math.sqrt(varianceY);
		return [
			[1, c],
			[c, varianceY],
		] as const;
	});
	const density = derive(correlation, (rho) => {
		const c = rho * Math.sqrt(varianceY);
		const det = varianceY - c * c;
		return (x: number, y: number) =>
			Math.exp(-(varianceY * x * x - 2 * c * x * y + y * y) / (2 * det)) /
			(2 * Math.PI * Math.sqrt(det));
	});

	return (
		<Stage units={12}>
			<Axes
				xRange={[-4, 4, 1]}
				yRange={[-3, 3, 1]}
				width={9}
				height={6.2}
				xLabel="x"
				yLabel="y"
			>
				<Region where={(x, y) => x + y > 2} fill="tomato" fillOpacity={0.18} />
				<ContourPlot
					function={density}
					levels={[0.02, 0.05, 0.08, 0.11, 0.14, 0.17]}
					filled
					ramp="viridis"
					fillOpacity={0.35}
					labels
					labelFontSize={0.2}
				/>
				<CovarianceEllipse
					covariance={covariance}
					probability={0.95}
					dash={[0.12, 0.08]}
					stroke="#1f2937"
					strokeWidth={0.035}
				/>
			</Axes>
			<Text
				text={derive(correlation, (rho) => `correlation ${rho.toFixed(2)}`)}
				y={3.6}
			/>
		</Stage>
	);
}
