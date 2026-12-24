/**
 * The placement pass of an instances layer: discs and boxes through the
 * shape's mark adapter when it covers every item, else the shape's own
 * outlines; outlines are cached by their geometry values.
 */

import type { Bounds, Point, Polyline } from "../geometry/index.js";
import type { Matrix } from "../geometry/transform.js";
import {
	compose,
	IDENTITY,
	isTranslation,
	largestStretch,
	scaleFactorOf,
} from "../geometry/transform.js";
import type { ShapeGeometry } from "../spec/bake.js";
import {
	bakeLocalTransform,
	derivePolylines,
	isSimilarity,
} from "../spec/bake.js";
import type { Placement } from "../spec/layout.js";
import { readDelta } from "../spec/layout.js";
import type { MarkOutline, MarkShape } from "../spec/types.js";
import { Invalidate } from "./context.js";
import type { ChannelColumn, InstanceBank } from "./instance-bank.js";
import type { InstanceLayerInput } from "./instance-marks.js";
import { isMoveProp, REVEAL_KEY, STYLE_KEYS } from "./instance-roles.js";
import { isPromise } from "./node.js";
import { measureOutline } from "./outline.js";
import type { InstanceMark, ShapeProps } from "./shape.js";
import type { PropsDescriptor } from "./types.js";

/** Loads an item's channel values into the scratch props. */
export type ItemPropsLoader = (
	bank: InstanceBank,
	slot: number,
	channels: readonly ChannelColumn[],
) => Record<string, unknown>;

/** One distinct outline, with what placing it needs. */
interface OutlineEntry {
	outline: MarkOutline;
	/** The `outline` mark using it (made on first use). */
	mark: MarkShape | null;
	/** Largest distance of any outline point (or control point) from the origin. */
	reach: number;
	/** Centre of the flattened outline's box: the default pivot. */
	pivot: Polyline[];
	/** The geometry's own `offset`, used when the shape has no `offset` function. */
	offset: Point | undefined;
}

/** A matrix being written in place. */
interface MutableMatrix {
	a: number;
	b: number;
	c: number;
	d: number;
	e: number;
	f: number;
}

/** The placement pass's results. */
export interface Placed {
	shape: MarkShape;
	centers: Float64Array;
	extents: Float64Array;
	transforms: Float64Array | null;
	/** Each item's pen scale (scene units per authored unit for its stroke). */
	penScales: Float64Array;
	bounds: Bounds | null;
	/**
	 * `circle`/`rect` placements: each item's disc radius, or box half-width
	 * and half-height, in its own units (what the adapter gave); null for
	 * outlines.
	 */
	markSizes: Float64Array | null;
	/** `circle`/`rect` placements: the linear part every item's matrix has, or null when they differ. */
	linear?: Readonly<LinearPart> | null;
	/** The space's pen scale the placement was made under. */
	penScale?: number;
}

/** A matrix's linear part. */
interface LinearPart {
	a: number;
	b: number;
	c: number;
	d: number;
}

/** Most distinct outlines a `paths` layer keeps between builds (beyond its item count). */
const OUTLINE_CACHE_MIN = 1024;

/**
 * Places an instances layer's items, keeping the outline cache between builds.
 *
 * @internal
 */
export class PlacementPass {
	/** Outlines by geometry values; dropped when the shared props change. */
	private outlines = new Map<string, OutlineEntry>();
	private outlinesShared: unknown = null;
	private readonly matrix: MutableMatrix = {
		a: 1,
		b: 0,
		c: 0,
		d: 1,
		e: 0,
		f: 0,
	};

	/** Drops the cached outlines (the definition or channel set changed). */
	reset(): void {
		this.outlines.clear();
	}

	/**
	 * Places the items: as discs or boxes when the adapter allows and no item
	 * is partly revealed, else as the shape's own outlines (the ones a shape
	 * node draws, so a reveal starts where the shape's does). `previous` is
	 * the last placement when only move channels changed since (see
	 * {@link LayerChanges.moveOnly}): its discs and boxes keep their sizes.
	 */
	place(
		input: InstanceLayerInput,
		revealing: boolean,
		previous: Placed | null,
		load: ItemPropsLoader,
		props: Record<string, unknown>,
	): Placed {
		return (
			(revealing ? null : this.placeAsMarks(input, previous, load, props)) ??
			this.placeAsOutlines(input, load)
		);
	}

