/**
 * Range-brush gestures: wheel resizes, drags of an end or the span, and box
 * drags, over a chart's coordinate system and range tracks.
 */

import type {
	Animatable,
	DragParam,
	SceneNodeWheelEvent,
	ScenePointerEvent,
} from "@sophistry/core";
import { draggable } from "@sophistry/core";
import type { Point } from "@sophistry/core/geometry";
import {
	type BrushCell,
	type CoordsSource,
	WHEEL_LINE,
	WHEEL_PAGE,
} from "./brush-core.js";

/** One brushed axis: its two tracks and how they may move. */
export interface BrushAxis {
	axis: "x" | "y";
	from: BrushCell;
	to: BrushCell;
	bounds: () => readonly [number, number] | undefined;
	minSpan: () => number | undefined;
	/** Keep the ends on whole slots (a band axis). */
	snap: () => boolean;
}

/**
 * The rules one brushed axis's ends follow: where they may go, the
 * narrowest span, and snapping to whole categories.
 */
function brushRules(coords: CoordsSource, axis: BrushAxis) {
	const range = () =>
		axis.axis === "y" ? coords().yRange() : coords().xRange();
	const limits = (): [number, number] => {
		const [a, b] = axis.bounds() ?? range();
		const lo = Math.min(a, b);
		const hi = Math.max(a, b);
		// Whole slots only: a band axis's outer padding is no place to stop.
		return axis.snap()
			? [Math.ceil(lo - 1e-9), Math.floor(hi + 1e-9)]
			: [lo, hi];
	};
	const minSpan = () => {
		const given = axis.minSpan() ?? 0;
		return axis.snap() ? Math.max(1, Math.round(given)) : given;
	};
	/** `v` within `[lo, hi]`, `lo` winning when `hi < lo`. */
	const clamp = (v: number, lo: number, hi: number) =>
		Math.min(Math.max(v, lo), Math.max(lo, hi));
	/** A proposed end, settled: on a whole slot when snapping; a key press (pointer id -1) moves at least one slot. */
	const settle = (raw: number, origin: number, event: ScenePointerEvent) => {
		if (!axis.snap()) return raw;
		if (event.pointerId === -1 && Math.abs(raw - origin) > 1e-9) {
			const step = Math.max(1, Math.round(Math.abs(raw - origin)));
			return origin + Math.sign(raw - origin) * step;
		}
		return Math.round(raw);
	};
	const valueAt = (p: Point) => {
		const data = coords().pointToCoords(p);
		return axis.axis === "y" ? data.y : data.x;
	};
	/** A value's drawn position along the axis, in scene units. */
	const position = (v: number) => {
		const crossing = coords().crossing();
		return axis.axis === "y"
			? coords().coordsToPoint(crossing.x, v).y
			: coords().coordsToPoint(v, crossing.y).x;
	};
	/** The value drawn at a position along the axis. */
	const valueAtPosition = (at: number) => {
		const area = coords().area();
		return valueAt(
			axis.axis === "y"
				? { x: (area.minX + area.maxX) / 2, y: at }
				: { x: at, y: (area.minY + area.maxY) / 2 },
		);
	};
	/**
	 * The body moved so its `from` end is at `raw`, keeping the span (in drawn
	 * positions, so by ratio on a log axis) inside the limits. Snapped axes and
	 * ends with no drawn position keep the value span.
	 */
	const slide = (raw: number): [number, number] => {
		const from = axis.from.peek();
		const to = axis.to.peek();
		const [lo, hi] = limits();
		const pf = position(from);
		const pt = position(to);
		const pr = position(raw);
		const plo = position(lo);
		const phi = position(hi);
		const drawn =
			!axis.snap() &&
			[pf, pt, pr, plo, phi].every(Number.isFinite) &&
			plo !== phi;
		// Everything in one space: drawn positions where the scale gives them,
		// else values.
		const [sf, st, sr, s0, s1] = drawn
			? [pf, pt, pr, plo, phi]
			: [from, to, raw, lo, hi];
		const w = st - sf;
		const low = Math.min(s0, s1) - Math.min(0, w);
		const high = Math.max(s0, s1) - Math.max(0, w);
		const s = clamp(sr, low, high);
		const at = (q: number) => {
			// A limit met lands on it exactly.
			if (Math.abs(q - s0) < 1e-9) return lo;
			if (Math.abs(q - s1) < 1e-9) return hi;
			return drawn ? valueAtPosition(q) : q;
		};
		return [s === sr ? raw : at(s), at(s + w)];
	};
	return { limits, minSpan, clamp, settle, valueAt, slide };
}

/**
 * The wheel on a `rangeBrush`: grows or shrinks its span about the
 * cursor on every brushed axis (geometrically on a log axis), within the
 * limits and `minSpan`; a snapped axis moves a whole slot once the resize
 * accumulates. Returns whether the wheel was taken.
 *
 * @internal
 */
