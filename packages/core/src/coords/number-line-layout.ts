import type {
	Point,
	Range,
	RangeTransition,
	Scale,
	ScaleSpec,
	ScaleTicks,
	TimeZone,
	WeightedTick,
} from "../geometry/index.js";
import {
	axisTicks,
	currentRange,
	isRangeTransition,
	resolveScale,
	spacedTicks,
	thinTickLabels,
	tickStep,
	transitionTicks,
} from "../geometry/index.js";
import { samePoint } from "../geometry/lerp.js";
import type { Readable } from "../reactive/index.js";
import { derive } from "../reactive/index.js";
import type { CompositeContext } from "../scene/composite.js";
import { measuresText } from "../scene/fonts.js";
import type { ShapeProps } from "../scene/shape.js";
import { shapeProps } from "../scene/shape.js";
import type { TextNodeProps } from "../scene/text.js";
import { text } from "../scene/text.js";
import type { SceneNode } from "../scene/types.js";
import { arrow } from "../shapes/arrow.js";
import { line } from "../shapes/line.js";
import { flatColor } from "../spec/gradient.js";
import { ORIGIN } from "../spec/layout.js";
import { measureLabel } from "../spec/metrics.js";
import {
	anchoredLabelProps,
	axisLabelFormatter,
	DEFAULT_NUMBER_FONT_SIZE,
	DEFAULT_NUMBER_GAP,
	DEFAULT_TICK_SIZE,
	numberStyle,
	type TickLabel,
	type TickLabelFormatter,
} from "./axis-labels.js";
import type { CoordinateSystem } from "./coords.js";
import { createPhases, crossingValue, publishCoords } from "./coords.js";
import { sameRange } from "./grid-lines.js";
import { holdLabelNode, placeLabelNode } from "./label-content.js";
import type { NumberLineProps } from "./number-line.js";

/** Spacing, in scene units, at which a tick fading in or out mid-rescale is gone (whole at twice it). */
const TICK_MIN_GAP = 0.15;

/** Minor ticks read as subdivisions, so they are visibly shorter. */
const MINOR_TICK_RATIO = 0.55;
export const DEFAULT_TIP_LENGTH = 0.24;

/** Line, then ticks, then numbers — the order you would draw an axis in. */
const PHASES = 3;

/**
 * The shape props a number line hands straight to its line and ticks: every
 * one but the transform (the line places itself) and `progress` (spent in
 * phases).
 */
export type NumberLineStyleProps = Omit<
	ShapeProps,
	"x" | "y" | "rotation" | "scale" | "origin" | "progress"
>;

/** The shape-prop keys a number line passes through to its line and ticks. */
export const STYLE_KEYS = (
	Object.keys(shapeProps) as (keyof ShapeProps)[]
).filter(
	(key) =>
		key !== "x" &&
		key !== "y" &&
		key !== "rotation" &&
		key !== "scale" &&
		key !== "origin" &&
		key !== "progress",
) as (keyof NumberLineStyleProps)[];

/** The cached layout of a transition's two ends, compared by value. */
interface EndLayout {
	from: Range;
	to: Range;
	/** Everything else the layout read, compared element by element. */
	inputs: readonly unknown[];
	fromTicks: ScaleTicks;
	toTicks: ScaleTicks;
	fromNumbers: number[];
	toNumbers: number[];
	fromFormat: TickLabelFormatter;
	toFormat: TickLabelFormatter;
	fromOnly: Set<number>;
	toOnly: Set<number>;
}

/** What a number line keeps between updates. */
interface NumberLineState {
	phase: (index: number) => Readable<number>;
	/** `progress` for the numbers: written whole once their phase starts. */
	numbersShown: Readable<number>;
	coordsFor: (
		min: number,
		max: number,
		step: number | undefined,
		centerX: number,
		centerY: number,
		length: number,
		rotation: number,
		scale: ScaleSpec | undefined,
		base: number | undefined,
		timeZone: TimeZone | undefined,
	) => { coords: CoordinateSystem; pointFor: (value: number) => Point };
	ends: EndLayout | null;
	/** The axis line: a `line`, or an `arrow` with `tip`. */
	axisLine: SceneNode | null;
	/** Each number's own opacity (before the reveal) and its bound opacity. */
	numberFades: Map<
		number,
		{ own: number | undefined; bound: Readable<number | undefined> }
	>;
	/** The nodes a node-making `tickFormat` returned, by value, kept so it runs once per value. */
	numberNodes: Map<number, SceneNode>;
	/** What `numberNodes` was made from; a change throws them away. */
	numberNodesFrom: readonly unknown[];
}