	/**
	 * The `circle`/`rect` placement, or null when the adapter does not cover
	 * every item. With a `previous` marks placement of as many items, the
	 * adapter is not asked again: it describes the outline, which only
	 * geometry props shape, so after a move each item keeps its disc or box
	 * and only its matrix is recomputed (from the move channels alone). When
	 * every item also keeps the linear part the previous placement shared
	 * (the items only translated), its extents and pen scales are the same
	 * numbers and their arrays are kept.
	 */
	private placeAsMarks(
		input: InstanceLayerInput,
		previous: Placed | null,
		load: ItemPropsLoader,
		props: Record<string, unknown>,
	): Placed | null {
		const adapter = input.shape.instanceMark;
		if (!adapter) return null;
		const { bank, space, shared } = input;
		const count = bank.size;
		const known =
			previous?.markSizes && previous.centers.length === count * 2
				? previous
				: null;
		const channels = known
			? moveChannels(bank, input.descriptor)
			: placementChannels(bank);
		const offsetOf = input.shape.offset;
		const place = placeDelta(shared.place as Placement | undefined);
		let kind: InstanceMark["kind"] | null = known
			? known.shape === RECT_SHAPE
				? "rect"
				: "circle"
			: null;
		const width = kind === "rect" ? count * 2 : count;
		// Each item's disc radius, or box half-width and half-height.
		let sizes: Float64Array | null = known
			? (known.markSizes as Float64Array)
			: null;
		const centers = new Float64Array(count * 2);
		// The previous extents and pen scales, kept while every item has the
		// linear part they were made with; copied out at the first that
		// does not.
		const kept =
			known?.linear && known.penScale === space.penScale ? known.linear : null;
		let extents: Float64Array | null = kept
			? (known?.extents ?? null)
			: kind === null
				? null
				: new Float64Array(width);
		let penScales = kept ? (known?.penScales as Float64Array) : null;
		penScales ??= new Float64Array(count);
		let keeping = kept !== null;
		const fixed = fixedTranslation(channels, props, place);
		const m = this.matrix;
		// The linear part is usually the same from item to item (only centres
		// differ): its scale and similarity are measured when it changes.
		let linearA = Number.NaN;
		let linearB = Number.NaN;
		let linearC = Number.NaN;
		let linearD = Number.NaN;
		let linearScale = 1;
		let similar = true;
		let uniform = true;
		let minX = Number.POSITIVE_INFINITY;
		let minY = Number.POSITIVE_INFINITY;
		let maxX = Number.NEGATIVE_INFINITY;
		let maxY = Number.NEGATIVE_INFINITY;
		for (let slot = 0; slot < count; slot++) {
			const props = load(bank, slot, channels);
			if (!known) {
				const mark = adapter(props as Readonly<ShapeProps>);
				if (!mark || (kind !== null && mark.kind !== kind)) return null;
				if (kind === null) {
					kind = mark.kind;
					const length = kind === "rect" ? count * 2 : count;
					extents = new Float64Array(length);
					sizes = new Float64Array(length);
				}
				const out = sizes as Float64Array;
				if (mark.kind === "circle") out[slot] = mark.radius;
				else {
					out[2 * slot] = mark.halfWidth;
					out[2 * slot + 1] = mark.halfHeight;
				}
			}
			// A disc or box is symmetric about the origin: its box centre (the
			// default pivot) is the origin.
			const offset = offsetOf ? offsetOf(props) : undefined;
			if (fixed) {
				translationMatrix(
					m,
					fixed.x + (offset !== undefined ? offset.x : 0),
					fixed.y + (offset !== undefined ? (offset.y ?? 0) : 0),
					space.matrix,
				);
			} else itemMatrix(m, props, place, offset, ORIGIN_PIVOT, space.matrix);
			if (
				m.a !== linearA ||
				m.b !== linearB ||
				m.c !== linearC ||
				m.d !== linearD
			) {
				if (slot > 0) uniform = false;
				linearA = m.a;
				linearB = m.b;
				linearC = m.c;
				linearD = m.d;
				linearScale = scaleFactorOf(m);
				similar = isTranslation(m) || isSimilarity(m);
				if (
					keeping &&
					kept &&
					(m.a !== kept.a || m.b !== kept.b || m.c !== kept.c || m.d !== kept.d)
				) {
					// This item's linear part differs: from here on the arrays are
					// new, the items before it copied (their numbers are the same).
					keeping = false;
					extents = (extents as Float64Array).slice();
					penScales = penScales.slice();
				}
			}
			const size = sizes as Float64Array;
			const out = extents as Float64Array;
			let extentX: number;
			let extentY: number;
			if (kind === "circle") {
				if (!similar) return null;
				if (keeping) extentX = out[slot] as number;
				else {
					extentX = (size[slot] as number) * linearScale;
					out[slot] = extentX;
				}
				extentY = extentX;
			} else {
				if (m.b !== 0 || m.c !== 0) return null;
				if (keeping) {
					extentX = out[2 * slot] as number;
					extentY = out[2 * slot + 1] as number;
				} else {
					extentX = (size[2 * slot] as number) * Math.abs(m.a);
					extentY = (size[2 * slot + 1] as number) * Math.abs(m.d);
					out[2 * slot] = extentX;
					out[2 * slot + 1] = extentY;
				}
			}
			const x = m.e;
			const y = m.f;
			centers[2 * slot] = x;
			centers[2 * slot + 1] = y;
			if (!keeping) penScales[slot] = space.penScale ?? linearScale;
			// The union box, as `itemsBounds` measures it, in the same pass.
			if (
				Number.isFinite(x) &&
				Number.isFinite(y) &&
				extentX >= 0 &&
				extentY >= 0
			) {
				if (x - extentX < minX) minX = x - extentX;
				if (x + extentX > maxX) maxX = x + extentX;
				if (y - extentY < minY) minY = y - extentY;
				if (y + extentY > maxY) maxY = y + extentY;
			}
		}
		const shape: MarkShape = kind === "rect" ? RECT_SHAPE : CIRCLE_SHAPE;
		return {
			shape,
			centers,
			extents: extents ?? new Float64Array(0),
			transforms: null,
			penScales,
			bounds: minX <= maxX ? { minX, minY, maxX, maxY } : null,
			markSizes: sizes,
			linear:
				uniform && count > 0
					? { a: linearA, b: linearB, c: linearC, d: linearD }
					: null,
			penScale: space.penScale,
		};
	}

