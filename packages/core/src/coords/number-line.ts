/**
 * `numberLine`: a single axis, its ticks and its numbers (Manim's
 * `NumberLine`), and `unitInterval`, its preset over `[0, 1]`.
 */

import type {
	Point,
	Range,
	RangeTransition,
	ScaleSpec,
	TickFormatterSpec,
	TimeZone,
	TipShape,
} from "../geometry/index.js";
import { defineComposite } from "../scene/composite.js";
import { Invalidate } from "../scene/context.js";
import { shapeProps } from "../scene/shape.js";
import type { TextHalo } from "../scene/text.js";
import type {
	PropDescriptor,
	PropsDescriptor,
	SceneNode,
} from "../scene/types.js";
import type { Vec2 } from "../spec/layout.js";
import {
	DEFAULT_NUMBER_FONT_SIZE,
	DEFAULT_NUMBER_GAP,
	DEFAULT_TICK_SIZE,
	type TickLabelFormatter,
} from "./axis-labels.js";
import type { NumberLineStyleProps } from "./number-line-layout.js";
import {
	DEFAULT_TIP_LENGTH,
	numberLineOptions,
	STYLE_KEYS,
} from "./number-line-layout.js";

/**
 * Props for {@link numberLine}. Style props (`stroke`, `strokeWidth`, `opacity`, `zIndex`, ...) come from the shape props and apply to the line and its ticks.
 *
 * @category Coordinate systems & graphs
 */
