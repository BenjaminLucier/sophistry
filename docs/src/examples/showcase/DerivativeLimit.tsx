import {
	type Animation,
	derive,
	draggable,
	draw,
	fadeIn,
	fadeOut,
	graphParam,
	hold,
	parallel,
	type Readable,
	roles,
	sequence,
	track,
	valueTo,
} from "@sophistry/core";
import {
	Axes,
	DecimalNumber,
	Dot,
	FunctionGraph,
	Line,
	Stage,
	usePlayer,
	useScene,
} from "@sophistry/solidjs";
import { MathTex } from "@sophistry/solidjs/latex";
import { onCleanup, onSettled } from "solid-js";

export const meta = {
	title: "The derivative as a limit",
	description:
		"A secant through two points on a curve turns into the tangent as the second point slides in, and the tangent's slope traces the derivative below.",
};

const f = (x: number) => (x * x * x) / 6 - x;
const df = (x: number) => (x * x) / 2 - 1;
const slopeOf = (x: number, h: number) => (f(x + h) - f(x)) / h;

const X_RANGE: [number, number, number] = [-3.2, 3.2, 1];
const X_MIN = -2.8;
const X_MAX = 2.8;
const START_X = 0.4;
const START_H = 2;
const LAST_H = 0.0005;
const PLOT = { width: 10.4, x: -2.6 };

/** The line through `(x, y)` with slope `m`, long enough to cross the plot. */
function lineThrough(x: number, y: number, m: number) {
	return [
		{ x: x - 8, y: y - 8 * m },
		{ x: x + 8, y: y + 8 * m },
	] as const;
}