export function brushWheel(options: {
	coords: CoordsSource;
	axes: readonly BrushAxis[];
	speed?: () => number;
}) {
	const { coords } = options;
	const all = options.axes.map((axis) => ({
		axis,
		rules: brushRules(coords, axis),
		/** The resize a snapped axis has not shown yet, and the ends it applies to. */
		pending: { factor: 1, from: Number.NaN, to: Number.NaN },
	}));
	const position = (axis: "x" | "y", value: number) => {
		const crossing = coords().crossing();
		return axis === "x"
			? coords().coordsToPoint(value, crossing.y).x
			: coords().coordsToPoint(crossing.x, value).y;
	};
	const valueAt = (axis: "x" | "y", at: number) => {
		const area = coords().area();
		const data = coords().pointToCoords(
			axis === "x"
				? { x: at, y: (area.minY + area.maxY) / 2 }
				: { x: (area.minX + area.maxX) / 2, y: at },
		);
		return axis === "x" ? data.x : data.y;
	};
	return (event: SceneNodeWheelEvent): boolean => {
		const native = event.native;
		const unit =
			native.deltaMode === 1
				? WHEEL_LINE
				: native.deltaMode === 2
					? WHEEL_PAGE
					: 1;
		const dy = native.deltaY * unit;
		if (dy === 0) return true;
		// A pinch's deltas are a few units a step where a mouse notch is ~100.
		const rate = native.ctrlKey ? 0.01 : 0.002;
		const step = Math.exp(dy * rate * (options.speed?.() ?? 1));
		for (const { axis, rules, pending } of all) {
			const from = axis.from.peek();
			const to = axis.to.peek();
			const snap = axis.snap();
			if (pending.from !== from || pending.to !== to) pending.factor = 1;
			const factor = snap ? pending.factor * step : step;
			const pivot = event.local[axis.axis];
			const end = (value: number) =>
				valueAt(
					axis.axis,
					pivot + (position(axis.axis, value) - pivot) * factor,
				);
			let a = end(from);
			let b = end(to);
			if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
			const [lo, hi] = rules.limits();
			const min = rules.minSpan();
			if (Math.abs(b - a) < min) {
				// Out to `minSpan` about the value under the cursor, inside the limits.
				const at = Math.min(Math.max(valueAt(axis.axis, pivot), lo), hi);
				const sign = Math.sign(b - a) || Math.sign(to - from) || 1;
				a = at - (sign * min) / 2;
				b = at + (sign * min) / 2;
				const slide =
					Math.min(a, b) < lo
						? lo - Math.min(a, b)
						: Math.max(a, b) > hi
							? hi - Math.max(a, b)
							: 0;
				a += slide;
				b += slide;
			}
			a = Math.min(Math.max(a, lo), hi);
			b = Math.min(Math.max(b, lo), hi);
			if (snap) {
				a = Math.round(a);
				b = Math.round(b);
				if (Math.abs(b - a) < min - 1e-9) {
					// Rounded below the narrowest: keep what there was, and stop
					// winding the wheel up against it.
					pending.factor = 1;
					continue;
				}
				if (a === from && b === to) {
					// Not a whole slot yet: keep the resize for the next notch, but
					// only so much of it, so a brush pinned at its limits answers a
					// turn back at once.
					pending.factor = Math.min(4, Math.max(1 / 4, factor));
					pending.from = from;
					pending.to = to;
					continue;
				}
				pending.factor = 1;
			}
			if (a !== from) axis.from.set(a);
			if (b !== to) axis.to.set(b);
			pending.from = axis.from.peek();
			pending.to = axis.to.peek();
		}
		return true;
	};
}

/**
 * The gestures of a one-axis `rangeBrush`: the body (keeping the span)
 * and each edge, clamped to the bounds and snapped with `snap`.
 *
 * @internal
 */
export function brushDrags(options: {
	coords: CoordsSource;
	from: BrushCell;
	to: BrushCell;
	vertical: () => boolean;
	bounds: () => readonly [number, number] | undefined;
	minSpan: () => number | undefined;
	snap?: () => boolean;
	disabled: () => boolean;
}) {
	const { coords, vertical } = options;
	const axis: BrushAxis = {
		get axis() {
			return vertical() ? "y" : "x";
		},
		from: options.from,
		to: options.to,
		bounds: options.bounds,
		minSpan: options.minSpan,
		snap: options.snap ?? (() => false),
	};
	const rules = brushRules(coords, axis);
	/** A data value along the axis → a point in the frame. */
	const pointAt = (v: number): Point =>
		vertical()
			? coords().coordsToPoint(coords().crossing().x, v)
			: coords().coordsToPoint(v, coords().crossing().y);
	const param = (low: () => number, high: () => number): DragParam<number> => ({
		toPoint: pointAt,
		toValue: (at, ctx) =>
			rules.clamp(
				rules.settle(rules.valueAt(at), ctx.origin, ctx.event),
				low(),
				high(),
			),
	});
	/** The body moves both ends together, keeping the span (by ratio on a log axis), inside the limits. */
	const body: Animatable<number> = {
		peek: () => options.from.peek(),
		set(value) {
			const [from, to] = rules.slide(value);
			options.from.set(from);
			options.to.set(to);
		},
	};
	const constrain = () => (vertical() ? "axisY" : "axisX");
	const cursor = () => (vertical() ? "ns-resize" : "ew-resize");
	const drag = {
		body: draggable(body, {
			param: {
				toPoint: pointAt,
				toValue: (at, ctx) =>
					rules.slide(
						rules.settle(rules.valueAt(at), ctx.origin, ctx.event),
					)[0],
			},
			constrain: constrain(),
			disabled: options.disabled,
		}),
		from: draggable(options.from, {
			param: param(
				() => rules.limits()[0],
				() => options.to.peek() - rules.minSpan(),
			),
			constrain: constrain(),
			cursor: cursor(),
			activeCursor: cursor(),
			disabled: options.disabled,
		}),
		to: draggable(options.to, {
			param: param(
				() => options.from.peek() + rules.minSpan(),
				() => rules.limits()[1],
			),
			constrain: constrain(),
			cursor: cursor(),
			activeCursor: cursor(),
			disabled: options.disabled,
		}),
	};

	return { pointAt, drag };
}