export interface NumberLineProps extends NumberLineStyleProps {
	/**
	 * Data range as `[min, max, step?]` — Manim's `x_range`. The optional step
	 * is the major tick spacing; if omitted a readable step is chosen.
	 *
	 * Or a transition, `{ from, to, t }`, to animate the domain from one
	 * track: the line maps through the range blended at `t`
	 * (`interpolateRange`), and its ticks and numbers cross-fade by value
	 * (`transitionTicks`) — those on both axes stay and slide, the old axis's
	 * fade out, the new one's fade in. Each end's numbers are thinned for that
	 * end's spacing, so nothing pops mid-way.
	 */
	range: Range | RangeTransition;
	/**
	 * How values map along the line: `"linear"` (the default), `"log"`,
	 * `"sqrt"`, `"symlog"`, `"time"`/`"utc"` (epoch milliseconds), or a `Scale`
	 * of your own. `"log"` needs a wholly positive range. A scale with its own
	 * ticks (log takes decades, time takes calendar intervals) ignores
	 * `step`, and `minorTickCount` can only switch its minors off with `0`; a
	 * log axis draws the 2..9 minors of each decade unless told otherwise.
	 */
	scale?: ScaleSpec;
	/**
	 * Log base. Only meaningful when `scale` is `"log"`.
	 * @default 10
	 */
	base?: number;
	/**
	 * The time zone a `"time"`/`"utc"` axis reads in: an IANA name
	 * (`"America/New_York"`), `"UTC"` or `"local"`. Its ticks land on that
	 * zone's midnights, month starts and hours, through daylight saving
	 * time, and its numbers are its wall-clock times. Omitted, `"utc"` reads
	 * in UTC and `"time"` in the viewer's zone. Only meaningful on a time
	 * scale; the data stays instants either way.
	 */
	timeZone?: TimeZone;
	/** Length of the whole line in scene units. */
	length: number;
	/** Centre of the line: the *midpoint of the range* lands here, not zero. */
	center?: Point;
	/** Radians, anticlockwise. `Math.PI / 2` is a vertical axis. */
	rotation?: number;
	/**
	 * Draw tick marks.
	 * @default true
	 */
	ticks?: boolean;
	/**
	 * Half-length of a major tick.
	 * @default 0.1
	 */
	tickSize?: number;
	/** Major tick spacing in data units, overriding the one in `range`. */
	step?: number;
	/**
	 * Subdivisions drawn *between* consecutive major ticks. None by default on
	 * a uniform axis; a log axis defaults to its scale's own minors (2..9 per
	 * decade), and `0` switches them off.
	 */
	minorTickCount?: number;
	/** Half-length of a minor tick. Defaults to 55% of `tickSize`. */
	minorTickSize?: number;
	/** Defaults to true — an unlabelled axis is rarely what you meant. */
	numbers?: boolean;
	/** Exactly these values get a number, instead of the major ticks. */
	numbersToInclude?: number[];
	/** Data values that get no number even if they are major ticks. */
	numbersToExclude?: number[];
	/**
	 * Scales a number's opacity, 0..1, on top of the axis's own and a range
	 * transition's fade: `(value) => (value === 0 ? 0.5 : 1)`. A number at 0
	 * is invisible but still laid out (unlike `numbersToExclude`, it keeps its
	 * place in overlap thinning), so a label can fade without the others
	 * moving. Called on every update. Defaults to 1 for every number.
	 */
	numberOpacity?: (value: number) => number;
	/** Fixed width for every number. Omitted, each is written as short as it can be. */
	decimalPlaces?: number;
	/**
	 * How a tick's number is written: a built-in name (`"plain"`, `"si"`,
	 * `"scientific"`, `"percent"`, `"piMultiple"`), a format string (a
	 * d3-format specifier such as `",.2f"`, `".0%"` or `"$.2s"`; a
	 * d3-time-format one such as `"%b %Y"` on a time axis), or your own
	 * `(value, decimalPlaces?) => string`, or one that returns a scene node
	 * instead (`(value) => mathTex.create({ tex: ... })`), which is placed beside
	 * its tick: the formatter runs once per tick value and its nodes are kept.
	 * A node does not take part in overlap thinning, and the box of an `axes`
	 * keeps no room for it. `decimalPlaces` is passed through, so
	 * `formatTick(value, decimalPlaces)` gives the default text to decorate (the
	 * hook `complexPlane` uses to turn 2 into "2i"). Defaults to `"plain"`.
	 */
	tickFormat?: TickFormatterSpec | TickLabelFormatter;
	/**
	 * Font size of the numbers.
	 * @default 0.3
	 */
	numberFontSize?: number;
	/**
	 * Drop numbers that would overlap their neighbours, keeping every second
	 * (then fourth, ...) so the survivors stay evenly spaced. Ignored when
	 * `numbersToInclude` names the numbers. Defaults to true.
	 */
	numberOverlap?: boolean;
	/**
	 * Gap between the tick's outer end and the number.
	 * @default 0.14
	 */
	numberGap?: number;
	/**
	 * Which side the numbers sit on. Below by default, carried round by `rotation`.
	 * @default "below"
	 */
	numberDirection?: Vec2;
	/**
	 * An outline in the background colour around each number (`true`, or a
	 * {@link TextHalo}), so numbers stay readable where they cross a filled
	 * layer. Defaults to none; `chart` turns it on over a covering layer.
	 */
	numberHalo?: boolean | TextHalo;
	/**
	 * Draw an arrow tip at the `range[1]` end.
	 * @default false
	 */
	tip?: boolean;
	/**
	 * Tip shape when `tip` is set.
	 * @default `"triangle"`
	 */
	tipShape?: TipShape;
	/**
	 * Tip length in scene units when `tip` is set.
	 * @default 0.24
	 */
	tipLength?: number;
	/**
	 * Reveal amount, 0..1, spent line, then ticks, then numbers.
	 * @default 1
	 */
	progress?: number;
	/**
	 * Whether `progress` is spent in phases (line, then ticks, then numbers).
	 * `false` draws all three at once.
	 * @default true
	 */
	phases?: boolean;
	/** Placed inside this line's coordinate context. */
	children?: readonly SceneNode[];
}

/**
 * The style props' descriptor entries, rerunning the composite's `update`
 * (which passes them on to its shapes) instead of a shape stage.
 */
function passThrough<P>(keys: readonly (keyof P)[], from: object) {
	const entries: Record<string, PropDescriptor<unknown>> = {};
	for (const key of keys) {
		const entry = (from as Record<string, PropDescriptor<unknown>>)[
			key as string
		] as PropDescriptor<unknown>;
		entries[key as string] = {
			default: entry.default,
			kind: entry.kind,
			invalidates: Invalidate.UPDATE,
		};
	}
	return entries as unknown as PropsDescriptor<Pick<P, (typeof keys)[number]>>;
}

/** The style-prop entries every axis composite shares. @internal */
export const numberLineStyleProps: PropsDescriptor<NumberLineStyleProps> =
	passThrough<NumberLineStyleProps>(STYLE_KEYS, shapeProps);