/** Whether two input lists are the same, element by element. */
function sameInputs(a: readonly unknown[], b: readonly unknown[]): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
	return true;
}

/** The mapping and coordinate system of one line frame. Immutable. */
function lineCoords(
	min: number,
	max: number,
	step: number | undefined,
	centerX: number,
	centerY: number,
	length: number,
	rotation: number,
	scale: ScaleSpec | undefined,
	base: number | undefined,
	timeZone: TimeZone | undefined,
): { coords: CoordinateSystem; pointFor: (value: number) => Point } {
	const range: Range = step === undefined ? [min, max] : [min, max, step];
	const mapping: Scale = resolveScale(scale, range, base, timeZone);
	const cos = Math.cos(rotation);
	const sin = Math.sin(rotation);
	const pointFor = (value: number): Point => {
		const along = (mapping.toUnit(value) - 0.5) * length;
		return { x: centerX + along * cos, y: centerY + along * sin };
	};
	const valueAt = (point: Point): number => {
		const along = (point.x - centerX) * cos + (point.y - centerY) * sin;
		return mapping.fromUnit(length === 0 ? 0 : along / length + 0.5);
	};
	const start = pointFor(min);
	const end = pointFor(max);
	const area = {
		minX: Math.min(start.x, end.x),
		minY: Math.min(start.y, end.y),
		maxX: Math.max(start.x, end.x),
		maxY: Math.max(start.y, end.y),
	};
	const crossing = { x: crossingValue(range), y: 0 };
	const coords: CoordinateSystem = Object.freeze({
		// A number line has no second axis, so the y component is always 0 and any
		// y handed to `coordsToPoint` is ignored rather than quietly displacing the point.
		coordsToPoint: (x: number) => pointFor(x),
		pointToCoords: (point: Point) => ({ x: valueAt(point), y: 0 }),
		xRange: () => range,
		yRange: (): Range => [0, 0],
		// The line itself is the only axis, so the crossing is the point on it
		// nearest zero — the same rule `axes` uses, with no second range.
		crossing: () => ({ ...crossing }),
		area: () => ({ ...area }),
	});
	return { coords, pointFor };
}

function createState(ctx: CompositeContext<NumberLineProps>): NumberLineState {
	const phase = createPhases(ctx.prop("progress"), PHASES, ctx.prop("phases"));
	return {
		phase,
		numbersShown: derive(phase(2), (shown) => (shown > 0 ? 1 : 0)),
		coordsFor: ctx.memo(lineCoords),
		ends: null,
		axisLine: null,
		numberFades: new Map(),
		numberNodes: new Map(),
		numberNodesFrom: [],
	};
}

/** The shape props passed through, as they stand. */
function styleOf(props: Readonly<NumberLineProps>): NumberLineStyleProps {
	const style: Record<string, unknown> = {};
	for (const key of STYLE_KEYS) style[key] = props[key];
	return style as NumberLineStyleProps;
}

/**
 * Builds (or brings up to date) the line's children: the axis line, the
 * major and minor ticks, the numbers, then the caller's children, in
 * that order. Kept nodes are rewritten in place; writing an unchanged
 * prop costs nothing.
 */
