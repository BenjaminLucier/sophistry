import {
	axisX,
	derive,
	draggable,
	toBounds,
	trackPoint,
} from "@sophistry/core";
import { logGamma, normalPdf } from "@sophistry/core/geometry";
import {
	Axes,
	Dot,
	FunctionGraph,
	Stage,
	Text,
	useTheme,
} from "@sophistry/solidjs";
import { Bars, RuleX } from "@sophistry/solidjs/charts";

export const meta = {
	title: "Binomial PMF with a normal overlay",
	description:
		"Bars, a normal curve and a mean rule share one Axes in data units. Drag the dot along the x axis to move the mean: the bars are the binomial probabilities for n = 20 trials, the curve its normal approximation.",
};

const trials = 20;

const binomialPmf = (k: number, p: number) =>
	Math.exp(
		logGamma(trials + 1) -
			logGamma(k + 1) -
			logGamma(trials - k + 1) +
			k * Math.log(p) +
			(trials - k) * Math.log(1 - p),
	);

export default function BinomialNormalMean() {
	const theme = useTheme();
	const palette = () => theme().palette;
	// The mean n·p: the handle rides near the top, at a fixed height.
	const mean = trackPoint(8, 0.27);
	const probability = derive(mean, (at) => at.x / trials);
	const pmf = derive(probability, (p) =>
		Array.from({ length: trials + 1 }, (_, k) => ({
			k,
			probability: binomialPmf(k, p),
		})),
	);
	const normal = derive(probability, (p) => {
		const sd = Math.sqrt(trials * p * (1 - p));
		return (x: number) => normalPdf(x, trials * p, sd);
	});

	return (
		<Stage units={14}>
			<Axes
				xRange={[-1, 21, 5]}
				yRange={[0, 0.3, 0.1]}
				width={11}
				height={5.4}
				xLabel="k"
				yLabel="probability"
			>
				<Bars
					data={pmf}
					category="k"
					value="probability"
					barWidth={0.8}
					color={palette().series[0]}
					fillOpacity={0.55}
				/>
				<FunctionGraph
					function={normal}
					stroke={palette().series[1]}
					strokeWidth={0.05}
				/>
				<RuleX
					data={derive(mean, (at) => [at.x])}
					dash={[0.12, 0.1]}
					color={palette().muted}
				/>
				<Dot
					center={mean}
					radius={0.17}
					color={palette().series[1]}
					label="mean"
					{...draggable(mean, {
						constrain: [
							axisX(),
							toBounds({ minX: 1, maxX: 19, minY: 0.27, maxY: 0.27 }),
						],
						step: { x: 0.5, y: 0 },
					})}
				/>
			</Axes>
			<Text
				text={derive(
					mean,
					(at) =>
						`n = ${trials}   p = ${(at.x / trials).toFixed(2)}   mean = ${at.x.toFixed(1)}`,
				)}
				y={3.6}
				fontSize={0.34}
			/>
			<Text
				text="drag the dot to move the mean"
				y={-3.6}
				color={palette().muted}
				fontSize={0.26}
			/>
		</Stage>
	);
}