	/** The `outline` placement, or `paths` when a geometry prop differs between items. */
	private placeAsOutlines(
		input: InstanceLayerInput,
		load: ItemPropsLoader,
	): Placed {
		const { bank, space, shared, descriptor } = input;
		const count = bank.size;
		const channels = placementChannels(bank);
		if (this.outlinesShared !== shared) {
			this.outlines.clear();
			this.outlinesShared = shared;
		}
		const geometryChannels = bank.channels.filter(
			(channel) =>
				!STYLE_KEYS.has(channel.key) &&
				channel.key !== REVEAL_KEY &&
				((descriptor as Record<string, { invalidates: number }>)[channel.key]
					?.invalidates ?? 0) & Invalidate.GEOMETRY,
		);
		const uniform = geometryChannels.every((channel) =>
			sameAcross(bank, channel),
		);
		const offsetOf = input.shape.offset;
		const place = placeDelta(shared.place as Placement | undefined);
		const centers = new Float64Array(count * 2);
		const extents = new Float64Array(count);
		const transforms = new Float64Array(count * 4);
		const penScales = new Float64Array(count);
		const outlines: MarkOutline[] | null = uniform ? null : new Array(count);
		let identity = true;
		let shared0: OutlineEntry | null = null;
		const m = this.matrix;
		for (let slot = 0; slot < count; slot++) {
			const props = load(bank, slot, channels);
			let entry: OutlineEntry;
			if (uniform) {
				shared0 ??= this.outlineFor(input, props, geometryChannels);
				entry = shared0;
			} else {
				entry = this.outlineFor(input, props, geometryChannels);
				(outlines as MarkOutline[])[slot] = entry.outline;
			}
			itemMatrix(
				m,
				props,
				place,
				offsetOf ? offsetOf(props) : entry.offset,
				entry.pivot,
				space.matrix,
			);
			centers[2 * slot] = m.e;
			centers[2 * slot + 1] = m.f;
			transforms[4 * slot] = m.a;
			transforms[4 * slot + 1] = m.b;
			transforms[4 * slot + 2] = m.c;
			transforms[4 * slot + 3] = m.d;
			if (m.a !== 1 || m.b !== 0 || m.c !== 0 || m.d !== 1) identity = false;
			extents[slot] = entry.reach * largestStretch(m);
			penScales[slot] = space.penScale ?? scaleFactorOf(m);
		}
		let shape: MarkShape;
		if (uniform && shared0) {
			shared0.mark ??= { kind: "outline", ...shared0.outline };
			shape = shared0.mark;
		} else shape = { kind: "paths", outlines: outlines ?? [] };
		this.trimOutlines(count);
		return {
			shape,
			centers,
			extents,
			transforms: identity ? null : transforms,
			penScales,
			bounds: itemsBounds(centers, extents, count, false),
			markSizes: null,
		};
	}

