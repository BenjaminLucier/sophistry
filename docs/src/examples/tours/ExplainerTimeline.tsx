import {
	createClock,
	derive,
	draw,
	fadeIn,
	hold,
	parallel,
	roles,
	sequence,
	track,
	valueTo,
} from "@sophistry/core";
import type { MathTexNode, MathTransformNode } from "@sophistry/core/latex";
import {
	Arc,
	Circle,
	Dot,
	Line,
	Plot,
	Stage,
	Text,
	usePlayer,
	useTrackValue,
} from "@sophistry/solidjs";
import { MathTex, MathTransform } from "@sophistry/solidjs/latex";
import { onSettled } from "solid-js";

export const meta = {
	title: "Explainer: a timeline you can scrub",
	description:
		"The whole explainer on one timeline, with captions, chapter buttons and a slider that seeks it.",
};

const R = 1.8;
const CENTER = { x: -3.4, y: 0 };
const WAVE_X = -1.2;
const SPREAD = 0.8;
const FORMULA = { x: 2.3, y: 2.5 };
const INK = { y: roles.highlight, θ: roles.accent };

export default function ExplainerTimeline() {
	const clock = createClock();
	const drawn = track(0);
	const shown = track(0);
	const written = track(0);
	const blend = track(0);
	const theta = track(0);

	const dot = derive(theta, (a) => ({
		x: CENTER.x + R * Math.cos(a),
		y: R * Math.sin(a),
	}));
	const foot = derive(dot, (p) => ({ x: p.x, y: 0 }));
	const tip = derive(theta, (a) => ({
		x: WAVE_X + SPREAD * a,
		y: R * Math.sin(a),
	}));

	// One title per step; a chapter starts where the steps before it end.
	const steps = [
		{ title: "Draw the circle", anim: draw(drawn, { duration: 1.2 }) },
		{
			title: "Name the radius and the height",
			anim: parallel(
				fadeIn(shown, { duration: 0.6 }),
				draw(written, { duration: 1.4 }),
			),
		},
		{
			title: "Turn to a right angle",
			anim: sequence(
				valueTo(theta, Math.PI / 2, { duration: 2, easing: "smooth" }),
				hold(0.4),
			),
		},
		{
			title: "Read off the value",
			anim: sequence(valueTo(blend, 1, { duration: 1.4 }), hold(1.4)),
		},
		{
			title: "Trace the wave",
			anim: parallel(
				valueTo(blend, 0, { duration: 1 }),
				valueTo(theta, 2 * Math.PI, { duration: 4.5, easing: "smooth" }),
			),
		},
	];
	let at = 0;
	const chapters = steps.map((step) => {
		const chapter = { title: step.title, start: at };
		at += step.anim.duration;
		return chapter;
	});

	const tl = usePlayer().timeline(sequence(...steps.map((s) => s.anim)), {
		clock,
	});
	const chapter = derive(
		tl.time,
		(t) => chapters.filter((c) => t >= c.start).pop() ?? chapters[0],
	);
	const time = useTrackValue(tl.time);
	const playing = useTrackValue(tl.playing);
	const current = useTrackValue(chapter);

	let plain: MathTexNode | undefined;
	let morph: MathTransformNode | undefined;
	onSettled(() => {
		void Promise.all([plain?.ready(), morph?.ready()]).then(
			() => tl.play(),
			() => {},
		);
	});

	return (
		<div>
			<Stage
				units={12}
				clock={clock}
				label="An explainer on a timeline: a point turns on a circle and traces a sine wave"
			>
				<Line
					from={{ x: -5.5, y: 0 }}
					to={{ x: 5.2, y: 0 }}
					stroke={roles.grid}
				/>
				<Circle
					center={CENTER}
					radius={R}
					stroke={roles.grid}
					progress={drawn}
				/>
				<Arc
					center={CENTER}
					radius={0.6}
					angle={theta}
					stroke={roles.accent}
					opacity={shown}
				/>
				<Line from={CENTER} to={dot} stroke={roles.accent} opacity={shown} />
				<Line from={dot} to={foot} stroke={roles.highlight} opacity={shown} />
				<Line
					from={dot}
					to={tip}
					stroke={roles.muted}
					dash={[0.1, 0.1]}
					opacity={shown}
				/>
				<Plot
					function={(a) => ({ x: WAVE_X + SPREAD * a, y: R * Math.sin(a) })}
					domain={derive(
						theta,
						(end) => [0, Math.max(end, 1e-3)] as [number, number],
					)}
					stroke={roles.highlight}
				/>
				<Dot center={dot} color={roles.accent} opacity={shown} />
				<Dot center={tip} color={roles.highlight} opacity={shown} />
				<MathTex
					tex="y = \sin\theta"
					fontSize={0.8}
					{...FORMULA}
					progress={written}
					partFill={INK}
					visible={derive(blend, (b) => b === 0)}
					ref={(node) => (plain = node)}
				/>
				<MathTransform
					from="y = \sin\theta"
					to="y = \sin\,90^{\circ} = 1"
					fontSize={0.8}
					{...FORMULA}
					blend={blend}
					partFill={(part) => INK[part.char as keyof typeof INK]}
					visible={derive([blend, written], (b, w) => b > 0 && w === 1)}
					ref={(node) => (morph = node)}
				/>
				<Text
					text={derive(chapter, (c) => c.title)}
					y={-2.8}
					fontSize={0.4}
					color={roles.muted}
				/>
			</Stage>
			<div
				style={{
					display: "flex",
					gap: "0.75rem",
					"align-items": "center",
					"margin-top": "0.5rem",
				}}
			>
				<button
					type="button"
					style={{ "min-width": "5rem" }}
					onClick={() => (playing() ? tl.pause() : void tl.play())}
				>
					{playing() ? "Pause" : "Play"}
				</button>
				<div style={{ flex: "1", position: "relative" }}>
					<input
						type="range"
						aria-label="Timeline position"
						min={0}
						max={tl.duration}
						step="any"
						value={time()}
						style={{ width: "100%" }}
						onInput={(e) => {
							tl.pause();
							tl.seek(Number(e.currentTarget.value));
						}}
					/>
					<div style={{ position: "relative", height: "1.6rem" }}>
						{chapters.map((c, i) => (
							<button
								type="button"
								title={c.title}
								aria-label={`Jump to: ${c.title}`}
								aria-current={current() === c ? "step" : undefined}
								style={{
									position: "absolute",
									// The slider's 1rem thumb centres half a thumb in from each end, so each
									// mark sits on that run, centred on its point.
									left: `calc(0.5rem + (100% - 1rem) * ${c.start / tl.duration})`,
									transform: "translateX(-50%)",
									"font-size": "0.75rem",
									padding: "0 0.4rem",
									"font-weight": current() === c ? "700" : "400",
								}}
								onClick={() => {
									tl.pause();
									tl.seek(c.start);
								}}
							>
								{i + 1}
							</button>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}
