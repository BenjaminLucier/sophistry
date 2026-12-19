/**
 * Area-true Venn layouts of one to three sets, and the boolean regions of the
 * circles they make, as exact arcs. Pure and DOM-free, in scene units with y up.
 */

import {
	type Circle,
	circleIntersection,
	lensArea,
	lensDistance,
} from "./circle.js";
import { arcCurvePath } from "./arc.js";
import type { CurvePath, CurveSegment, Point } from "./path/types.js";

/**
 * The area two sets share, to lay them out with.
 *
 * @category Shapes
 */
export interface VennOverlap {
	/** Index of the first set. */
	a: number;
	/** Index of the second set. */
	b: number;
	/** The area their circles share, in the same units as the sets' sizes. */
	area: number;
}

/**
 * A layout of circles whose areas are the sets' sizes.
 *
 * @category Shapes
 */
export interface VennLayout {
	/** One circle per set, centred on the origin's bounding box. Areas are the sizes. */
	circles: Circle[];
	/**
	 * Whether every pairwise overlap came out at its target (to within a part
	 * in a million of the total area). Two sets always do; three sets do unless
	 * the three distances cannot close into a triangle.
	 */
	exact: boolean;
	/** The pairwise overlaps as laid out, one per pair, in `(0,1), (0,2), (1,2)` order. */
	overlaps: VennOverlap[];
}

const radiusOf = (area: number): number =>
	Math.sqrt(Math.max(0, area) / Math.PI);

/** Minimises `f` by Nelder-Mead from `start`; enough for the three unknowns of a layout. */
function minimise(
	f: (p: number[]) => number,
	start: number[],
	scale: number,
): number[] {
	const n = start.length;
	let simplex = [
		start,
		...start.map((v, i) => start.map((w, j) => (i === j ? v + scale : w))),
	];
	let values = simplex.map(f);
	for (let iteration = 0; iteration < 600; iteration++) {
		const order = values
			.map((_, i) => i)
			.sort((x, y) => (values[x] as number) - (values[y] as number));
		simplex = order.map((i) => simplex[i] as number[]);
		values = order.map((i) => values[i] as number);
		if ((values[n] as number) - (values[0] as number) < 1e-18) break;
		const centroid = start.map(
			(_, k) =>
				simplex.slice(0, n).reduce((sum, p) => sum + (p[k] as number), 0) / n,
		);
		const worst = simplex[n] as number[];
		const through = (t: number) =>
			centroid.map((c, k) => c + t * (c - (worst[k] as number)));
		const reflected = through(1);
		const reflectedValue = f(reflected);
		if (reflectedValue < (values[0] as number)) {
			const expanded = through(2);
			const expandedValue = f(expanded);
			if (expandedValue < reflectedValue) {
				simplex[n] = expanded;
				values[n] = expandedValue;
			} else {
				simplex[n] = reflected;
				values[n] = reflectedValue;
			}
		} else if (reflectedValue < (values[n - 1] as number)) {
			simplex[n] = reflected;
			values[n] = reflectedValue;
		} else {
			const contracted = through(
				reflectedValue < (values[n] as number) ? 0.5 : -0.5,
			);
			const contractedValue = f(contracted);
			if (contractedValue < Math.min(reflectedValue, values[n] as number)) {
				simplex[n] = contracted;
				values[n] = contractedValue;
			} else {
				const best = simplex[0] as number[];
				simplex = simplex.map((p, i) =>
					i === 0
						? p
						: p.map(
								(v, k) => (best[k] as number) + 0.5 * (v - (best[k] as number)),
							),
				);
				values = simplex.map(f);
			}
		}
	}
	let best = 0;
	for (let i = 1; i <= n; i++)
		if ((values[i] as number) < (values[best] as number)) best = i;
	return simplex[best] as number[];
}

