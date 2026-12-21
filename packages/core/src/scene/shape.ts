/**
 * Shared plumbing for every shape: `defineShape`, the shared `shapeProps`
 * descriptor and the `ShapeNode` pipeline. A definition produces ideal
 * geometry in its own units; this module handles transform accumulation,
 * theme defaults, unit scaling, gradients, reveal, interaction and handles.
 */

import { play } from "../anim/timeline.js";
import { driveProgress } from "../anim/types.js";
import { boundsOf } from "../geometry/bounds.js";
import type { Bounds, Point, Polyline } from "../geometry/index.js";
import type { Matrix } from "../geometry/transform.js";
import {
	compose,
	IDENTITY,
	isTranslation,
	scaleFactorOf,
	translate,
} from "../geometry/transform.js";
import type { ShapeGeometry } from "../spec/bake.js";
import {
	bakeCurvePaths,
	bakeLocalTransform,
	bakeMatrix,
	bakePaintFrame,
	bakePolylines,
	bakeShapeSpec,
	bakeStrokeStyle,
	derivePolylines,
	isSimilarity,
	resolveWrite,
} from "../spec/bake.js";
import { readDelta } from "../spec/layout.js";
import type { ClipRegion, ShapeSpec, StrokeStyle } from "../spec/types.js";
import {
	clockContext,
	frameContext,
	Invalidate,
	reducedMotionContext,
	themeContext,
} from "./context.js";
import {
	ANY_CONTEXT,
	BaseNode,
	bakedStagesForSpace,
	isPromise,
	lastMatrix,
	memo,
	sameMatrix,
} from "./node.js";
import { definePrimitive } from "./primitive.js";
import type { ShapeArea, ShapeOptions } from "./shape-options.js";
import {
	type BakedCaches,
	hasGradient,
	LocalOutline,
	type LocalTransformCache,
	type MatrixCache,
	type ScaledStyleCache,
	type SpecCache,
	scaleStyle,
	sceneGradient,
	type WriteCache,
} from "./shape-outline.js";
import type { ShapeProps } from "./shape-props.js";
import { areasOfSpace } from "./space-area.js";
import type {
	ContextKey,
	DeclaredInstanceable,
	Definition,
	InvalidateBits,
	SceneNode,
} from "./types.js";
import { SpaceChange } from "./types.js";

export type { ShapeGeometry } from "../spec/bake.js";
export { lastMatrix } from "./node.js";
export type { InstanceMark, ShapeArea, ShapeOptions } from "./shape-options.js";
export type {
	DrawInOptions,
	ShapeInstanceable,
	ShapeProps,
} from "./shape-props.js";
export { shapeProps } from "./shape-props.js";

/** Stands in for the frame where a clip decides the area and the frame is never read. */
const EMPTY_FRAME: Bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };

/**
 * A shape node: a definition's `geometry` run through the shared shape
 * pipeline. Made by a {@link defineShape} definition's `create`.
 *
 * @typeParam P - The shape's props.
 *
 * @category Extending
 */
export class ShapeNode<P extends ShapeProps = ShapeProps> extends BaseNode<P> {
	override readonly producesSpec = true;

	private readonly options: ShapeOptions<P>;

	/** The outline, or null before the first (async) geometry has resolved. */
	private shape: ShapeGeometry | null = null;
	/** Whether `geometry(props)` must rerun before the outline is read. */
	private geometryStale = true;
	/** Bumped per geometry request, so a late answer to an old one is dropped. */
	private geometryRequest = 0;
	/** An async geometry's rejection, rethrown from the next commit. */
	private geometryError: { error: unknown } | null = null;
	/** `shape` flattened, in the shape's own units. Lazy: built when first needed. */
	private flat: Polyline[] | null = null;
	/**
	 * The style before the matrix's scale, with gradients in local units: what
	 * a transformed shape uses, scaled by `scaledStyle`. Independent of where
	 * the shape is, so a move never rebuilds it. Lazy: a hidden shape restyles
	 * nothing.
	 */
	private baseStyle: StrokeStyle | null = null;