function Scene() {
	const { play, signal } = usePlayer();
	const reduced = useScene().reducedMotion.peek();

	// The whole picture is a function of these tracks.
	const shown = track(reduced ? 1 : 0); // axes and curve drawn
	const px = track(START_X); // where P sits
	const squeeze = track(reduced ? 1 : 0); // 0: Δx = START_H, 1: Δx ≈ 0
	const secant = track(0); // opacity of the secant picture
	const tangent = track(reduced ? 1 : 0); // opacity of the tangent picture
	const below = track(reduced ? 1 : 0); // opacity of the lower plot's marks
	const traced = track(reduced ? X_MAX : X_MIN); // how far f' is drawn

	// Q slows as it closes in, so the last digits of the slope have time to settle.
	const h = derive(squeeze, (s) => START_H * (1 - s) ** 1.6 + LAST_H);
	const p = derive(px, (x) => ({ x, y: f(x) }));
	const q = derive([px, h], (x, dx) => ({ x: x + dx, y: f(x + dx) }));
	const corner = derive([px, h], (x, dx) => ({ x: x + dx, y: f(x) }));
	const slope = derive([px, h], slopeOf);
	const line = derive([px, slope], (x, m) => lineThrough(x, f(x), m));
	const lineFrom = derive(line, (l) => l[0]);
	const lineTo = derive(line, (l) => l[1]);
	// The Δ legs and their labels fade as they become too short to read.
	const legs = derive(
		[secant, h],
		(o, dx) => o * Math.max(0, Math.min(1, (dx - 0.15) / 0.5)),
	);
	const dxLabelAt = derive([px, h], (x, dx) => ({ x: x + dx / 2, y: f(x) }));
	const dyLabelAt = derive([px, h], (x, dx) => ({
		x: x + dx,
		y: (f(x) + f(x + dx)) / 2,
	}));
	const qOpacity = derive([secant, h], (o, dx) => o * Math.min(1, dx / 0.12));
	const deltaWords = derive(tangent, (t) => 1 - t);
	const pd = derive(px, (x) => ({ x, y: df(x) }));
	const domain = derive(
		traced,
		(end) => [X_MIN, Math.max(X_MIN + 1e-3, end)] as [number, number],
	);
	// A dashed drop from P to its slope below, split at the gap between plots.
	const topFoot = derive(px, (x) => ({ x, y: -2 }));
	const bottomHead = derive(px, (x) => ({ x, y: 3.5 }));
	const guideOpacity = derive(below, (o) => o * 0.5);
	const traceOpacity = derive(traced, (end) => (end > X_MIN + 0.01 ? 1 : 0));

	// One script run at a time; a drag aborts it and idling restarts it.
	let run: AbortController | undefined;
	/** Stops the current run and returns a player for the next one. */
	function begin() {
		run?.abort();
		const own = new AbortController();
		run = own;
		return (...animations: Animation[]) =>
			play(sequence(...animations), { signal: own.signal });
	}

	async function script() {
		const go = begin();
		if (
			shown.peek() < 1 &&
			(await go(draw(shown, { duration: 1.8 }))) === "aborted"
		)
			return;
		// Leave whatever a reader left behind, then start the beat over.
		const reset = parallel(
			fadeOut(tangent, { duration: 0.6 }),
			fadeOut(below, { duration: 0.6 }),
			valueTo(px, START_X, { duration: 1 }),
		);
		if ((await go(reset)) === "aborted") return;
		while (!signal.aborted) {
			traced.set(X_MIN);
			squeeze.set(0);
			if (
				(await go(
					fadeIn(secant, { duration: 0.8 }),
					hold(1.2),
					valueTo(squeeze, 1, { duration: 4, easing: "inOut" }),
					hold(0.6),
					parallel(
						fadeIn(tangent, { duration: 0.9 }),
						fadeOut(secant, { duration: 0.9 }),
					),
					hold(1.4),
					valueTo(px, X_MIN, { duration: 1.6 }),
					fadeIn(below, { duration: 0.6 }),
					parallel(
						valueTo(px, X_MAX, { duration: 6, easing: "inOut" }),
						valueTo(traced, X_MAX, { duration: 6, easing: "inOut" }),
					),
					hold(2),
					parallel(
						fadeOut(tangent, { duration: 0.8 }),
						fadeOut(below, { duration: 0.8 }),
						valueTo(px, START_X, { duration: 1.6 }),
					),
					hold(0.4),
				)) === "aborted"
			)
				return;
		}
	}

	// The reader takes P: show the tangent and the whole derivative, and come
	// back to the script after a few idle seconds.
	async function takeOver() {
		const go = begin();
		secant.set(0);
		squeeze.set(1);
		tangent.set(1);
		below.set(1);
		traced.set(X_MAX);
		shown.set(1);
		if (reduced) return;
		if ((await go(hold(4))) === "done" && !signal.aborted) void script();
	}

	const handle = draggable(px, {
		param: graphParam(f, { range: [X_MIN, X_MAX], step: 0.1 }),
		onDragStart: () => void takeOver(),
		onDrag: () => void takeOver(),
	});

	onSettled(() => {
		if (!reduced) void script();
	});
	onCleanup(() => run?.abort());

	const label = (tex: string, y: number, opacity?: Readable<number>) => (
		<MathTex
			tex={tex}
			fontSize={0.5}
			at={{ x: 6.0, y }}
			anchor="right"
			opacity={opacity}
		/>
	);
	const value = (
		of: Readable<number>,
		y: number,
		opacity?: Readable<number>,
	) => (
		<DecimalNumber
			value={of}
			x={6.2}
			y={y}
			align="left"
			fontSize={0.5}
			reserveSign
			color={roles.highlight}
			opacity={opacity}
		/>
	);

	return (
		<>
			<Axes
				xRange={X_RANGE}
				yRange={[-2, 2, 1]}
				width={PLOT.width}
				height={4.4}
				center={{ x: PLOT.x, y: 2.05 }}
				axis={{ numbers: false }}
				xLabel={<MathTex tex="x" fontSize={0.4} />}
				yLabel={<MathTex tex="f(x)" fontSize={0.4} />}
				progress={shown}
			>
				<FunctionGraph
					function={f}
					stroke={roles.accent}
					strokeWidth={0.06}
					progress={shown}
				/>
				<Line
					from={p}
					to={topFoot}
					dash={[0.08, 0.1]}
					stroke={roles.muted}
					opacity={guideOpacity}
				/>
				<Line
					from={lineFrom}
					to={lineTo}
					stroke={roles.series(3)}
					strokeWidth={0.045}
					opacity={secant}
				/>
				<Line
					from={lineFrom}
					to={lineTo}
					stroke={roles.highlight}
					strokeWidth={0.05}
					opacity={tangent}
				/>
				<Line
					from={p}
					to={corner}
					stroke={roles.muted}
					dash={[0.1, 0.08]}
					opacity={legs}
				/>
				<Line
					from={corner}
					to={q}
					stroke={roles.muted}
					dash={[0.1, 0.08]}
					opacity={legs}
				/>
				<MathTex
					tex="\Delta x"
					fontSize={0.34}
					at={dxLabelAt}
					anchor="top"
					offset={0.12}
					halo
					opacity={legs}
				/>
				<MathTex
					tex="\Delta y"
					fontSize={0.34}
					at={dyLabelAt}
					anchor="left"
					offset={0.12}
					halo
					opacity={legs}
				/>
				<Dot
					center={q}
					radius={0.1}
					color={roles.series(3)}
					opacity={qOpacity}
				/>
				<Dot
					center={p}
					radius={0.13}
					color={roles.foreground}
					label="point P on the curve"
					{...handle}
				/>
			</Axes>
			<Axes
				xRange={X_RANGE}
				yRange={[-1.5, 3.5, 1]}
				width={PLOT.width}
				height={3.4}
				center={{ x: PLOT.x, y: -2.6 }}
				axis={{ numbers: false }}
				xLabel={<MathTex tex="x" fontSize={0.4} />}
				yLabel={<MathTex tex="f'(x)" fontSize={0.4} />}
				progress={shown}
			>
				<FunctionGraph
					function={df}
					domain={domain}
					opacity={traceOpacity}
					stroke={roles.highlight}
					strokeWidth={0.06}
				/>
				<Line
					from={bottomHead}
					to={pd}
					dash={[0.08, 0.1]}
					stroke={roles.muted}
					opacity={guideOpacity}
				/>
				<Dot
					center={pd}
					radius={0.11}
					color={roles.highlight}
					opacity={below}
				/>
			</Axes>
			{label("\\Delta x =", 3, secant)}
			{value(h, 3, secant)}
			{label("\\dfrac{\\Delta y}{\\Delta x} =", 1.5, deltaWords)}
			{label("\\dfrac{dy}{dx} =", 1.5, tangent)}
			{value(slope, 1.5)}
			<MathTex
				tex={"f'(x) = \\lim_{\\Delta x \\to 0} \\dfrac{\\Delta y}{\\Delta x}"}
				fontSize={0.45}
				at={{ x: 5.6, y: -2.2 }}
				opacity={below}
			/>
		</>
	);
}

export default function DerivativeLimit() {
	return (
		<Stage units={16} aspect={16 / 9}>
			<Scene />
		</Stage>
	);
}