/**
 * The gestures of a box `rangeBrush`: the body, the four edges and
 * the four corners.
 *
 * @internal
 */
export function boxBrushDrags(options: {
	coords: CoordsSource;
	x: BrushAxis;
	y: BrushAxis;
	disabled: () => boolean;
}) {
	const { coords, x, y, disabled } = options;
	const rx = brushRules(coords, x);
	const ry = brushRules(coords, y);
	const toPoint = (v: Point) => coords().coordsToPoint(v.x, v.y);
	/** One axis's end: kept between its limits, or short of the other end by `minSpan`. */
	const endRange = (
		rules: ReturnType<typeof brushRules>,
		axis: BrushAxis,
		end: "from" | "to",
	): [number, number] =>
		end === "from"
			? [rules.limits()[0], axis.to.peek() - rules.minSpan()]
			: [axis.from.peek() + rules.minSpan(), rules.limits()[1]];
	const settled = (
		rules: ReturnType<typeof brushRules>,
		raw: number,
		origin: number,
		event: ScenePointerEvent,
		[lo, hi]: [number, number],
	) => rules.clamp(rules.settle(raw, origin, event), lo, hi);

	/** Both axes' ends together, each keeping its span (by ratio on a log axis). */
	const body: Animatable<Point> = {
		peek: () => ({ x: x.from.peek(), y: y.from.peek() }),
		set(value) {
			const [x0, x1] = rx.slide(value.x);
			const [y0, y1] = ry.slide(value.y);
			x.from.set(x0);
			x.to.set(x1);
			y.from.set(y0);
			y.to.set(y1);
		},
	};
	const bodyParam: DragParam<Point> = {
		toPoint,
		toValue(at, ctx) {
			const data = coords().pointToCoords(at);
			return {
				x: rx.slide(rx.settle(data.x, ctx.origin.x, ctx.event))[0],
				y: ry.slide(ry.settle(data.y, ctx.origin.y, ctx.event))[0],
			};
		},
	};
	/** One end of one axis, dragged along that axis only. */
	const edge = (axis: BrushAxis, end: "from" | "to") => {
		const rules = axis === x ? rx : ry;
		const vertical = axis === y;
		const cursor = vertical ? "ns-resize" : "ew-resize";
		return draggable(axis[end], {
			param: {
				toPoint: (v) =>
					vertical
						? coords().coordsToPoint(x.from.peek(), v)
						: coords().coordsToPoint(v, y.from.peek()),
				toValue: (at, ctx) =>
					settled(
						rules,
						rules.valueAt(at),
						ctx.origin,
						ctx.event,
						endRange(rules, axis, end),
					),
			},
			constrain: vertical ? "axisY" : "axisX",
			cursor,
			activeCursor: cursor,
			disabled,
		});
	};
	/** A corner: one end of each axis, moving together. */
	const corner = (xEnd: "from" | "to", yEnd: "from" | "to") => {
		const cell: Animatable<Point> = {
			peek: () => ({ x: x[xEnd].peek(), y: y[yEnd].peek() }),
			set(value) {
				x[xEnd].set(value.x);
				y[yEnd].set(value.y);
			},
		};
		return {
			x: xEnd === "from" ? ("a" as const) : ("b" as const),
			y: yEnd === "from" ? ("a" as const) : ("b" as const),
			drag: draggable(cell, {
				param: {
					toPoint,
					toValue(at, ctx) {
						const data = coords().pointToCoords(at);
						return {
							x: settled(
								rx,
								data.x,
								ctx.origin.x,
								ctx.event,
								endRange(rx, x, xEnd),
							),
							y: settled(
								ry,
								data.y,
								ctx.origin.y,
								ctx.event,
								endRange(ry, y, yEnd),
							),
						};
					},
				},
				cursor: "move",
				activeCursor: "move",
				disabled,
			}),
		};
	};
	return {
		body: draggable(body, { param: bodyParam, disabled }),
		x: { from: edge(x, "from"), to: edge(x, "to") },
		y: { from: edge(y, "from"), to: edge(y, "to") },
		corners: [
			corner("from", "from"),
			corner("to", "from"),
			corner("from", "to"),
			corner("to", "to"),
		],
	};
}