	/*
	 * The assembly's last-input caches. The ones every frame of an animation
	 * passes through (local TRS, matrix, scaled style, write, spec) are
	 * records compared field by field and overwritten in place, not `memo`s:
	 * a `memo` call collects its arguments into a fresh array, and five of
	 * those per shape per frame were a measurable share of a 10k-shape
	 * animation's frame (allocation and the collector behind it). Same rule
	 * as `memo`: the same inputs (by identity) return the same object.
	 */
	private localCache: LocalTransformCache | null = null;
	private matrixCache: MatrixCache | null = null;
	private styleCache: ScaledStyleCache | null = null;
	private writeCache: WriteCache | null = null;
	private specCache: SpecCache | null = null;
	/** The regions an `extent` shape resolves against, for the space they were made from. */
	private areaCache: {
		matrix: Matrix;
		clip: readonly ClipRegion[] | undefined;
		frame: Bounds | null;
		area: readonly ShapeArea[];
	} | null = null;
	/** Ends the subscription to the visible frame, once an `extent` shape without a clip has made one. */
	private frameStop: (() => void) | null = null;
	/** The baked-geometry path's caches, made the first time a shape needs it. */
	private baked: BakedCaches | null = null;
	/** How much of the stroke `drawIn` has revealed; 1 when it plays no part. */
	private entrance = 1;
	/** Whether the first appearance has been seen, so `drawIn` is read once. */
	private appeared = false;
	/** Cancels a running `drawIn` when the node is disposed. */
	private entranceAbort: AbortController | null = null;
	private localBox:
		| ((lines: Polyline[], offsetX: number, offsetY: number) => Polyline[])
		| null = null;
	private handleMatrixOf: ((next: Matrix | null) => Matrix | null) | null =
		null;

	constructor(definition: Definition<P>, options: ShapeOptions<P>) {
		super(definition);
		this.options = options;
	}

	/* ------------------------------------------------------------ stages */

	protected run(dirty: InvalidateBits): void {
		if (dirty & Invalidate.GEOMETRY) this.geometryStale = true;
		if (dirty & Invalidate.STYLE) this.baseStyle = null;
		this.publish(this.assemble());
	}

	protected override stagesForSpace(change: number): InvalidateBits {
		// The theme's default stroke width is divided by the length scale.
		let bits = bakedStagesForSpace(change);
		if (change & SpaceChange.POSITIONS && this.options.positions) {
			bits |= Invalidate.GEOMETRY | Invalidate.TRANSFORM;
		}
		if (
			this.options.extent &&
			change & (SpaceChange.CLIP | SpaceChange.MATRIX | SpaceChange.POSITIONS)
		) {
			bits |= Invalidate.GEOMETRY | Invalidate.TRANSFORM;
		}
		return bits;
	}

	/** The regions {@link ShapeOptions.extent} resolves against, in this shape's space. */
	private areaOf(): readonly ShapeArea[] {
		const space = this.space;
		const clip = space.clip;
		const frame = clip ? null : this.watchedFrame();
		const last = this.areaCache;
		if (
			last &&
			last.matrix === space.matrix &&
			last.clip === clip &&
			last.frame === frame
		) {
			return last.area;
		}
		const area = areasOfSpace(space, frame ?? EMPTY_FRAME);
		this.areaCache = { matrix: space.matrix, clip, frame, area };
		return area;
	}

	/** The visible frame, followed: a change reruns the geometry of a shape that reaches to it. */
	private watchedFrame(): Bounds {
		const frame = this.context(frameContext);
		if (!this.frameStop) {
			this.frameStop = frame.subscribe(() => {
				this.invalidate(Invalidate.GEOMETRY | Invalidate.TRANSFORM);
			});
		}
		return frame.peek();
	}

	/**
	 * The props `geometry`, `offset` and `styleProps` read: as written, or
	 * with the positions mapped when the shape sits in a data space.
	 */
	private get input(): Readonly<P> {
		const map = this.space.positions;
		const positions = this.options.positions;
		const mapped = map && positions ? positions(this.props, map) : this.props;
		const extent = this.options.extent;
		return extent ? extent(mapped, this.areaOf()) : mapped;
	}

