/**
 * `mathTex`: a TeX formula as scene geometry. CSS lays the formula out
 * (`measure.ts`) and the contours come from KaTeX's own fonts (`outline.ts`),
 * so a formula reveals by arc length, takes gradients and morphs like any
 * shape.
 *
 * It is a composite that owns
 * the typesetting (a `LatexSource`) and builds its outline nodes from the
 * placed formula: one `MathTexOutline` shape for the whole formula (a plain single shape), or one per part when `partFill` colours parts
 * differently. The handle is the node itself: `pending()`, `ready()`,
 * `placed()`, `parts()`, `partBounds(index)`, `status`.
 *
 * ## Pending and errors
 *
 * Typesetting starts at the node's first commit and again in the commit
 * after `tex`, `displayMode` or `macros` change. Until the first formula
 * lands the node draws nothing (its siblings draw as usual); while a later
 * one typesets, the previous formula stays up. A formula already typeset
 * elsewhere (the outline cache shares one request per formula) is taken in
 * the same commit. A failure clears the formula and is reported to
 * `onError`; without `onError` it is rethrown from the next commit, as an
 * async shape geometry's rejection is. Either way `ready()` rejects with it
 * and `error()` returns it, and a new `tex` recovers.
 */

import { draw } from "../anim/draw.js";
import { play } from "../anim/timeline.js";
import { boundsOf, centerOf } from "../geometry/bounds.js";
import type { Bounds, Point, Polyline } from "../geometry/path/types.js";
import { applyToPoint, compose, invert } from "../geometry/transform.js";
import { writeLagRatio } from "../geometry/write-phase.js";
import type { Readable } from "../reactive/readable.js";
import { derive, track } from "../reactive/track.js";
import type {
	Changes,
	CompositeContext,
	CompositeOptions,
} from "../scene/composite.js";
import { CompositeNode } from "../scene/composite.js";
import {
	frameContext,
	Invalidate,
	reducedMotionContext,
} from "../scene/context.js";
import type {
	ShapeInstanceable,
	ShapeNode,
	ShapeProps,
} from "../scene/shape.js";
import { defineShape, shapeProps } from "../scene/shape.js";
import type {
	CreateArguments,
	CreateProps,
	Definition,
	InvalidateBits,
	PropDescriptor,
	PropsDescriptor,
	SceneNode,
} from "../scene/types.js";
import { SpaceChange } from "../scene/types.js";
import {
	forwardedProps,
	forwardHandlers,
	forwardProps,
	rawProp,
} from "../shapes/forward.js";
import type { KeepInside, TextAnchor, TextOffset } from "../spec/anchor.js";
import {
	anchorShift,
	keepInsidePadding,
	keepInsideRegion,
	keepInsideShift,
} from "../spec/anchor.js";
import type { TextHalo } from "../spec/bake.js";
import { bakeLocalTransform, bakePolylines } from "../spec/bake.js";
import type { PaintSpec } from "../spec/gradient.js";
import { readDelta } from "../spec/layout.js";
import { roles } from "../themes/roles.js";
import type { LatexHandle, LatexOptions, LatexStatus } from "./latex.js";
import {
	disposedError,
	LatexReadables,
	LatexSource,
	ReadyWaiters,
} from "./latex.js";
import { OUTLINE_RATIO } from "./outline-stroke.js";
import type { PlacedLatex, PlacedPart } from "./placed.js";

/**
 * Per-part paint for {@link mathTex} (Manim's `tex_to_color_map`): a
 * function of the part and its index, or a record from a glyph's source
 * character to its paint (`{ x: "gold", y: "tomato" }`). Parts it gives no
 * paint (`undefined`, or a character not in the record; rules and stretchy
 * pieces have no character) take the colour the formula gave them with
 * `\\textcolor` (a theme role such as `\\textcolor{highlight}{x}`, or any
 * colour KaTeX understands), then `fill`.
 *
 * @category Components
 */
export type PartFill =
	| ((part: PlacedPart, index: number) => PaintSpec | undefined)
	| Readonly<Record<string, PaintSpec>>;