function layout(
	ctx: CompositeContext<NumberLineProps>,
	state: NumberLineState,
	given: Range | RangeTransition,
): SceneNode[] {
	const props = ctx.props;
	const theme = ctx.theme;
	const fontEpoch = measuresText(ctx);
	const fontFamily = theme.defaults.fontFamily;
	const style = styleOf(props);

	/** The range shown now: `range` itself, or a transition's blend. */
	const range = currentRange(given, props.scale, props.base);
	const rotation = props.rotation ?? 0;
	const center = props.center ?? ORIGIN;
	const length = props.length;
	const { coords, pointFor } = state.coordsFor(
		range[0],
		range[1],
		range[2],
		center.x,
		center.y,
		length,
		rotation,
		props.scale,
		props.base,
		props.timeZone,
	);
	publishCoords(ctx, coords);

	/** Unit normal, pointing "up" from the line in its own frame. */
	const normal = { x: -Math.sin(rotation), y: Math.cos(rotation) };
	const start = pointFor(range[0]);
	const end = pointFor(range[1]);

	/**
	 * Both tick sequences from one call, so they come from the same rule as a
	 * plot's grid lines: the scale's own ticks when it has them (a log axis
	 * subdivides by decade, a time axis by calendar), uniform steps otherwise.
	 */
	const ticksFor = (at: Range) =>
		axisTicks(resolveScale(props.scale, at, props.base, props.timeZone), at, {
			step: props.step,
			minorTickCount: props.minorTickCount,
		});

	/**
	 * A value's text for measuring: what the formatter writes, or nothing for a
	 * node, which is kept (by value) for the number that shows it.
	 */
	const textOfLabel = (format: TickLabelFormatter, value: number): string => {
		const kept = state.numberNodes.get(value);
		if (kept && !kept.disposed) return "";
		const made = format(value, props.decimalPlaces);
		if (typeof made === "string") return made;
		state.numberNodes.set(value, made);
		return "";
	};

	/** `values` without `numbersToExclude`. */
	const withoutExcluded = (values: number[], at: Range): number[] => {
		const excluded = props.numbersToExclude;
		if (!excluded || excluded.length === 0) return values;
		const tolerance = tickStep(at, { step: props.step }) * 1e-6;
		return values.filter(
			(value) => !excluded.some((skip) => Math.abs(skip - value) <= tolerance),
		);
	};

	/**
	 * The numbers that fit at range `at`: measured along the line (a label's
	 * width on a horizontal axis, its height on a vertical one) and thinned by
	 * parity until no two neighbours touch. Dates and long numbers crowd an
	 * axis long before ticks do.
	 */
	const thinnedAt = (values: number[], at: Range): number[] => {
		if (
			props.numberOverlap === false ||
			props.numbersToInclude !== undefined ||
			values.length < 2
		)
			return values;
		const fontSize = props.numberFontSize ?? DEFAULT_NUMBER_FONT_SIZE;
		const metrics = numberStyle(fontSize, fontFamily);
		const cos = Math.cos(rotation);
		const sin = Math.sin(rotation);
		const mapping = resolveScale(props.scale, at, props.base, props.timeZone);
		const format = axisLabelFormatter(props, at);
		const along = (value: number) => (mapping.toUnit(value) - 0.5) * length;
		const extent = (value: number) => {
			const width = measureLabel(textOfLabel(format, value), metrics).width;
			return Math.abs(cos) * width + Math.abs(sin) * fontSize * 1.2;
		};
		const kept = thinTickLabels(
			values.map(along),
			values.map(extent),
			fontSize * 0.4,
		);
		return kept.length === values.length
			? values
			: kept.map((i) => values[i] as number);
	};

	/**
	 * The majors that get a number at range `at`: thinned for overlap over every major, then the
	 * excluded ones dropped, so leaving out the origin's "0" keeps 2, 4, 6 rather than shifting
	 * the thinning onto 1, 3, 5.
	 */
	const numbersAt = (majors: readonly number[], at: Range): number[] =>
		props.numbers === false
			? []
			: withoutExcluded(
					thinnedAt([...new Set(props.numbersToInclude ?? majors)], at),
					at,
				);

	/**
	 * A transition's one-end numbers faded by the room they have on this frame: each end's
	 * numbers are thinned for that end's spacing, so mid-way the end being squeezed (the old
	 * axis's 2, 4, 6, 8 as 0..10 grows to 0..100) would pile up. Each fades out as the gap to
	 * a neighbour on its own end closes, and is gone by the time they touch.
	 */
	const crowdFaded = (
		ticks: WeightedTick[],
		ends: EndLayout,
		at: Range,
		text: (value: number) => string,
	): WeightedTick[] => {
		if (props.numberOverlap === false || props.numbersToInclude !== undefined)
			return ticks;
		const fontSize = props.numberFontSize ?? DEFAULT_NUMBER_FONT_SIZE;
		const metrics = numberStyle(fontSize, fontFamily);
		const cos = Math.abs(Math.cos(rotation));
		const sin = Math.abs(Math.sin(rotation));
		const mapping = resolveScale(props.scale, at, props.base, props.timeZone);
		const along = (value: number) => mapping.toUnit(value) * length;
		const extent = (value: number) =>
			cos * measureLabel(text(value), metrics).width + sin * fontSize * 1.2;
		const gap = fontSize * 0.4;
		return ticks.map((tick) => {
			const own = ends.fromOnly.has(tick.value)
				? ends.fromNumbers
				: ends.toOnly.has(tick.value)
					? ends.toNumbers
					: undefined;
			if (!own || tick.weight <= 0) return tick;
			const index = own.indexOf(tick.value);
			const here = along(tick.value);
			const width = extent(tick.value);
			let clearance = Number.POSITIVE_INFINITY;
			for (const next of [own[index - 1], own[index + 1]]) {
				if (next === undefined) continue;
				const room = Math.abs(along(next) - here) - (width + extent(next)) / 2;
				clearance = Math.min(clearance, room);
			}
			const fit = Math.min(1, Math.max(0, clearance / gap));
			return fit >= 1 ? tick : { value: tick.value, weight: tick.weight * fit };
		});
	};

	let majorTicks: WeightedTick[];
	let minorTicks: WeightedTick[];
	let numberTicks: WeightedTick[];
	/** A value's label as the formatter writes it, once per value when it makes nodes. */
	let writeLabel: (value: number) => TickLabel;
	const formatInputs = [props.tickFormat, props.decimalPlaces, fontEpoch];
	if (!sameInputs(state.numberNodesFrom, formatInputs)) {
		for (const kept of state.numberNodes.values()) kept.dispose();
		state.numberNodes.clear();
		state.numberNodesFrom = formatInputs;
	}
	const labelOf = (value: number): TickLabel => {
		const kept = state.numberNodes.get(value);
		if (kept && !kept.disposed) return kept;
		const made = writeLabel(value);
		if (typeof made !== "string") state.numberNodes.set(value, made);
		return made;
	};
	/** A label's text: what spacing is measured by (a node has none). */
	const labelText = (value: number): string => {
		const label = labelOf(value);
		return typeof label === "string" ? label : "";
	};

	if (isRangeTransition(given)) {
		/**
		 * A transition's two ends, compared by value: a caller usually writes
		 * `{ from: [0, 10], to: [0, 100], t: blend() }` inline, so the objects
		 * are new every frame while the ends are not — and everything measured
		 * at the ends (their ticks, their thinned numbers) is measured once per
		 * transition, not once per frame.
		 */
		const inputs = [
			props.scale,
			props.base,
			props.timeZone,
			props.step,
			props.minorTickCount,
			props.numbers,
			props.numbersToInclude,
			props.numbersToExclude,
			props.numberOverlap,
			props.numberFontSize,
			props.decimalPlaces,
			props.tickFormat,
			rotation,
			length,
			fontFamily,
			fontEpoch,
		];
		let ends = state.ends;
		if (
			!ends ||
			!sameRange(ends.from, given.from) ||
			!sameRange(ends.to, given.to) ||
			!sameInputs(ends.inputs, inputs)
		) {
			const fromTicks = ticksFor(given.from);
			const toTicks = ticksFor(given.to);
			const fromNumbers = numbersAt(fromTicks.majors, given.from);
			const toNumbers = numbersAt(toTicks.majors, given.to);
			ends = {
				from: given.from,
				to: given.to,
				inputs,
				fromTicks,
				toTicks,
				fromNumbers,
				toNumbers,
				fromFormat: axisLabelFormatter(props, given.from),
				toFormat: axisLabelFormatter(props, given.to),
				fromOnly: new Set(fromNumbers.filter((v) => !toNumbers.includes(v))),
				toOnly: new Set(toNumbers.filter((v) => !fromNumbers.includes(v))),
			};
			state.ends = ends;
		}
		const at = ends;
		const t = given.t;
		// Ticks partway in or out make way where the squeezed end bunches them.
		const mapping = resolveScale(
			props.scale,
			range,
			props.base,
			props.timeZone,
		);
		const along = (value: number) => mapping.toUnit(value) * length;
		majorTicks = spacedTicks(
			transitionTicks(at.fromTicks.majors, at.toTicks.majors, t, range),
			along,
			TICK_MIN_GAP,
		);
		minorTicks = spacedTicks(
			transitionTicks(at.fromTicks.minors, at.toTicks.minors, t, range),
			along,
			TICK_MIN_GAP,
		);
		numberTicks = transitionTicks(at.fromNumbers, at.toNumbers, t, range);
		/**
		 * How numbers are written during a transition: by the ends' formatters —
		 * never the blended range's, whose tick step (and so a format string's
		 * precision) changes as it runs, rewriting labels mid-way: a number only
		 * the old axis has keeps the old formatting, one only the new axis has
		 * takes the new, and one both have switches once, at the midpoint, if
		 * the two write it differently.
		 */
		writeLabel = (value) => {
			const useFrom = at.fromOnly.has(value)
				? true
				: at.toOnly.has(value)
					? false
					: t < 0.5;
			return (useFrom ? at.fromFormat : at.toFormat)(
				value,
				props.decimalPlaces,
			);
		};
		numberTicks = crowdFaded(numberTicks, at, range, labelText);
	} else {
		state.ends = null;
		const ticks = ticksFor(range);
		const full = (value: number) => ({ value, weight: 1 });
		majorTicks = ticks.majors.map(full);
		minorTicks = ticks.minors.map(full);
		numberTicks = numbersAt(ticks.majors, range).map(full);
		const format = axisLabelFormatter(props, range);
		writeLabel = (value) => format(value, props.decimalPlaces);
	}

	/** A tick's `opacity`: the axis's own, dimmed by the tick's fade. */
	const fadeOf = (weight: number) =>
		weight >= 1 ? props.opacity : (props.opacity ?? 1) * weight;
	/** A number's `opacity`: its tick's, times `numberOpacity`. */
	const numberFadeOf = (tick: WeightedTick) => {
		const own = props.numberOpacity?.(tick.value);
		const fade = fadeOf(tick.weight);
		return own === undefined || own === 1
			? fade
			: (fade ?? 1) * Math.min(1, Math.max(0, own));
	};

	const tickSize = props.tickSize ?? DEFAULT_TICK_SIZE;
	const minorSize = props.minorTickSize ?? tickSize * MINOR_TICK_RATIO;

	/** Ticks straddle the line, so a tick is two half-lengths of `normal`. */
	const tickEnds = (value: number, size: number): [Point, Point] => {
		const at = pointFor(value);
		return [
			{ x: at.x - normal.x * size, y: at.y - normal.y * size },
			{ x: at.x + normal.x * size, y: at.y + normal.y * size },
		];
	};

	/** "Below" the line in its own frame — the negative normal, rotated with it. */
	const numberDirection = props.numberDirection ?? {
		x: -normal.x,
		y: -normal.y,
	};

	/**
	 * Numbers inherit an explicitly-set stroke colour so an accent-coloured axis
	 * reads as one object, but never inherit `"none"` — that would hide them.
	 * A gradient-stroked axis falls back too: text takes one colour, and picking
	 * a point on someone else's ramp to be that colour would be a guess.
	 */
	const stroke = flatColor(props.stroke, "none", theme);
	const labelColor = stroke !== "none" ? stroke : theme.palette.foreground;

	const wantsArrow = props.tip === true;
	const lineProps = {
		...style,
		from: samePoint(state.axisLine?.get("from" as never), start),
		to: samePoint(state.axisLine?.get("to" as never), end),
		progress: state.phase(0),
	};
	if (state.axisLine && (state.axisLine.type === "Arrow") !== wantsArrow) {
		state.axisLine.dispose();
		state.axisLine = null;
	}
	if (wantsArrow) {
		const arrowProps = {
			...lineProps,
			tipShape: props.tipShape ?? "triangle",
			tipLength: props.tipLength ?? DEFAULT_TIP_LENGTH,
		};
		if (state.axisLine) state.axisLine.update(arrowProps as never);
		else state.axisLine = arrow.create(arrowProps);
	} else if (state.axisLine) state.axisLine.update(lineProps as never);
	else state.axisLine = line.create(lineProps);

	// Keyed by value: a tick both ends share is the same node all the way
	// through, so it slides rather than being torn down and rebuilt.
	const tickNodes = (slot: string, ticks: WeightedTick[], size: number) =>
		ctx.list(slot, props.ticks === false ? [] : ticks, {
			key: (tick) => tick.value,
			create: (tick) => {
				const [from, to] = tickEnds(tick.value, size);
				return line.create({
					...style,
					from,
					to,
					opacity: fadeOf(tick.weight),
					progress: state.phase(1),
				});
			},
			update: (node, tick) => {
				const [from, to] = tickEnds(tick.value, size);
				node.update({
					...style,
					from: samePoint(node.get("from"), from),
					to: samePoint(node.get("to"), to),
					opacity: fadeOf(tick.weight),
				});
			},
		});
	const majors = tickNodes("majors", majorTicks, tickSize);
	const minors = tickNodes("minors", minorTicks, minorSize);

	const gap = (props.numberGap ?? DEFAULT_NUMBER_GAP) + tickSize;
	const fontSize = props.numberFontSize ?? DEFAULT_NUMBER_FONT_SIZE;
	/**
	 * A number's bound opacity: faded in whole rather than written on (a
	 * number half written reads as another number, "30" as "3"), so it
	 * follows the numbers' phase. Rebound only when its own fade changes.
	 */
	const fades = new Map<
		number,
		{ own: number | undefined; bound: Readable<number | undefined> }
	>();
	const opacityOf = (tick: WeightedTick) => {
		const own = numberFadeOf(tick);
		const previous = state.numberFades.get(tick.value);
		const entry =
			previous && Object.is(previous.own, own)
				? previous
				: {
						own,
						bound: derive(state.phase(2), (shown) =>
							shown >= 1 ? own : (own ?? 1) * shown,
						),
					};
		fades.set(tick.value, entry);
		return entry.bound;
	};
	const numberOptions = (tick: WeightedTick, content: string) => ({
		text: content,
		at: pointFor(tick.value),
		direction: numberDirection,
		gap,
		fontSize,
		color: labelColor,
		zIndex: props.zIndex,
		halo: props.numberHalo,
	});
	/** One number, as text or as the node the formatter made (held in a group), placed at its tick. */
	const placeNumber = (node: SceneNode, tick: WeightedTick) => {
		const content = labelOf(tick.value);
		if (typeof content === "string") {
			(node as SceneNode<TextNodeProps>).update({
				...anchoredLabelProps(numberOptions(tick, content)),
				opacity: opacityOf(tick),
				progress: state.numbersShown,
			});
			return;
		}
		(node as SceneNode<{ opacity?: number }>).set("opacity", opacityOf(tick));
		placeLabelNode(ctx, node, content, {
			anchor: { at: pointFor(tick.value), direction: numberDirection, gap },
			reason: "tickFormat",
		});
	};
	const numbers = ctx.list<WeightedTick, SceneNode>("numbers", numberTicks, {
		key: (tick) =>
			typeof labelOf(tick.value) === "string"
				? tick.value
				: `node:${tick.value}`,
		create: (tick) => {
			const content = labelOf(tick.value);
			const node: SceneNode =
				typeof content === "string"
					? text.create({ text: "" })
					: holdLabelNode(content);
			placeNumber(node, tick);
			return node;
		},
		update: placeNumber,
	});
	// Nodes made for values that got no number are not kept.
	const shown = new Set(numberTicks.map((tick) => tick.value));
	for (const [value, made] of state.numberNodes) {
		if (shown.has(value)) continue;
		if (!made.parent) made.dispose();
		state.numberNodes.delete(value);
	}
	state.numberFades = fades;

	return [state.axisLine, ...majors, ...minors, ...numbers, ...ctx.children];
}

/**
 * The number line's setup and update, over a way of reading its range (a
 * preset fills in its own default).
 */
export function numberLineOptions(
	rangeOf: (props: Readonly<NumberLineProps>) => Range | RangeTransition,
) {
	const states = new WeakMap<object, NumberLineState>();
	return {
		setup: (ctx: CompositeContext<NumberLineProps>) => {
			const state = createState(ctx);
			states.set(ctx.node, state);
			return layout(ctx, state, rangeOf(ctx.props));
		},
		update: (_changed: unknown, ctx: CompositeContext<NumberLineProps>) =>
			layout(ctx, states.get(ctx.node) as NumberLineState, rangeOf(ctx.props)),
	};
}