	/** The outline for these props, from the cache or a `geometry` run. */
	private outlineFor(
		input: InstanceLayerInput,
		props: Record<string, unknown>,
		geometryChannels: readonly ChannelColumn[],
	): OutlineEntry {
		const key = geometryKey(props, geometryChannels);
		let entry = this.outlines.get(key);
		if (entry) return entry;
		// A copy: `geometry` gets props it may keep, not the scratch object.
		const result = input.shape.geometry({ ...props } as Readonly<ShapeProps>);
		if (isPromise(result)) {
			throw new Error(
				`instances: ${input.name}'s geometry is asynchronous; instances() needs an outline at once. Use separate nodes for it.`,
			);
		}
		entry = outlineEntry(result);
		this.outlines.set(key, entry);
		return entry;
	}

	/** Keeps the outline cache from growing past the layer's needs. */
	private trimOutlines(count: number): void {
		if (this.outlines.size > Math.max(OUTLINE_CACHE_MIN, count * 2))
			this.outlines.clear();
	}
}

const CIRCLE_SHAPE: MarkShape = Object.freeze({ kind: "circle" });
const RECT_SHAPE: MarkShape = Object.freeze({ kind: "rect" });
/** The default pivot of an outline symmetric about the origin. */
const ORIGIN_PIVOT: Polyline[] = [[{ x: 0, y: 0 }]];

/**
 * The placement channels that only move items (their props invalidate
 * `TRANSFORM`, not `GEOMETRY`): all an item's matrix reads.
 */
function moveChannels(
	bank: InstanceBank,
	descriptor: PropsDescriptor<ShapeProps>,
): ChannelColumn[] {
	return placementChannels(bank).filter((channel) =>
		isMoveProp(descriptor, channel.key),
	);
}

/** The channels that place or shape items (neither style nor reveal). */
function placementChannels(bank: InstanceBank): ChannelColumn[] {
	return bank.channels.filter(
		(channel) => !STYLE_KEYS.has(channel.key) && channel.key !== REVEAL_KEY,
	);
}

/** `place` as a delta. */
function placeDelta(place: Placement | undefined): Point {
	return place ? readDelta(place) : { x: 0, y: 0 };
}

/**
 * Writes an item's matrix (its space's matrix with its local TRS on top) into
 * `out`, exactly as a shape node computes it: the pure-translation case
 * inline, the rest through `bakeLocalTransform` with the outline's box
 * centre as the default pivot.
 */
function itemMatrix(
	out: MutableMatrix,
	props: Record<string, unknown>,
	place: Point,
	offset: Point | undefined,
	pivot: Polyline[],
	space: Matrix,
): void {
	const rotation = props.rotation as number | undefined;
	const scale = props.scale as number | undefined;
	const x = props.x as number | undefined;
	const y = props.y as number | undefined;
	if (!rotation && (scale === undefined || scale === 1)) {
		const hasOffset = offset !== undefined;
		translationMatrix(
			out,
			(x ?? 0) + place.x + (hasOffset ? offset.x : 0),
			(y ?? 0) + place.y + (hasOffset ? (offset.y ?? 0) : 0),
			space,
		);
		return;
	}
	const local = bakeLocalTransform(
		{ x, y, rotation, scale, origin: props.origin as Point | undefined },
		place,
		() => pivot,
		offset === undefined ? undefined : { x: offset.x, y: offset.y },
	) as Matrix;
	const m = space === IDENTITY ? local : compose(space, local);
	out.a = m.a;
	out.b = m.b;
	out.c = m.c;
	out.d = m.d;
	out.e = m.e;
	out.f = m.f;
}

/** The props an item's local transform reads besides its offset. */
const LOCAL_TRANSFORM_KEYS: ReadonlySet<string> = new Set([
	"x",
	"y",
	"rotation",
	"scale",
	"origin",
]);

/**
 * The translation every item shares before its offset (`x`/`y` plus
 * `place`), when none of the local transform props is a channel and the
 * shared ones neither rotate nor scale: then an item's matrix is the space
 * translated by that plus its offset. Null otherwise.
 */
function fixedTranslation(
	channels: readonly ChannelColumn[],
	props: Record<string, unknown>,
	place: Point,
): Point | null {
	for (const channel of channels)
		if (LOCAL_TRANSFORM_KEYS.has(channel.key)) return null;
	const scale = props.scale as number | undefined;
	if (props.rotation || !(scale === undefined || scale === 1)) return null;
	return {
		x: ((props.x as number | undefined) ?? 0) + place.x,
		y: ((props.y as number | undefined) ?? 0) + place.y,
	};
}