/**
 * Props for {@link mathTex}: any shape prop, plus the formula and its
 * typesetting options.
 *
 * @category Components
 */
export interface MathTexProps extends ShapeProps, LatexOptions {
	/** TeX source, as KaTeX understands it (e.g. `"\\frac{a}{b}"` in a JS string). */
	tex: string;
	/**
	 * Colours parts individually; see {@link PartFill}. With it the formula is
	 * one shape node per part instead of one for the whole (gradients then
	 * span each part, not the formula), and `progress` still writes it as a
	 * whole.
	 */
	partFill?: PartFill;
	/**
	 * The position as one point, which wins over `x`/`y` and can be bound to a
	 * `Readable` point. Without an `anchor` the formula's centre goes there.
	 * Like `x`/`y`, a data point inside an `axes`; `offset` and `keepInside`
	 * padding stay in scene units.
	 */
	at?: Point;
	/**
	 * Which point of the formula's box sits on the position (`at`, or
	 * `x`/`y`): one of `"center"`, `"left"`, `"right"`, `"top"`, `"bottom"`,
	 * `"top-left"`, `"top-right"`, `"bottom-left"`, `"bottom-right"`. The box
	 * is the typeset formula's own, known once it lands, and the formula is
	 * placed by it in the same commit that shows it: nothing is drawn before,
	 * so it never appears in one place and moves to another. A formula that
	 * re-typesets (new `tex`, `fontSize`, `displayMode`) is re-anchored by its
	 * new box as it replaces the old one. Without an anchor, `x`/`y` move the
	 * formula's centre as before.
	 */
	anchor?: TextAnchor;
	/**
	 * How far the formula stands off its position: a number is a gap in scene
	 * units, away from the position along the side the anchor names (with
	 * `anchor: "left"` the formula moves right); a vector `{ x, y }` is a
	 * displacement as given (y up).
	 */
	offset?: TextOffset;
	/**
	 * Shifts the formula back inside the stage, or inside its nearest clip
	 * area, when its box would run past an edge. `true`, or `{ padding }` to
	 * leave room at the edge.
	 */
	keepInside?: boolean | KeepInside;
	/**
	 * A soft outline in the background colour behind the glyphs, so the
	 * formula reads over lines and grids: `true` for the defaults (the theme's
	 * background, a quarter of `fontSize` wide) or `{ color, width }`. It is
	 * drawn as one shape under the whole formula, including under `partFill`
	 * parts. Defaults to none.
	 */
	halo?: boolean | TextHalo;
	/** Called with the placed parts whenever the placed formula changes (a new formula, or a new `fontSize`). */
	onTypeset?: (placed: PlacedLatex) => void;
}

/** The props of the outline shape: shape props plus the parts it draws. */
interface MathTexOutlineProps extends ShapeProps {
	/** The parts, placed in scene units, y up. */
	parts?: readonly PlacedPart[];
	/** The formula's size, for the width of the outline being written. */
	fontSize?: number;
}

const NONE: Polyline[] = [];

/** A halo's default width, as a fraction of the formula's `fontSize` (as for text). */
const HALO_WIDTH = 0.25;

/**
 * The formula's own shape: every part's contours in one node, written the
 * way Manim writes a `MathTex`: `progress` runs over the parts with a lag,
 * each tracing its outline and then filling in. Fill alone when finished,
 * as Manim's `MathTex` (`stroke_width=0`): a stroke on a glyph only thickens
 * it. What {@link mathTex} puts in its subtree.
 *
 * @internal
 */
export const mathTexOutline = defineShape<
	MathTexOutlineProps,
	ShapeInstanceable