	protected override stagesForContext(
		key: ContextKey<unknown>,
	): InvalidateBits {
		return key === themeContext || key === ANY_CONTEXT ? Invalidate.STYLE : 0;
	}

	/** The spec for the current props and space, or null when nothing draws. */
	private assemble(): ShapeSpec | null {
		const failure = this.geometryError;
		if (failure) {
			this.geometryError = null;
			this.publish(null);
			throw failure.error;
		}
		const props = this.props;
		if (props.visible === false) return null;
		const shape = this.currentShape();
		if (!shape) return null;
		const base = this.currentBaseStyle(shape);
		if (!this.appeared) this.appear();
		const progress = (props.progress ?? 1) * this.entrance;
		if (progress <= 0 && (base.fillOpacity <= 0 || !base.fill)) return null;

		const space = this.space;
		const matrix = this.matrixFor(
			space.matrix,
			this.localMatrixWithOffset(shape),
		);
		const scale = space.penScale ?? scaleFactorOf(matrix);
		// Hand the renderer the outline in its own units plus this matrix (the
		// default), rather than baking every point into scene units. Not under a
		// skew or non-uniform scale, which would stretch the stroke, and not with
		// a gradient given in scene coordinates, which the canvas would otherwise
		// read in local ones.
		const transformed =
			(isTranslation(matrix) || isSimilarity(matrix)) &&
			!sceneGradient(props.fill) &&
			!sceneGradient(props.stroke);
		// A bbox gradient is resolved in the units it is drawn in: local under
		// the matrix, scene units when baked.
		const style =
			transformed || !hasGradient(base)
				? this.scaledStyle(base, scale)
				: this.bakedCaches().sceneStyle(
						base,
						matrix,
						scale,
						space.opacity,
						shape,
					);
		const write = this.writeFor(shape.write, scale);
		const clamped = Math.min(1, Math.max(0, progress));
		const zIndex = props.zIndex;
		const clip = space.clip;
		const last = this.specCache;
		if (
			last &&
			last.shape === shape &&
			last.style === style &&
			last.matrix === matrix &&
			last.write === write &&
			last.progress === clamped &&
			last.zIndex === zIndex &&
			last.clip === clip &&
			last.transformed === transformed
		)
			return last.spec;
		const spec = this.buildSpec(
			shape,
			style,
			matrix,
			write,
			clamped,
			zIndex,
			clip,
			transformed,
		);
		if (last) {
			last.shape = shape;
			last.style = style;
			last.matrix = matrix;
			last.write = write;
			last.progress = clamped;
			last.zIndex = zIndex;
			last.clip = clip;
			last.transformed = transformed;
			last.spec = spec;
		} else {
			this.specCache = {
				shape,
				style,
				matrix,
				write,
				progress: clamped,
				zIndex,
				clip,
				transformed,
				spec,
			};
		}
		return spec;
	}

	/** A new spec from the assembled pieces (the inputs changed). */
	private buildSpec(
		shape: ShapeGeometry,
		style: StrokeStyle,
		matrix: Matrix,
		write: ShapeSpec["write"],
		progress: number,
		zIndex: number | undefined,
		clip: readonly ClipRegion[] | undefined,
		transformed: boolean,
	): ShapeSpec {
		if (transformed) {
			return bakeShapeSpec({
				id: this.id,
				zIndex,
				closed: shape.closed,
				fillFrom: shape.fillFrom,
				fillRings: shape.fillRings,
				write,
				style,
				progress,
				clip,
				polylines: [],
				// The outline as authored, which a move leaves untouched.
				local: new LocalOutline(shape.polylines, shape.curvePaths, matrix),
			});
		}
		const baked = this.bakedCaches();
		return bakeShapeSpec({
			id: this.id,
			zIndex,
			closed: shape.closed,
			fillFrom: shape.fillFrom,
			fillRings: shape.fillRings,
			write,
			style,
			progress,
			clip,
			polylines: baked.lines(this.flatPolylines(shape), matrix),
			curvePaths: baked.curves(shape.curvePaths, matrix),
		});
	}