/**
 * Circles whose areas are the sets' sizes and whose pairwise overlaps are the
 * given areas, for one, two or three sets.
 *
 * Two sets are always exact: the centre distance is solved by bisection on the
 * lens-area formula. Three sets are exact when the three distances close into a
 * triangle, which is the usual case; when they cannot (a large overlap between
 * two sets beside small ones with the third), the circles are placed to
 * minimise the squared error of the three overlaps and `exact` is false: three
 * circles cannot always hit three pairwise areas at once. The area of the
 * region all three share is never controlled; it is whatever the layout gives.
 * An overlap is clamped between zero and the smaller set's size.
 *
 * @example
 * ```ts
 * import { lensArea, vennLayout } from "@sophistry/core/geometry";
 *
 * const { circles } = vennLayout([4, 3], [{ a: 0, b: 1, area: 1 }]);
 * const [a, b] = circles;
 * const distance = Math.hypot(b.center.x - a.center.x, b.center.y - a.center.y);
 * lensArea(a.radius, b.radius, distance); // 1
 * ```
 *
 * @param sizes - The area of each set (one to three).
 * @param overlaps - The shared area of pairs of sets; a pair left out shares nothing.
 * @returns The circles and whether the overlaps are exact.
 * @category Shapes
 */
export function vennLayout(
	sizes: readonly number[],
	overlaps: readonly VennOverlap[] = [],
): VennLayout {
	const n = sizes.length;
	if (n > 3) throw new RangeError("vennLayout lays out one to three sets");
	const radii = sizes.map(radiusOf);
	const target = (i: number, j: number): number => {
		let total = 0;
		for (const overlap of overlaps) {
			if (
				(overlap.a === i && overlap.b === j) ||
				(overlap.a === j && overlap.b === i)
			) {
				total += overlap.area;
			}
		}
		const cap = Math.PI * Math.min(radii[i] as number, radii[j] as number) ** 2;
		return Math.min(cap, Math.max(0, total));
	};
	const distance = (i: number, j: number): number =>
		lensDistance(radii[i] as number, radii[j] as number, target(i, j));

	let positions: Point[] = sizes.map(() => ({ x: 0, y: 0 }));
	if (n === 2) {
		positions = [
			{ x: 0, y: 0 },
			{ x: distance(0, 1), y: 0 },
		];
	} else if (n === 3) {
		const dab = distance(0, 1);
		const dac = distance(0, 2);
		const dbc = distance(1, 2);
		const along =
			dab > 1e-12 ? (dab * dab + dac * dac - dbc * dbc) / (2 * dab) : dac;
		const clamped = Math.min(dac, Math.max(-dac, along));
		const across = Math.sqrt(Math.max(0, dac * dac - clamped * clamped));
		const closes =
			dab <= dac + dbc + 1e-12 &&
			dac <= dab + dbc + 1e-12 &&
			dbc <= dab + dac + 1e-12;
		let fitted = [dab, clamped, across];
		if (!closes) {
			const total = sizes.reduce((sum, size) => sum + size, 0) || 1;
			const error = (p: number[]): number => {
				const b = { x: p[0] as number, y: 0 };
				const c = { x: p[1] as number, y: p[2] as number };
				const pairs: [number, number, number][] = [
					[0, 1, Math.abs(b.x)],
					[0, 2, Math.hypot(c.x, c.y)],
					[1, 2, Math.hypot(c.x - b.x, c.y - b.y)],
				];
				let sum = 0;
				for (const [i, j, d] of pairs) {
					const miss =
						lensArea(radii[i] as number, radii[j] as number, d) - target(i, j);
					sum += (miss / total) ** 2;
				}
				return sum;
			};
			fitted = minimise(error, fitted, 0.25 * Math.max(dab, dac, dbc, 1e-6));
		}
		positions = [
			{ x: 0, y: 0 },
			{ x: fitted[0] as number, y: 0 },
			{ x: fitted[1] as number, y: Math.abs(fitted[2] as number) },
		];
	}

	// Centred on the bounding box of the discs.
	let minX = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	positions.forEach((p, i) => {
		const r = radii[i] as number;
		minX = Math.min(minX, p.x - r);
		maxX = Math.max(maxX, p.x + r);
		minY = Math.min(minY, p.y - r);
		maxY = Math.max(maxY, p.y + r);
	});
	const shift =
		n === 0 ? { x: 0, y: 0 } : { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
	const circles: Circle[] = positions.map((p, i) => ({
		center: { x: p.x - shift.x, y: p.y - shift.y },
		radius: radii[i] as number,
	}));

	const achieved: VennOverlap[] = [];
	const total = sizes.reduce((sum, size) => sum + size, 0) || 1;
	let exact = true;
	for (let i = 0; i < n; i++) {
		for (let j = i + 1; j < n; j++) {
			const a = circles[i] as Circle;
			const b = circles[j] as Circle;
			const area = lensArea(
				a.radius,
				b.radius,
				Math.hypot(b.center.x - a.center.x, b.center.y - a.center.y),
			);
			achieved.push({ a: i, b: j, area });
			if (Math.abs(area - target(i, j)) > 1e-6 * total) exact = false;
		}
	}
	return { circles, exact, overlaps: achieved };
}

/**
 * How the circles named in a region combine.
 *
 * - `"intersection"`: inside all of them.
 * - `"union"`: inside at least one.
 * - `"difference"`: inside the first and none of the rest.
 * - `"only"`: inside all of them and no other circle.
 *
 * @category Shapes
 */
export type VennRegionOp = "intersection" | "union" | "difference" | "only";

/**
 * An arc of a circle: a counter-clockwise run when `sweep` is positive.
 *
 * @category Shapes
 */
export interface VennArc {
	/** The circle's centre. */
	center: Point;
	/** The circle's radius. */
	radius: number;
	/** Where the arc starts, in radians from +x. */
	start: number;
	/** How far it runs: positive counter-clockwise, negative clockwise. */
	sweep: number;
}

/**
 * A region of a Venn diagram: its closed outlines made of arcs (the region
 * lies to the left of each, so holes run the other way and any fill rule
 * paints it), the same outlines as curve paths, and its area.
 *
 * @category Shapes
 */
export interface VennRegionShape {
	/** Closed loops of arcs. Empty for a region with no area. */
	loops: VennArc[][];
	/** The loops as cubic curve paths, ready for `path`'s `curvePoints`. */
	paths: CurvePath[];
	/** The region's area, from the arcs. */
	area: number;
}

const TWO_PI = 2 * Math.PI;

function inRegion(
	op: VennRegionOp,
	of: readonly number[],
	mask: number,
): boolean {
	let ofMask = 0;
	for (const index of of) ofMask |= 1 << index;
	if (ofMask === 0) return false;
	switch (op) {
		case "intersection":
			return (mask & ofMask) === ofMask;
		case "union":
			return (mask & ofMask) !== 0;
		case "difference": {
			const first = 1 << (of[0] as number);
			return (mask & first) !== 0 && (mask & ofMask & ~first) === 0;
		}
		case "only":
			return mask === ofMask;
	}
}

function pointOnArc(arc: VennArc, angle: number): Point {
	return {
		x: arc.center.x + arc.radius * Math.cos(angle),
		y: arc.center.y + arc.radius * Math.sin(angle),
	};
}

/**
 * The exact area enclosed by loops of arcs (Green's theorem on each arc).
 *
 * @param loops - Closed loops; counter-clockwise add, clockwise subtract.
 * @returns The enclosed area.
 * @category Shapes
 */
export function arcLoopsArea(loops: readonly (readonly VennArc[])[]): number {
	let twice = 0;
	for (const loop of loops) {
		for (const { center, radius, start, sweep } of loop) {
			const end = start + sweep;
			twice +=
				radius * radius * sweep +
				center.x * radius * (Math.sin(end) - Math.sin(start)) -
				center.y * radius * (Math.cos(end) - Math.cos(start));
		}
	}
	return twice / 2;
}

/**
 * The boolean region of a set of circles, as exact arcs: the boundary pieces
 * where the region is on one side and not the other, chained into closed loops.
 *
 * @example
 * ```ts
 * import { vennLayout, vennRegion } from "@sophistry/core/geometry";
 *
 * const { circles } = vennLayout([4, 3], [{ a: 0, b: 1, area: 1 }]);
 * vennRegion(circles, [0, 1], "intersection").area; // 1
 * vennRegion(circles, [0, 1], "difference").area; // 3: the first circle without the second
 * ```
 *
 * @param circles - The circles, at most thirty-one.
 * @param of - Indices of the circles the operation combines.
 * @param op - How they combine; see {@link VennRegionOp}.
 * @returns The region's arcs, curve paths and area.
 * @category Shapes
 */
export function vennRegion(
	circles: readonly Circle[],
	of: readonly number[],
	op: VennRegionOp,
): VennRegionShape {
	const scale = Math.max(1e-9, ...circles.map((c) => c.radius));
	const tolerance = 1e-7 * scale;
	const maskAt = (p: Point, own: number, ownInside: boolean): number => {
		let mask = 0;
		circles.forEach((c, j) => {
			const inside =
				j === own
					? ownInside
					: Math.hypot(p.x - c.center.x, p.y - c.center.y) < c.radius;
			if (inside) mask |= 1 << j;
		});
		return mask;
	};
	const sameCircle = (a: Circle, b: Circle) =>
		Math.hypot(a.center.x - b.center.x, a.center.y - b.center.y) <= tolerance &&
		Math.abs(a.radius - b.radius) <= tolerance;

	const boundary: VennArc[] = [];
	circles.forEach((circle, i) => {
		if (!(circle.radius > 0)) return;
		// A circle that repeats an earlier one contributes nothing of its own.
		for (let k = 0; k < i; k++)
			if (sameCircle(circles[k] as Circle, circle)) return;
		const angles: number[] = [];
		circles.forEach((other, j) => {
			if (j === i) return;
			for (const point of circleIntersection(circle, other)) {
				const angle = Math.atan2(
					point.y - circle.center.y,
					point.x - circle.center.x,
				);
				angles.push(angle < 0 ? angle + TWO_PI : angle);
			}
		});
		angles.sort((x, y) => x - y);
		const cuts = angles.filter(
			(angle, k) => k === 0 || angle - (angles[k - 1] as number) > 1e-9,
		);
		const starts = cuts.length === 0 ? [0] : cuts;
		starts.forEach((start, k) => {
			const end =
				k + 1 < starts.length
					? (starts[k + 1] as number)
					: (starts[0] as number) + TWO_PI;
			const sweep = end - start;
			if (sweep < 1e-9) return;
			const mid = start + sweep / 2;
			const u = { x: Math.cos(mid), y: Math.sin(mid) };
			const nudge = Math.max(1e-6 * circle.radius, 1e-9);
			const at = (distance: number): Point => ({
				x: circle.center.x + distance * u.x,
				y: circle.center.y + distance * u.y,
			});
			const within = inRegion(
				op,
				of,
				maskAt(at(circle.radius - nudge), i, true),
			);
			const without = inRegion(
				op,
				of,
				maskAt(at(circle.radius + nudge), i, false),
			);
			if (within === without) return;
			const arc = {
				center: circle.center,
				radius: circle.radius,
				start,
				sweep,
			};
			boundary.push(within ? arc : { ...arc, start: end, sweep: -sweep });
		});
	});

	const used = boundary.map(() => false);
	const loops: VennArc[][] = [];
	const near = (p: Point, q: Point) =>
		Math.hypot(p.x - q.x, p.y - q.y) <= tolerance * 10;
	const startOf = (arc: VennArc) => pointOnArc(arc, arc.start);
	const endOf = (arc: VennArc) => pointOnArc(arc, arc.start + arc.sweep);
	boundary.forEach((first, i) => {
		if (used[i]) return;
		used[i] = true;
		const loop = [first];
		let tip = endOf(first);
		const origin = startOf(first);
		while (!near(tip, origin)) {
			const next = boundary.findIndex(
				(arc, j) => !used[j] && near(startOf(arc), tip),
			);
			if (next < 0) break;
			used[next] = true;
			const arc = boundary[next] as VennArc;
			loop.push(arc);
			tip = endOf(arc);
		}
		loops.push(loop);
	});

	const paths = loops.map((loop): CurvePath => {
		const segments: CurveSegment[] = [];
		for (const arc of loop) {
			const piece = arcCurvePath(
				arc.center.x,
				arc.center.y,
				arc.radius,
				arc.start,
				arc.start + arc.sweep,
			);
			segments.push(...piece.segments);
		}
		return { start: startOf(loop[0] as VennArc), segments, closed: true };
	});
	return { loops, paths, area: arcLoopsArea(loops) };
}