>({
	name: "MathTexOutline",
	props: {
		...shapeProps,
		parts: { invalidates: Invalidate.GEOMETRY },
		fontSize: { default: 1, invalidates: Invalidate.GEOMETRY },
	},
	geometry: (props) => {
		const parts = props.parts ?? [];
		const pieces: number[] = [];
		let start = 0;
		for (const part of parts) {
			pieces.push(start);
			start += part.polylines.length;
		}
		return {
			polylines:
				parts.length > 0 ? parts.flatMap((part) => part.polylines) : NONE,
			closed: true,
			write: {
				pieces,
				outlineWidth: (props.fontSize ?? 1) * OUTLINE_RATIO,
			},
		};
	},
	styleProps: (props, theme) => ({
		...props,
		fill: props.fill ?? theme.palette.foreground,
		strokeWidth: props.strokeWidth ?? 0,
	}),
});

type OutlineNode = ShapeNode<MathTexOutlineProps>;

/** The outline props the composite binds its shapes to. */
const forwarded = forwardedProps<MathTexOutlineProps, "parts" | "fontSize">(
	mathTexOutline.descriptor,
	["parts", "fontSize"],
);
/** Position props the composite sets itself (see `MathTexNode.placementOf`). */
const positionKeys = new Set<keyof MathTexProps>(["x", "y"]);
const forwardedKeys = (Object.keys(forwarded) as (keyof MathTexProps)[]).filter(
	(key) => !positionKeys.has(key),
);
/** What the halo shape takes from the composite: how it is moved, turned and ordered. */
const haloKeys: (keyof MathTexProps)[] = [
	"opacity",
	"zIndex",
	"rotation",
	"scale",
	"origin",
	"place",
];
/** Forwarded keys a per-part shape takes from the composite as derived values instead. */
const perPartKeys = new Set<keyof MathTexProps>([
	"progress",
	"origin",
	"drawIn",
]);
const perPartForwardedKeys = forwardedKeys.filter(
	(key) => !perPartKeys.has(key),
);

/** The props whose change means a new typesetting request. */
const TYPESET_KEYS = new Set<PropertyKey>(["tex", "displayMode", "macros"]);

const mathTexProps = {
	...forwarded,
	tex: { default: "", invalidates: Invalidate.UPDATE },
	fontSize: { default: 1, invalidates: Invalidate.UPDATE },
	displayMode: { default: true, invalidates: Invalidate.UPDATE },
	macros: { invalidates: Invalidate.UPDATE },
	partFill: { invalidates: Invalidate.UPDATE },
	at: { invalidates: Invalidate.UPDATE },
	anchor: { invalidates: Invalidate.UPDATE },
	offset: { invalidates: Invalidate.UPDATE },
	keepInside: { invalidates: Invalidate.UPDATE },
	halo: { invalidates: Invalidate.UPDATE },
	onError: { kind: "event", invalidates: Invalidate.NONE },
	onTypeset: { kind: "event", invalidates: Invalidate.NONE },
} as PropsDescriptor<MathTexProps>;

/** A part's own paint under `partFill`, or undefined for the formula's `fill`. */
function paintOf(
	partFill: PartFill,
	part: PlacedPart,
	index: number,
): PaintSpec | undefined {
	if (typeof partFill === "function") return partFill(part, index);
	return part.char === undefined ? undefined : partFill[part.char];
}

/**
 * Where part `index` of `count` stands in an overall write at `progress`:
 * its own window of Manim's lagged `Write` (see `writePhase`), so one node per
 * part, each written alone, moves exactly as the parts of one node do.
 */
function partProgress(progress: number, index: number, count: number): number {
	const lagRatio = writeLagRatio(count);
	const span = (count - 1) * lagRatio + 1;
	return Math.min(1, Math.max(0, progress * span - index * lagRatio));
}

/** A `\\` (TeX's line break) running straight into a letter: `\\frac`, `\\alpha`. */
const DOUBLED_BACKSLASH = /\\\\[A-Za-z]/;

const warnedTex = new Set<string>();

/**
 * Warns, in development, about a formula that looks like a command whose
 * backslash was doubled. A JSX attribute string (`tex="\\frac{a}{b}"`) is
 * not a JavaScript string: its backslashes are not escapes, so both reach
 * KaTeX, which reads `\\` as a line break and then the word `frac`. Write
 * `tex={"\\frac{a}{b}"}` or `tex={String.raw`\frac{a}{b}`}` instead.
 */