	/** The space's matrix with the local TRS on top; the previous object while the entries match. */
	private matrixFor(spaceMatrix: Matrix, local: Matrix | null): Matrix {
		const last = this.matrixCache;
		if (last && last.space === spaceMatrix && last.local === local) {
			return last.matrix;
		}
		// Under the identity space (a shape at the top level) the local matrix
		// is the answer: composing would only copy it.
		const next =
			spaceMatrix === IDENTITY && local
				? local
				: bakeMatrix(spaceMatrix, local);
		const matrix = last && sameMatrix(last.matrix, next) ? last.matrix : next;
		if (last) {
			last.space = spaceMatrix;
			last.local = local;
			last.matrix = matrix;
		} else this.matrixCache = { space: spaceMatrix, local, matrix };
		return matrix;
	}

	/** `base` scaled to scene units for a pen scale of `scale`. */
	private scaledStyle(base: StrokeStyle, scale: number): StrokeStyle {
		const last = this.styleCache;
		if (last && last.base === base && last.scale === scale) return last.style;
		const style = scaleStyle(base, scale);
		if (last) {
			last.base = base;
			last.scale = scale;
			last.style = style;
		} else this.styleCache = { base, scale, style };
		return style;
	}

	/** The write-on spec for a pen scale of `scale`. */
	private writeFor(
		source: ShapeGeometry["write"],
		scale: number,
	): ShapeSpec["write"] {
		const last = this.writeCache;
		if (last && last.source === source && last.scale === scale) {
			return last.write;
		}
		const write = resolveWrite(source, scale);
		if (last) {
			last.source = source;
			last.scale = scale;
			last.write = write;
		} else this.writeCache = { source, scale, write };
		return write;
	}

	/** The baked-geometry path's caches (skewed matrices, scene gradients). */
	private bakedCaches(): BakedCaches {
		this.baked ??= {
			sceneStyle: memo(
				(
					_base: StrokeStyle,
					matrix: Matrix,
					scale: number,
					opacity: number,
					shape: ShapeGeometry,
				) =>
					bakeStrokeStyle(
						this.styleInput(),
						this.context(themeContext),
						scale,
						opacity,
						() => bakePaintFrame(this.flatPolylines(shape), matrix),
						this.space.lengthScale,
					),
			),
			lines: memo(bakePolylines),
			curves: memo(bakeCurvePaths),
		};
		return this.baked;
	}

	/**
	 * The outline, rerunning `geometry` first if a geometry prop changed.
	 * Null while the first async request is pending.
	 */
	private currentShape(): ShapeGeometry | null {
		if (!this.geometryStale) return this.shape;
		this.geometryStale = false;
		const request = ++this.geometryRequest;
		const result = this.options.geometry(this.input);
		if (!isPromise(result)) {
			this.acceptShape(result);
			return result;
		}
		result.then(
			(shape) => {
				if (request !== this.geometryRequest || this.disposed) return;
				this.acceptShape(shape);
				this.invalidate(Invalidate.TRANSFORM);
			},
			(error: unknown) => {
				if (request !== this.geometryRequest || this.disposed) return;
				// Not swallowed: the next commit (or handle read) throws it.
				this.geometryError = { error };
				this.invalidate(Invalidate.SPEC);
			},
		);
		// The previous outline (if any) stays up until the new one arrives.
		return this.shape;
	}

	/** Takes a new outline: drops everything derived from the old one. */
	private acceptShape(shape: ShapeGeometry): void {
		if (shape === this.shape) return;
		this.shape = shape;
		this.flat = null;
		// A box gradient spans the outline, so it moves with a new one.
		if (this.baseStyle && hasGradient(this.baseStyle)) this.baseStyle = null;
	}