/** Writes `space` composed with a translation by `(tx, ty)` into `out`: `itemMatrix` without rotation or scale. */
function translationMatrix(
	out: MutableMatrix,
	tx: number,
	ty: number,
	space: Matrix,
): void {
	if (!(tx || ty)) {
		out.a = space.a;
		out.b = space.b;
		out.c = space.c;
		out.d = space.d;
		out.e = space.e;
		out.f = space.f;
	} else if (space === IDENTITY) {
		out.a = 1;
		out.b = 0;
		out.c = 0;
		out.d = 1;
		out.e = tx;
		out.f = ty;
	} else {
		// `compose(space, translate(tx, ty))`, without the two objects.
		out.a = space.a * 1 + space.c * 0;
		out.b = space.b * 1 + space.d * 0;
		out.c = space.a * 0 + space.c * 1;
		out.d = space.b * 0 + space.d * 1;
		out.e = space.a * tx + space.c * ty + space.e;
		out.f = space.b * tx + space.d * ty + space.f;
	}
}

/** A shape geometry's outline, reach and default pivot. */
function outlineEntry(geometry: ShapeGeometry): OutlineEntry {
	const polylines = derivePolylines(geometry);
	const curvePaths = geometry.curvePaths ?? null;
	const { center, reach } = measureOutline(polylines, curvePaths);
	// A one-point outline whose box centre is the outline's: what
	// `bakeLocalTransform` measures for the default pivot, measured once.
	const pivot: Polyline[] = [[center]];
	return {
		outline: {
			polylines,
			curvePaths,
			closed: geometry.closed,
			fillFrom: geometry.fillFrom,
		},
		mark: null,
		reach,
		pivot,
		offset: geometry.offset,
	};
}

/** The cache key of an item's geometry values. */
function geometryKey(
	props: Record<string, unknown>,
	channels: readonly ChannelColumn[],
): string {
	if (channels.length === 0) return "";
	let key = "";
	for (const channel of channels) {
		const value = props[channel.key];
		key += `${keyPart(value)}|`;
	}
	return key;
}

/** Objects by identity, for geometry keys of values that are not numbers or points. */
const objectIds = new WeakMap<object, number>();
let nextObjectId = 1;

function keyPart(value: unknown): string {
	if (value === undefined) return "u";
	if (typeof value === "number") return `n${value}`;
	if (typeof value === "string") return `s${value}`;
	if (typeof value === "object" && value !== null) {
		const point = value as { x?: unknown; y?: unknown };
		if (typeof point.x === "number" && typeof point.y === "number")
			return `p${point.x},${point.y}`;
		let id = objectIds.get(value);
		if (id === undefined) {
			id = nextObjectId++;
			objectIds.set(value, id);
		}
		return `o${id}`;
	}
	return `v${String(value)}`;
}

/** Whether every item has the same value for `channel`. */
function sameAcross(bank: InstanceBank, channel: ChannelColumn): boolean {
	const count = bank.size;
	if (count < 2) return true;
	if (
		channel.kind === "number" ||
		channel.kind === "point" ||
		channel.kind === "color"
	) {
		const width = channel.width;
		const current = channel.current;
		for (let slot = 1; slot < count; slot++) {
			for (let k = 0; k < width; k++) {
				const a = current[k];
				const b = current[slot * width + k];
				if (a !== b && !(Number.isNaN(a) && Number.isNaN(b))) return false;
			}
			// Equal floats can still be different raw values (undefined against
			// the default): those make different props.
			if (
				(channel.targets[slot] === undefined) !==
				(channel.targets[0] === undefined)
			)
				return false;
		}
		return true;
	}
	const first = bank.value(0, channel);
	for (let slot = 1; slot < count; slot++) {
		if (!Object.is(bank.value(slot, channel), first)) return false;
	}
	return true;
}

/** The items' union box (centre plus extent each), or null with none finite. */
function itemsBounds(
	centers: Float64Array,
	extents: Float64Array,
	count: number,
	rect: boolean,
): Bounds | null {
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (let i = 0; i < count; i++) {
		const x = centers[2 * i];
		const y = centers[2 * i + 1];
		if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
		const ex = rect ? extents[2 * i] : extents[i];
		const ey = rect ? extents[2 * i + 1] : ex;
		if (!(ex >= 0 && ey >= 0)) continue;
		if (x - ex < minX) minX = x - ex;
		if (x + ex > maxX) maxX = x + ex;
		if (y - ey < minY) minY = y - ey;
		if (y + ey > maxY) maxY = y + ey;
	}
	return minX <= maxX ? { minX, minY, maxX, maxY } : null;
}