function warnDoubledBackslash(tex: string): void {
	const production = (import.meta as { env?: { PROD?: boolean } }).env?.PROD;
	if (production || warnedTex.has(tex) || !DOUBLED_BACKSLASH.test(tex)) return;
	warnedTex.add(tex);
	console.warn(
		`@sophistry/core/latex: the formula ${JSON.stringify(tex)} has a doubled backslash before a letter, which TeX reads as a line break. A JSX attribute string such as tex="\\frac{a}{b}" keeps both backslashes: write tex={"\\frac{a}{b}"} or tex={String.raw\`\\frac{a}{b}\`} instead.`,
	);
}

/**
 * The {@link mathTex} node: a composite whose subtree is the formula's
 * outline, and the formula's handle.
 *
 * @category Components
 */
export class MathTexNode
	extends CompositeNode<MathTexProps>
	implements LatexHandle
{
	readonly status: Readable<LatexStatus>;
	private readonly latex: LatexSource;
	private readonly readables = new LatexReadables();
	private readonly waiters = new ReadyWaiters();
	private composite: CompositeContext<MathTexProps> | null = null;
	/** The placed formula changed since the children were built. */
	private placedStale = false;
	/** A typesetting prop was written since the last request. */
	private typesetStale = true;
	private running = false;
	/** A failure with no `onError` to contain it: rethrown from the next commit. */
	private uncaught: { error: unknown } | null = null;
	private lastTypeset: PlacedLatex | null = null;
	/** How much of a formula written part by part `drawIn` has revealed. */
	private readonly entrance = track(1);
	private entranceStarted = false;
	private entranceAbort: AbortController | null = null;
	/** Unsubscribes from the frame, while `keepInside` is on. */
	private frameStop: (() => void) | null = null;
	/** All the placed parts' contours, for the default pivot of `partBounds`. */
	private flatCache: { placed: PlacedLatex; lines: Polyline[] } | null = null;

	constructor(
		definition: Definition<MathTexProps>,
		options: CompositeOptions<MathTexProps>,
	) {
		super(definition, options);
		this.latex = new LatexSource(() => this.latexChanged());
		this.status = this.readables.view(() => this.currentStatus());
	}

	/* ------------------------------------------------------------ handle */

	pending(): boolean {
		return this.currentStatus() === "pending";
	}

	error(): unknown {
		return this.latex.error();
	}

	/**
	 * Resolves once the formula for the current props is typeset: a `tex`
	 * written just before is waited for (typesetting starts at the node's
	 * next commit, so a node never added to a scene waits until it is).
	 * Rejects if typesetting fails, and with an `AbortError` if the node is
	 * disposed first.
	 */
	ready(): Promise<void> {
		if (this.disposed) return Promise.reject(disposedError());
		if (!this.awaitingCommit()) {
			const status = this.latex.status();
			if (status === "ready") return Promise.resolve();
			if (status === "failed") return Promise.reject(this.latex.error());
		}
		return this.waiters.wait();
	}

	/** The placed formula (centred on the origin, scene units, y up), or null before it lands. */
	placed(): PlacedLatex | null {
		return this.latex.placed();
	}

	/** The placed parts in reading order (none before the formula lands). */
	parts(): readonly PlacedPart[] {
		return this.latex.placed()?.parts ?? [];
	}

	/**
	 * Part `index`'s box in scene units, after the formula's transform and the
	 * enclosing space (what `bounds()` is for the whole formula): to point a
	 * brace or an arrow at one glyph. Null for a part that does not exist.
	 */
	partBounds(index: number): Bounds | null {
		this.refresh();
		const placed = this.latex.placed();
		const part = placed?.parts[index];
		if (!placed || !part) return null;
		const props = this.positioned();
		const local = bakeLocalTransform(props, readDelta(props.place), () =>
			this.flatPolylines(placed),
		);
		const space = this.space.matrix;
		const matrix = local ? compose(space, local) : space;
		return boundsOf(bakePolylines(part.polylines, matrix));
	}

	/**
	 * The y of the formula's first baseline, in its parent's units (where
	 * `x`/`y` live): text the formula is set into sits on it. Null before
	 * the formula lands.
	 */
	override textBaseline(): number | null {
		const placed = this.latex.placed();
		if (!placed || placed.baseline === undefined) return null;
		const props = this.positioned();
		const local = bakeLocalTransform(props, readDelta(props.place), () =>
			this.flatPolylines(placed),
		);
		const point = { x: 0, y: placed.baseline };
		return local ? applyToPoint(local, point).y : point.y;
	}

	/* ------------------------------------------------------------ stages */

	protected override propChanged<K extends keyof MathTexProps>(
		key: K,
		descriptor: PropDescriptor<MathTexProps[K]>,
	): void {
		if (TYPESET_KEYS.has(key) && !this.typesetStale) {
			this.typesetStale = true;
			this.readables.notify();
		}
		super.propChanged(key, descriptor);
	}

	protected override run(dirty: InvalidateBits): void {
		this.running = true;
		try {
			super.run(dirty);
			if (this.placedStale && this.composite) {
				this.setChildren(this.build(this.composite));
			}
		} finally {
			this.running = false;
		}
		this.settleWaiters();
		const uncaught = this.uncaught;
		if (uncaught) {
			this.uncaught = null;
			throw uncaught.error;
		}
	}

	protected override disposeContents(): void {
		super.disposeContents();
		this.entranceAbort?.abort();
		this.latex.dispose();
		this.waiters.dispose();
		this.composite = null;
	}

	/** @internal `setup`: the first request and the first children. */
	setupTree(context: CompositeContext<MathTexProps>): readonly SceneNode[] {
		this.composite = context;
		this.typeset();
		return this.build(context);
	}

	/** @internal `update`: a new request, handlers, and children for what changed. */
	updateTree(
		changed: Changes<MathTexProps>,
		context: CompositeContext<MathTexProps>,
	): readonly SceneNode[] | undefined {
		if (changed.has("fontSize") || this.typesetStale) this.typeset();
		const rebuilt =
			this.placedStale || changed.has("partFill") || changed.has("halo")
				? this.build(context)
				: undefined;
		const position = rebuilt ? undefined : this.positionProps(context);
		for (const child of rebuilt ?? this.children) {
			forwardHandlers(changed, context, child);
			if (position) (child as OutlineNode).update(position);
		}
		return rebuilt;
	}

	/* ----------------------------------------------------------- private */

	/** Status as the handle reports it: pending while a request is still to be made. */
	private currentStatus(): LatexStatus {
		return this.awaitingCommit() ? "pending" : this.latex.status();
	}

	/** Whether the next commit may start a new request (not set up, or a typesetting prop written). */
	private awaitingCommit(): boolean {
		return this.composite === null || this.typesetStale;
	}

	/** The props with `x`/`y` replaced by where the formula really stands, once anchored. */
	private positioned(): Readonly<MathTexProps> {
		const props = this.props;
		const at = this.composite ? this.placementOf(this.composite) : null;
		return at ? { ...props, x: at.x, y: at.y } : props;
	}

	/**
	 * Where the formula's centre goes, in the parent's units, when `at`,
	 * `anchor`, `offset`, `keepInside` or a data space place it; null when none
	 * does (then `x`/`y` are bound as they are). The formula's box is known only once it
	 * has landed, so before that there is nothing to place (and nothing drawn).
	 */
	private placementOf(context: CompositeContext<MathTexProps>): Point | null {
		const props = this.props;
		const placed = this.latex.placed();
		const anchored =
			props.at !== undefined ||
			props.anchor !== undefined ||
			props.offset !== undefined;
		const padding = keepInsidePadding(props.keepInside);
		// In a data space `at` and `x`/`y` are data points: mapped to scene
		// units here, once. The outline shapes take the result as it is.
		const map = context.space(SpaceChange.POSITIONS).positions;
		if (!placed || (!anchored && padding === null && !map)) return null;

		const given = props.at ?? { x: props.x ?? 0, y: props.y ?? 0 };
		const here = map ? map.toScene(given) : given;
		let centre = here;
		const scale = props.scale ?? 1;
		const turn = props.rotation ?? 0;
		// The formula's box about its centre, as scaled and turned.
		const cos = Math.abs(Math.cos(turn));
		const sin = Math.abs(Math.sin(turn));
		const halfWidth = (placed.width * scale) / 2;
		const halfHeight = (placed.height * scale) / 2;
		const reach = {
			x: cos * halfWidth + sin * halfHeight,
			y: sin * halfWidth + cos * halfHeight,
		};
		if (anchored) {
			centre = anchorShift(
				{ minX: -reach.x, minY: -reach.y, maxX: reach.x, maxY: reach.y },
				props.anchor ?? "center",
				here,
				props.offset,
			);
		}
		if (padding !== null) {
			this.watchFrame(context);
			const space = context.space(SpaceChange.MATRIX | SpaceChange.CLIP);
			const delta = readDelta(props.place);
			const at = { x: centre.x + delta.x, y: centre.y + delta.y };
			const corners = [
				{ x: at.x - reach.x, y: at.y - reach.y },
				{ x: at.x + reach.x, y: at.y - reach.y },
				{ x: at.x + reach.x, y: at.y + reach.y },
				{ x: at.x - reach.x, y: at.y + reach.y },
			].map((corner) => applyToPoint(space.matrix, corner));
			const region = keepInsideRegion(
				context.context(frameContext).peek(),
				space.clip,
			);
			const shift = keepInsideShift(boundsOf([corners]), region, padding);
			if (shift.x !== 0 || shift.y !== 0) {
				const back = invert(space.matrix);
				centre = {
					x: centre.x + back.a * shift.x + back.c * shift.y,
					y: centre.y + back.b * shift.x + back.d * shift.y,
				};
			}
		}
		return centre;
	}

	/** The `x`/`y` bound to the outline shapes: the placement, or the props as they are. */
	private positionProps(context: CompositeContext<MathTexProps>) {
		const at = this.placementOf(context);
		return at
			? { x: at.x, y: at.y }
			: { x: rawProp(context, "x"), y: rawProp(context, "y") };
	}

	/** Follows the frame while `keepInside` is on: a camera move places the formula again. */
	private watchFrame(context: CompositeContext<MathTexProps>): void {
		if (this.frameStop) return;
		const frame = context.context(frameContext);
		this.frameStop = frame.subscribe(() => context.invalidate("keepInside"));
		context.onDispose(() => {
			this.frameStop?.();
			this.frameStop = null;
		});
	}

	private typeset(): void {
		const props = this.props;
		this.typesetStale = false;
		warnDoubledBackslash(props.tex ?? "");
		this.latex.typeset(props.tex ?? "", {
			displayMode: props.displayMode,
			macros: props.macros,
			fontSize: props.fontSize,
			onError: (error, tex) => this.props.onError?.(error, tex),
		});
	}

	/** The source told us the placed formula or the status changed. */
	private latexChanged(): void {
		this.placedStale = true;
		if (this.latex.status() === "failed" && !this.props.onError) {
			this.uncaught = { error: this.latex.error() };
		}
		if (!this.running) this.invalidate(Invalidate.UPDATE);
		this.readables.notify();
		const placed = this.latex.placed();
		if (placed && placed !== this.lastTypeset) {
			this.lastTypeset = placed;
			this.props.onTypeset?.(placed);
		}
		this.settleWaiters();
	}

	/** Settles `ready()` waiters once the current props' formula has landed or failed. */
	private settleWaiters(): void {
		if (this.waiters.size === 0 || this.awaitingCommit()) return;
		const status = this.latex.status();
		if (status === "ready") this.waiters.settle();
		else if (status === "failed") {
			this.waiters.settle({ error: this.latex.error() });
		}
	}

	private flatPolylines(placed: PlacedLatex): Polyline[] {
		if (this.flatCache?.placed !== placed) {
			this.flatCache = {
				placed,
				lines: placed.parts.flatMap((part) => part.polylines),
			};
		}
		return this.flatCache.lines;
	}

	/**
	 * The outline nodes for the placed formula: none before it lands, one
	 * shape for the whole formula, or with `partFill` one per part.
	 */
	private build(context: CompositeContext<MathTexProps>): SceneNode[] {
		this.placedStale = false;
		const props = this.props;
		const placed = this.latex.placed();
		const partFill = props.partFill;
		// One shape per part when something colours parts apart: `partFill`, or
		// a `\textcolor` in the formula.
		const perPart =
			placed !== null &&
			(partFill !== undefined || placed.parts.some((part) => part.color));
		const whole = placed && !perPart ? [placed] : [];
		const parts = placed && perPart ? placed.parts : [];

		const position = this.positionProps(context);
		const halo = this.haloNodes(context, placed, position);

		const wholeNodes = context.list<PlacedLatex, OutlineNode>("whole", whole, {
			key: () => "whole",
			create: (current) => {
				const node = mathTexOutline.create();
				forwardProps(context, node, forwardedKeys);
				return node.update({
					parts: current.parts,
					fontSize: props.fontSize,
					...position,
				});
			},
			update: (node, current) => {
				node.update({
					parts: current.parts,
					fontSize: props.fontSize,
					...position,
				});
			},
		});
		if (!placed || !perPart) return [...halo, ...wholeNodes];

		// One shape per part. Each writes alone over its window of the whole
		// write, and pivots about the formula's centre, so the parts move as
		// the single shape would.
		const count = parts.length;
		const center = centerOf(boundsOf(this.flatPolylines(placed)));
		const progress = derive(
			[rawProp(context, "progress"), this.entrance],
			(value, entrance) => (value ?? 1) * entrance,
		);
		this.startEntrance(context);
		const origin = derive(
			rawProp(context, "origin"),
			(value) => value ?? center,
		);
		const partNodes = context.list<PlacedPart, OutlineNode>("parts", parts, {
			key: (_part, index) => index,
			create: (part, index) => {
				const node = mathTexOutline.create();
				forwardProps(context, node, perPartForwardedKeys);
				return this.updatePart(
					node,
					part,
					index,
					count,
					progress,
					origin,
					position,
				);
			},
			update: (node, part, index) => {
				this.updatePart(node, part, index, count, progress, origin, position);
			},
		});
		return [...halo, ...partNodes];
	}

	/**
	 * The halo: the whole formula's contours once more, filled and stroked in
	 * the halo colour, drawn first so every glyph sits on it. It is always
	 * fully written (a reveal of the glyphs does not trace the halo) and
	 * hidden only while nothing of the formula is revealed.
	 */
	private haloNodes(
		context: CompositeContext<MathTexProps>,
		placed: PlacedLatex | null,
		position: { x: unknown; y: unknown },
	): OutlineNode[] {
		const props = this.props;
		const spec = props.halo;
		const own = spec === true ? {} : spec || undefined;
		const progress = rawProp(context, "progress");
		const visible = rawProp(context, "visible");
		const style = own
			? {
					fill: own.color ?? roles.background,
					stroke: own.color ?? roles.background,
					strokeWidth: own.width ?? (props.fontSize ?? 1) * HALO_WIDTH,
				}
			: null;
		const apply = (node: OutlineNode, current: PlacedLatex) =>
			node.update({
				parts: current.parts,
				fontSize: props.fontSize,
				...style,
				...(position as { x: number; y: number }),
				lineJoin: "round",
				progress: 1,
				visible: derive(
					[progress, visible] as const,
					(written, shown) => shown !== false && (written ?? 1) > 0,
				),
			});
		return context.list<PlacedLatex, OutlineNode>(
			"halo",
			placed && style ? [placed] : [],
			{
				key: () => "halo",
				create: (current) => {
					const node = mathTexOutline.create();
					forwardProps(context, node, haloKeys);
					return apply(node, current);
				},
				update: (node, current) => {
					apply(node, current);
				},
			},
		);
	}

	/**
	 * `drawIn` on a formula written part by part: the parts' windows run over
	 * one shared reveal, started when the formula first lands. (A formula in
	 * one shape draws itself in through the shape's own `drawIn`.)
	 */
	private startEntrance(context: CompositeContext<MathTexProps>): void {
		const drawIn = this.props.drawIn;
		if (this.entranceStarted || !drawIn) return;
		this.entranceStarted = true;
		const options = drawIn === true ? {} : drawIn;
		this.entrance.set(0);
		const abort = new AbortController();
		this.entranceAbort = abort;
		void play(draw(this.entrance, { ...options, from: 0 }), {
			clock: context.clock,
			reducedMotion: context.context(reducedMotionContext),
			signal: abort.signal,
		});
	}

	private updatePart(
		node: OutlineNode,
		part: PlacedPart,
		index: number,
		count: number,
		progress: Readable<number | undefined>,
		origin: Readable<MathTexProps["origin"]>,
		position: { x: unknown; y: unknown },
	): OutlineNode {
		const props = this.props;
		const paint = props.partFill
			? paintOf(props.partFill, part, index)
			: undefined;
		return node.update({
			parts: [part],
			fontSize: props.fontSize,
			...(position as { x: number; y: number }),
			fill:
				paint ??
				part.color ??
				rawProp(this.composite as CompositeContext<MathTexProps>, "fill"),
			progress: derive(progress, (value) =>
				partProgress(value ?? 1, index, count),
			),
			origin,
		});
	}
}