	/** `shape` flattened in its own units, built once per outline. */
	private flatPolylines(shape: ShapeGeometry): Polyline[] {
		if (shape !== this.shape) return derivePolylines(shape);
		this.flat ??= derivePolylines(shape);
		return this.flat;
	}

	/** The props the style is baked from: the definition's `styleProps`, else the props as set. */
	private styleInput(): Readonly<ShapeProps> {
		const styleProps = this.options.styleProps;
		return styleProps
			? styleProps(this.input, this.context(themeContext))
			: this.props;
	}

	private currentBaseStyle(shape: ShapeGeometry): StrokeStyle {
		this.baseStyle ??= bakeStrokeStyle(
			this.styleInput(),
			this.context(themeContext),
			1,
			this.space.opacity,
			() => bakePaintFrame(this.flatPolylines(shape), IDENTITY),
			this.space.lengthScale,
		);
		return this.baseStyle;
	}

	/** The outline's offset: the definition's `offset`, else the geometry's own. */
	private offsetOf(shape: ShapeGeometry): Point | undefined {
		return this.options.offset ? this.options.offset(this.input) : shape.offset;
	}

	/** The local TRS with the offset, or null for the identity. */
	private localMatrixWithOffset(shape: ShapeGeometry): Matrix | null {
		const props = this.input;
		let placeX = 0;
		let placeY = 0;
		if (props.place) {
			const delta = readDelta(props.place);
			placeX = delta.x;
			placeY = delta.y;
		}
		const offset = this.offsetOf(shape);
		const offsetX = offset?.x;
		const offsetY = offset?.y;
		const last = this.localCache;
		if (
			last &&
			last.shape === shape &&
			last.x === props.x &&
			last.y === props.y &&
			last.rotation === props.rotation &&
			last.scale === props.scale &&
			last.origin === props.origin &&
			last.placeX === placeX &&
			last.placeY === placeY &&
			last.offsetX === offsetX &&
			last.offsetY === offsetY
		)
			return last.matrix;
		const matrix = this.bakeLocal(shape, placeX, placeY, offsetX, offsetY);
		if (last) {
			last.shape = shape;
			last.x = props.x;
			last.y = props.y;
			last.rotation = props.rotation;
			last.scale = props.scale;
			last.origin = props.origin;
			last.placeX = placeX;
			last.placeY = placeY;
			last.offsetX = offsetX;
			last.offsetY = offsetY;
			last.matrix = matrix;
		} else {
			this.localCache = {
				shape,
				x: props.x,
				y: props.y,
				rotation: props.rotation,
				scale: props.scale,
				origin: props.origin,
				placeX,
				placeY,
				offsetX,
				offsetY,
				matrix,
			};
		}
		return matrix;
	}

	/** `bakeLocalTransform` for the current props. */
	private bakeLocal(
		shape: ShapeGeometry,
		placeX: number,
		placeY: number,
		offsetX: number | undefined,
		offsetY: number | undefined,
	): Matrix | null {
		const props = this.input;
		const scale = props.scale;
		if (!props.rotation && (scale === undefined || scale === 1)) {
			// `bakeLocalTransform`'s pure-translation branch, inlined: a move is
			// this branch every frame, and the call would first wrap its inputs
			// in three objects.
			const hasOffset = offsetX !== undefined;
			const tx = (props.x ?? 0) + placeX + (hasOffset ? offsetX : 0);
			const ty = (props.y ?? 0) + placeY + (hasOffset ? (offsetY ?? 0) : 0);
			return tx || ty ? translate(tx, ty) : null;
		}
		return bakeLocalTransform(
			{
				x: props.x,
				y: props.y,
				rotation: props.rotation,
				scale,
				origin: props.origin,
			},
			{ x: placeX, y: placeY },
			() => this.flatPolylines(shape),
			offsetX === undefined ? undefined : { x: offsetX, y: offsetY as number },
		);
	}

	/* ----------------------------------------------------------- handles */