/** The number line's own props (everything but the range), for presets. */
const ownProps = {
	...numberLineStyleProps,
	scale: { invalidates: Invalidate.UPDATE },
	base: { default: 10, invalidates: Invalidate.UPDATE },
	timeZone: { invalidates: Invalidate.UPDATE },
	length: { invalidates: Invalidate.UPDATE },
	center: { invalidates: Invalidate.UPDATE },
	rotation: { default: 0, invalidates: Invalidate.UPDATE },
	ticks: { default: true, invalidates: Invalidate.UPDATE },
	tickSize: { default: DEFAULT_TICK_SIZE, invalidates: Invalidate.UPDATE },
	step: { invalidates: Invalidate.UPDATE },
	minorTickCount: { invalidates: Invalidate.UPDATE },
	minorTickSize: { invalidates: Invalidate.UPDATE },
	numbers: { default: true, invalidates: Invalidate.UPDATE },
	numbersToInclude: { invalidates: Invalidate.UPDATE },
	numbersToExclude: { invalidates: Invalidate.UPDATE },
	numberOpacity: { invalidates: Invalidate.UPDATE },
	decimalPlaces: { invalidates: Invalidate.UPDATE },
	tickFormat: { invalidates: Invalidate.UPDATE },
	numberFontSize: {
		default: DEFAULT_NUMBER_FONT_SIZE,
		invalidates: Invalidate.UPDATE,
	},
	numberOverlap: { default: true, invalidates: Invalidate.UPDATE },
	numberGap: { default: DEFAULT_NUMBER_GAP, invalidates: Invalidate.UPDATE },
	numberDirection: { invalidates: Invalidate.UPDATE },
	numberHalo: { invalidates: Invalidate.UPDATE },
	tip: { default: false, invalidates: Invalidate.UPDATE },
	tipShape: { default: "triangle", invalidates: Invalidate.UPDATE },
	tipLength: { default: DEFAULT_TIP_LENGTH, invalidates: Invalidate.UPDATE },
	// Children bind to the phases derived from it: no update needed.
	progress: { default: 1, invalidates: Invalidate.NONE },
	phases: { default: true, invalidates: Invalidate.NONE },
	children: { kind: "children", invalidates: Invalidate.NONE },
} satisfies Omit<PropsDescriptor<NumberLineProps>, "range">;

const numberLineLifecycle = numberLineOptions((props) => props.range);

/**
 * A single axis: a line, its ticks, and its numbers — Manim's `NumberLine`.
 * It publishes a coordinate system to its children (`coordsContext`;
 * `coordsOf(node)` from outside); the system's y is always 0.
 *
 * The range's midpoint sits at `center`. `rotation` is baked into the geometry
 * so numbers stay upright and `coordsToPoint` stays exact. `progress` is spent
 * line → ticks → numbers.
 *
 * @example
 * ```ts
 * import { coordsOf, createScene, numberLine } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * const axis = scene.add(numberLine.create({ range: [-5, 5, 1], length: 10 }));
 * coordsOf(axis)?.coordsToPoint(2);
 * ```
 * @see {@link axes} for a pair of lines with a shared plotting area.
 * @category Coordinates and plots
 */
export const numberLine = defineComposite<NumberLineProps>({
	name: "NumberLine",
	props: {
		...ownProps,
		range: { invalidates: Invalidate.UPDATE },
	},
	setup: numberLineLifecycle.setup,
	update: numberLineLifecycle.update,
});

/** @category Coordinate systems & graphs */
export type UnitIntervalProps = Omit<NumberLineProps, "range"> & {
	/** Overrides the preset's `[0, 1, 0.25]`. */
	range?: Range;
};

/** The preset's range, one array for good. */
const UNIT_RANGE: Range = [0, 1, 0.25];

const unitIntervalLifecycle = numberLineOptions(
	(props) => props.range ?? UNIT_RANGE,
);

/**
 * A {@link numberLine} preset over `[0, 1]` with a tick every 0.25, the axis
 * every parametrisation demo starts with. Pass `range` to override.
 *
 * @example
 * ```ts
 * import {
	createScene,
	unitInterval,
} from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.add(unitInterval.create({ length: 6 }));
 * ```
 *
 * @category Coordinates and plots
 */
export const unitInterval = defineComposite<UnitIntervalProps>({
	name: "UnitInterval",
	props: {
		...ownProps,
		range: { default: UNIT_RANGE, invalidates: Invalidate.UPDATE },
	},
	setup: unitIntervalLifecycle.setup as never,
	update: unitIntervalLifecycle.update as never,
});