const mathTexOptions: CompositeOptions<MathTexProps> = {
	name: "MathTex",
	props: mathTexProps,
	// `x`/`y` go to the outline shapes as written; they map them.
	positions: "through",
	setup: (context) =>
		(context.node as unknown as MathTexNode).setupTree(context),
	update: (changed, context) =>
		(context.node as unknown as MathTexNode).updateTree(changed, context),
};

/**
 * Renders a TeX formula, centred on its position. `progress` writes it glyph
 * by glyph as Manim's `Write` does, so `draw(node)` is `Write`. A finished
 * formula is fill alone (theme foreground by default); `partFill` colours
 * parts individually (Manim's `tex_to_color_map`). Typesetting is async: the
 * rest of the scene paints at once, the formula appears when it lands, and
 * scripts should `await node.ready()` before animating. The node is the
 * handle: `pending()`, `ready()`, `error()`, `status`, `placed()`, `parts()`,
 * `partBounds(index)`, plus every node handle (`bounds()`, ...). See the
 * module doc for pending and error behaviour. Use `text` for prose.
 *
 * @see {@link https://sophistry.dev/tours/animated-explainer/formulas-that-write-and-morph/}
 * @see {@link mathTransform}
 *
 * @example
 * ```ts
 * import { createScene, draw, track } from "@sophistry/core";
 * import { mathTex } from "@sophistry/core/latex";
 *
 * const scene = createScene({ host: document.querySelector("#figure")!, units: 8 });
 * const drawn = track(0);
 * const formula = scene.add(
 * 	mathTex.create({ tex: "e^{i\\pi} + 1 = 0", fontSize: 1.4, progress: drawn }),
 * );
 * await formula.ready();
 * await scene.play(draw(drawn, { duration: 3 }));
 * ```
 *
 * @category Text and formulas
 */
export const mathTex: Definition<MathTexProps, MathTexNode> = Object.freeze({
	kind: "composite",
	name: "MathTex",
	descriptor: mathTexProps,
	container: false,
	create: (...args: CreateArguments<MathTexProps>) =>
		new MathTexNode(mathTex, mathTexOptions).init(
			args[0] as CreateProps<MathTexProps> | undefined,
		),
});