	/**
	 * A handle's box: the outline where its offset puts it, before the local
	 * TRS. The same array while neither the outline nor the offset changed.
	 */
	protected override localOutline(): readonly Polyline[] | null {
		const shape = this.currentShape();
		if (!shape) return null;
		const offset = this.offsetOf(shape);
		this.localBox ??= memo(
			(lines: Polyline[], offsetX: number, offsetY: number): Polyline[] =>
				offsetX || offsetY
					? bakePolylines(lines, translate(offsetX, offsetY))
					: lines,
		);
		return this.localBox(
			this.flatPolylines(shape),
			offset?.x ?? 0,
			offset?.y ?? 0,
		);
	}

	/** A handle's matrix: the local TRS without the offset. */
	protected override localMatrix(): Matrix | null {
		const shape = this.currentShape();
		if (!shape) return null;
		const offset = this.offsetOf(shape);
		const own = this.localMatrixWithOffset(shape);
		this.handleMatrixOf ??= lastMatrix<Matrix | null>();
		if (!offset || (!offset.x && !offset.y)) return this.handleMatrixOf(own);
		const back = translate(-offset.x, -offset.y);
		return this.handleMatrixOf(own ? compose(own, back) : back);
	}

	/** The first time there is something to paint: starts `drawIn`, if asked. */
	private appear(): void {
		this.appeared = true;
		const drawIn = this.get("drawIn" as keyof P) as ShapeProps["drawIn"];
		if (!drawIn) return;
		const options = drawIn === true ? {} : drawIn;
		this.entrance = 0;
		const abort = new AbortController();
		this.entranceAbort = abort;
		const animation = driveProgress(
			(eased) => {
				this.entrance = eased;
				this.invalidate(Invalidate.SPEC);
			},
			{
				duration: options.duration,
				delay: options.delay,
				easing: options.easing ?? "linear",
			},
		);
		void play(animation, {
			clock: this.context(clockContext),
			reducedMotion: this.context(reducedMotionContext),
			signal: abort.signal,
		});
	}

	protected override disposeContents(): void {
		// A request still in flight lands nowhere.
		this.geometryRequest++;
		this.entranceAbort?.abort();
		this.frameStop?.();
		this.frameStop = null;
	}
}

/**
 * Makes a shape definition: a descriptor and a `geometry` function, run
 * through the shared shape pipeline (theme defaults, transform props, the
 * enclosing space, gradients, reveal, interaction, handles). This is how
 * every built-in shape is made.
 *
 * @param options - See {@link ShapeOptions}.
 * @returns The definition; `create(props)` makes a {@link ShapeNode}.
 * @category Extending
 */
export function defineShape<P extends ShapeProps, I extends keyof P = never>(
	options: ShapeOptions<P, I>,
): Definition<P, ShapeNode<P>, DeclaredInstanceable<P, I>> {
	const definition = definePrimitive<P, ShapeNode<P>, I>({
		name: options.name,
		props: options.props,
		node: (made) => new ShapeNode<P>(made, options as ShapeOptions<P>),
	});
	shapeOptionsByDefinition.set(definition, options);
	return definition;
}

/** Each shape definition's options, for `instances()` (which runs `geometry` per item). */
const shapeOptionsByDefinition = new WeakMap<object, unknown>();

/**
 * @internal The options a {@link defineShape} definition was made from, or
 * undefined for any other definition: how `instances()` reads a shape's
 * `geometry` and `offset`.
 */
export function shapeOptionsOf<P extends ShapeProps>(
	definition: Definition<P, SceneNode<P>, keyof P>,
): ShapeOptions<P> | undefined {
	return shapeOptionsByDefinition.get(definition) as
		| ShapeOptions<P>
		| undefined;
}

/**
 * Bounding box of a set of polylines, or `null` when none of them has a point
 * (`boundsOf([])` would be infinite).
 *
 * @param polylines - Polylines in any one coordinate space.
 * @returns The enclosing box in that same space, or `null` if empty.
 *
 * @category Extending
 */
export function boundsOfPolylines(
	polylines: readonly Polyline[],
): Bounds | null {
	if (!polylines.some((line) => line.length > 0)) return null;
	return boundsOf(polylines as Polyline[]);
}
