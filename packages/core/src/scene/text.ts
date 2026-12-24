/**
 * The text node kind: text positioned in scene units and styled by the active
 * theme, publishing a `TextSpec`. `defineText` makes a definition from a
 * content function; `text` is the plain one. Spans, newlines or a width lay
 * the content out into fragments.
 */

import type { Bounds, Point, Polyline } from "../geometry/index.js";
import { boundsOf } from "../geometry/index.js";
import type { Matrix } from "../geometry/transform.js";
import {
	applyToPoint,
	compose,
	fromTranslationRotationScale,
	invert,
	scaleFactorOf,
	scale as scaleMatrix,
	translate,
} from "../geometry/transform.js";
import type { Readable } from "../reactive/index.js";
import type { TextAnchor } from "../spec/anchor.js";
import {
	anchorAlignment,
	anchorGap,
	keepInsidePadding,
	keepInsideRegion,
	keepInsideShift,
} from "../spec/anchor.js";
import type {
	PlacedInline,
	TextBlockInline,
	TextBlockRun,
	TextStyleInput,
} from "../spec/bake.js";
import {
	bakeTextBlock,
	bakeTextSpec,
	bakeTextStyle,
	textRotation,
} from "../spec/bake.js";
import { readDelta } from "../spec/layout.js";
import {
	baselineOffset,
	fontLoads,
	inkedLabelBox,
	labelBox,
} from "../spec/metrics.js";
import { layoutText } from "../spec/text-layout.js";
import type {
	ClipRegion,
	TextFragment,
	TextSpec,
	TextStyle,
} from "../spec/types.js";
import { resolveColor } from "../themes/roles.js";
import { BaseContainer } from "./container.js";
import {
	frameContext,
	Invalidate,
	lengthScaleOf,
	pixelsPerUnitContext,
	themeContext,
} from "./context.js";
import { fontEpochContext, watchFontLoads } from "./fonts.js";
import type { SceneGraph } from "./graph.js";
import { ANY_CONTEXT, BaseNode, diffSpace, lastMatrix, memo } from "./node.js";
import { definePrimitive } from "./primitive.js";
import type { RichText, TextInline } from "./text-content.js";
import {
	INLINE_MIDDLE,
	isInline,
	plainText,
	textStyleContext,
} from "./text-content.js";
import type { TextNodeProps, TextOptions, TextProps } from "./text-props.js";
import { textProps } from "./text-props.js";
import type {
	ContextKey,
	Definition,
	InvalidateBits,
	SceneNode,
	Space,
} from "./types.js";
import { SpaceChange } from "./types.js";

export type { TextHalo } from "../spec/bake.js";
export type {
	InheritedTextStyle,
	RichText,
	TextInline,
	TextSpan,
} from "./text-content.js";
export { textStyleContext } from "./text-content.js";
export type {
	TextNodeProps,
	TextOptions,
	TextProps,
} from "./text-props.js";
export { textProps } from "./text-props.js";

/** A box's four corners, divided by `perUnit`. */
function boxCorners(box: Bounds, perUnit = 1): Polyline {
	const minX = box.minX / perUnit;
	const minY = box.minY / perUnit;
	const maxX = box.maxX / perUnit;
	const maxY = box.maxY / perUnit;
	return [
		{ x: minX, y: minY },
		{ x: maxX, y: minY },
		{ x: maxX, y: maxY },
		{ x: minX, y: maxY },
	];
}

/**
 * A text node. Made by a {@link defineText} definition's `create`.
 *
 * @typeParam P - The node's props.
 *
 * @category Text & numbers
 */
export class TextNode<
	P extends TextProps = TextProps,
> extends BaseContainer<P> {
	override readonly producesSpec = true;

	private readonly options: TextOptions<P>;
	/** What to draw, or null when a geometry prop changed since it was read. */
	private content: RichText | null = null;
	/**
	 * Scene units: the enclosing groups' scale is folded in, the camera's is
	 * not (the renderer multiplies by the view's scale at paint time). Lazy: a
	 * hidden text node restyles nothing.
	 */
	private style: TextStyle | null = null;
	/** The groups' scale the style was built for. */
	private styleScale = Number.NaN;

	private readonly anchorOf = memo(
		(matrix: Matrix, x: number, y: number): Point =>
			applyToPoint(matrix, { x, y }),
	);
	private readonly plainOf = memo(plainText);
	/** The laid-out block, for rich, multi-line or wrapped text. */
	private readonly blockOf = memo(
		(
			content: RichText,
			style: TextStyle,
			width: number | undefined,
			lineHeight: number | undefined,
			textAlign: CanvasTextAlign | undefined,
			pixelsPerUnit: number,
			_fontEpoch: number,
			_decorations: string,
			_inlineEpoch: number,
		): TextBlock =>
			bakeTextBlock(this.runsOf(content, style), {
				width,
				lineHeight,
				textAlign,
				pixelsPerUnit,
				align: style.align,
				baseline: style.baseline,
			}),
	);
	/** One plain line with a rule under or through it: placed as without one. */
	private readonly ruledLineOf = memo(
		(
			text: string,
			style: TextStyle,
			underline: boolean,
			strikethrough: boolean,
			_fontEpoch: number,
		): TextBlock => {
			const box = labelBox(text, style);
			const fragment: TextFragment = {
				text,
				offset: { x: box.minX, y: baselineOffset(style) },
				style: { ...style, align: "left", baseline: "alphabetic" },
				width: box.maxX - box.minX,
			};
			if (underline) fragment.underline = true;
			if (strikethrough) fragment.strikethrough = true;
			return { fragments: [fragment], box, inlines: [] };
		},
	);
	private readonly specOf = memo(
		(
			text: string,
			at: Point,
			rotation: number | undefined,
			matrix: Matrix,
			style: TextStyle,
			progress: number | undefined,
			zIndex: number | undefined,
			clip: readonly ClipRegion[] | undefined,
			block: TextBlock | undefined,
		): TextSpec | null =>
			bakeTextSpec({
				id: this.id,
				zIndex,
				text,
				at,
				// Scene-space baseline angle: the `rotation` prop plus any enclosing
				// group's rotation. The renderer maps it through the view (which is
				// where the y flip, and so the canvas sign, comes in).
				rotation,
				matrix,
				style,
				progress,
				clip,
				block,
			}),
	);
	private readonly boxOf = memo(
		(
			text: string,
			style: TextStyle,
			block: { box: Bounds } | undefined,
			yUp: boolean,
			perUnit: number,
			_fontEpoch: number,
		): Polyline[] => {
			let box: Bounds;
			if (!block) box = labelBox(text, style, yUp);
			else if (yUp) box = block.box;
			else box = { ...block.box, minY: -block.box.maxY, maxY: -block.box.minY };
			return [boxCorners(box, perUnit)];
		},
	);
	private readonly handleMatrixOf = lastMatrix();
	/** The frame's subscription, held while `keepInside` is on. */
	private frameSource: Readable<Bounds> | null = null;
	private stopFrame: (() => void) | null = null;

	/**
	 * The width a container laying this text out gave it: undefined when no
	 * container does, null for no wrapping. Set, the text is a block hung
	 * from its anchor at the top left, lines aligned by `textAlign`.
	 */
	private layoutWidth: number | null | undefined = undefined;
	/** Inline nodes' boxes in their own units, as last measured. */
	private inlineBounds = new Map<BaseNode, Bounds | null>();
	/** Bumped when an inline node's box changes, so the block lays out again. */
	private inlineEpoch = 0;
	/** The space each inline node was handed, as of the last placement. */
	private inlineSpaces = new Map<BaseNode, Space>();

	constructor(definition: Definition<P>, options: TextOptions<P>) {
		super(definition);
		this.options = options;
	}

	/**
	 * @internal For a container laying this text out (a box): wrap at
	 * `width` (local units; null for no wrapping) and hang the block from the
	 * anchor at its top-left corner. `undefined` hands the text back to its
	 * own props.
	 */
	setLayoutWidth(width: number | null | undefined): void {
		if (width === this.layoutWidth) return;
		// Being laid out or not changes the anchoring (a style); a new width
		// only re-wraps.
		const anchoring =
			(width === undefined) !== (this.layoutWidth === undefined);
		this.layoutWidth = width;
		this.invalidate(
			anchoring ? Invalidate.GEOMETRY | Invalidate.STYLE : Invalidate.GEOMETRY,
		);
	}

	/**
	 * @internal The block's size when wrapped at `width` (local units;
	 * omitted, only newlines break): the longest line's width and every
	 * line's height together, in local units.
	 */
	measure(width?: number): { width: number; height: number } {
		const { scale } = this.units();
		if (!(scale > 0)) return { width: 0, height: 0 };
		const style = this.currentStyle();
		const layout = layoutText(
			this.runsOf(this.currentContent(), style).map((run) =>
				"inline" in run ? run : { text: run.text, font: run.style },
			),
			{
				width: width === undefined ? undefined : width * scale,
				lineHeight: this.lineHeight(),
				pixelsPerUnit: this.context(pixelsPerUnitContext),
			},
		);
		return {
			width: layout.contentWidth / scale,
			height: layout.height / scale,
		};
	}

	/** The line height: the node's, else an inherited one. */
	private lineHeight(): number | undefined {
		return this.props.lineHeight ?? this.context(textStyleContext)?.lineHeight;
	}

	/* ------------------------------------------------------------ stages */

	protected override run(dirty: InvalidateBits): void {
		const content = this.content;
		const style = this.style;
		if (dirty & Invalidate.GEOMETRY) this.content = null;
		if (dirty & Invalidate.STYLE) this.style = null;
		const spec = this.assemble();
		this.publish(spec);
		if (this.childNodes.length > 0) this.placeInline();
		// A container laying this text out sizes it from its content and style.
		if (
			this.layoutWidth !== undefined &&
			(this.content !== content || this.style !== style)
		) {
			this.parentNode?.childContentChanged(this);
		}
	}

	protected override stagesForSpace(change: number): InvalidateBits {
		let bits = 0;
		// The spec folds in the groups' matrix; the style their scale, which
		// it checks for itself, so a group's move keeps the style.
		if (change & (SpaceChange.MATRIX | SpaceChange.POSITIONS)) {
			bits |= Invalidate.TRANSFORM;
		}
		if (change & (SpaceChange.OPACITY | SpaceChange.LENGTH_SCALE)) {
			bits |= Invalidate.STYLE;
		}
		if (change & SpaceChange.CLIP) {
			bits |= Invalidate.SPEC;
			if (this.props.keepInside) bits |= Invalidate.TRANSFORM;
		}
		// Only the handle's box is oriented by `yUp`; it re-measures on read.
		if (change & SpaceChange.Y_UP) bits |= Invalidate.GEOMETRY;
		return bits;
	}

	protected override stagesForContext(
		key: ContextKey<unknown>,
	): InvalidateBits {
		if (key === themeContext) return Invalidate.STYLE;
		if (key === ANY_CONTEXT || key === textStyleContext) {
			return Invalidate.STYLE | Invalidate.GEOMETRY;
		}
		if (key === pixelsPerUnitContext) {
			// Text is measured at its size in design pixels.
			return this.props.lengthUnit === undefined
				? Invalidate.GEOMETRY
				: Invalidate.STYLE | Invalidate.GEOMETRY;
		}
		// A web font loaded: the handle's box re-measures (it is keyed on the
		// font epoch), and anything measuring through `text` reruns.
		return key === fontEpochContext ? Invalidate.GEOMETRY : 0;
	}

	protected override disposeContents(): void {
		super.disposeContents();
		this.stopFrame?.();
		this.stopFrame = null;
		this.frameSource = null;
	}

	/** Joining a graph starts its font-load subscription (once per graph). */
	override attach(graph: SceneGraph): void {
		super.attach(graph);
		if (!graph.fontWatch) watchFontLoads(graph);
	}

	private assemble(): TextSpec | null {
		const props = this.props;
		if (props.visible === false) return null;
		const matrix = this.space.matrix;
		const anchor = this.position();
		return this.specOf(
			this.currentText(),
			this.anchorOf(matrix, anchor.x, anchor.y),
			props.rotation,
			matrix,
			this.currentStyle(),
			props.progress,
			props.zIndex,
			this.space.clip,
			this.currentBlock(),
		);
	}

	private currentContent(): RichText {
		if (this.content === null) {
			this.content = this.options.text(this.props);
			this.adoptInline(this.content);
		}
		return this.content;
	}

	/** Makes the inline nodes in `content` this node's children. */
	private adoptInline(content: RichText): void {
		const nodes: SceneNode[] =
			typeof content === "string"
				? []
				: content.filter(isInline).map((part) => part.inline);
		if (nodes.length === 0 && this.childNodes.length === 0) return;
		super.setChildren(nodes);
		for (const node of [...this.inlineBounds.keys()]) {
			if (node.parentNode !== this) {
				this.inlineBounds.delete(node);
				this.inlineSpaces.delete(node);
			}
		}
	}

	/** The plain text: every run's text together. */
	private currentText(): string {
		return this.plainOf(this.currentContent());
	}

	/**
	 * The laid-out block, or undefined for one plain line (see
	 * {@link isLine}) without a rule, which is drawn as a single run.
	 */
	private currentBlock(): TextBlock | undefined {
		const content = this.currentContent();
		const laidOut = this.layoutWidth !== undefined;
		const width = laidOut ? (this.layoutWidth ?? undefined) : this.props.width;
		const inherited = this.context(textStyleContext);
		const underline = this.props.underline ?? inherited?.underline;
		const strikethrough = this.props.strikethrough ?? inherited?.strikethrough;
		if (this.isLine(content)) {
			if (!underline && !strikethrough) return undefined;
			return this.ruledLineOf(
				content,
				this.currentStyle(),
				underline === true,
				strikethrough === true,
				fontLoads.peek(),
			);
		}
		const { scale } = this.units();
		return this.blockOf(
			content,
			this.currentStyle(),
			width === undefined ? undefined : width * scale,
			this.lineHeight(),
			this.props.textAlign ?? inherited?.textAlign,
			this.context(pixelsPerUnitContext),
			fontLoads.peek(),
			// The runs read these; a change keeps the content's identity.
			`${underline},${strikethrough}`,
			this.inlineEpoch,
		);
	}

	/**
	 * Whether the text is one plain line: no spans, no newline, no width, and
	 * no container laying it out. Its box is the font's em, not a line height.
	 */
	private isLine(content: RichText): content is string {
		return (
			this.layoutWidth === undefined &&
			this.props.width === undefined &&
			typeof content === "string" &&
			!content.includes("\n")
		);
	}

	/** The runs of `content`, each span's style baked over the node's. */
	private runsOf(
		content: RichText,
		base: TextStyle,
	): (TextBlockRun | TextBlockInline)[] {
		const inherited = this.context(textStyleContext);
		const underline = this.props.underline ?? inherited?.underline;
		const strikethrough = this.props.strikethrough ?? inherited?.strikethrough;
		const plain = (text: string): TextBlockRun => {
			const run: TextBlockRun = { text, style: base };
			if (underline) run.underline = true;
			if (strikethrough) run.strikethrough = true;
			return run;
		};
		if (typeof content === "string") return [plain(content)];
		const input = this.styleInput();
		const theme = this.context(themeContext);
		const space = this.space;
		const { scale, lengthScale } = this.units();
		return content.map((part): TextBlockRun | TextBlockInline => {
			if (typeof part === "string") return plain(part);
			if (isInline(part)) return this.inlineRun(part, base);
			const style = bakeTextStyle(
				{
					...input,
					fill: part.color ?? input.fill,
					fontSize: part.fontSize ?? input.fontSize,
					fontFamily: part.fontFamily ?? input.fontFamily,
					fontWeight: part.fontWeight ?? input.fontWeight,
					italic: part.italic ?? input.italic,
					letterSpacing: part.letterSpacing ?? input.letterSpacing,
					opacity: (input.opacity ?? 1) * (part.opacity ?? 1),
				},
				theme,
				scale,
				space.opacity,
				lengthScale,
			);
			const run: TextBlockRun = { text: part.text, style };
			if (part.underline ?? underline) run.underline = true;
			if (part.strikethrough ?? strikethrough) run.strikethrough = true;
			if (part.highlight !== undefined)
				run.highlight = resolveColor(part.highlight, theme);
			return run;
		});
	}

	/* ------------------------------------------------------ inline nodes */

	/** Scene units per unit of an inline node: the text's groups' scale, its own unit aside. */
	private inlineScale(): number {
		const space = this.space;
		return scaleFactorOf(space.matrix) / (space.lengthScale || 1);
	}

	/** Where the text's baseline crosses an inline node, up from its bottom, in its units. */
	private inlineBaseline(
		part: TextInline,
		bounds: Bounds,
		base: TextStyle,
	): number {
		if (part.baseline !== undefined) return part.baseline;
		const own = (part.inline as BaseNode).textBaseline();
		if (own !== null) {
			return this.space.yUp ? own - bounds.minY : bounds.maxY - own;
		}
		const height = bounds.maxY - bounds.minY;
		return height / 2 - (INLINE_MIDDLE * base.fontSize) / this.inlineScale();
	}

	/** The room an inline node takes in its line, in scene units. */
	private inlineRun(part: TextInline, base: TextStyle): TextBlockInline {
		const node = part.inline as BaseNode;
		const bounds = node.ownBounds();
		this.inlineBounds.set(node, bounds);
		if (!bounds) return { inline: { width: 0, ascent: 0, descent: 0 } };
		const scale = this.inlineScale();
		const height = (bounds.maxY - bounds.minY) * scale;
		const descent = this.inlineBaseline(part, bounds, base) * scale;
		return {
			inline: {
				width: (bounds.maxX - bounds.minX) * scale,
				ascent: height - descent,
				descent,
			},
		};
	}

	/** Hands each inline node the space that puts it where the block placed it. */
	private placeInline(): void {
		const props = this.props;
		// Not whether there is a spec: a text of nothing but inline nodes draws
		// no glyphs of its own, and its nodes still show.
		const shown = props.visible !== false && (props.progress ?? 1) > 0;
		const content = this.currentContent();
		const block = this.currentBlock();
		const space = this.space;
		const scale = this.inlineScale();
		const base = this.currentStyle();
		const flip = space.yUp ? 1 : -1;
		const parts = typeof content === "string" ? [] : content;
		const position = this.position();
		const frame = fromTranslationRotationScale({
			...this.anchorOf(space.matrix, position.x, position.y),
			rotation: textRotation(space.matrix, props.rotation),
		});
		const placed = new Map<BaseNode, PlacedInline>();
		for (const inline of block?.inlines ?? []) {
			const part = parts[inline.run];
			if (part && isInline(part)) placed.set(part.inline as BaseNode, inline);
		}
		for (const child of this.childNodes) {
			const at = placed.get(child);
			const bounds = this.inlineBounds.get(child) ?? null;
			let matrix = space.matrix;
			if (at && bounds && shown) {
				const part = parts[at.run] as TextInline;
				const baseline = this.inlineBaseline(part, bounds, base);
				const onBaseline = space.yUp
					? bounds.minY + baseline
					: bounds.maxY - baseline;
				matrix = compose(
					frame,
					compose(
						translate(at.at.x, flip * at.at.y),
						compose(scaleMatrix(scale), translate(-bounds.minX, -onBaseline)),
					),
				);
			}
			const next: Space = {
				matrix,
				opacity: shown && at ? space.opacity * (props.opacity ?? 1) : 0,
				clip: space.clip,
				penScale:
					space.penScale === undefined
						? undefined
						: (space.penScale * scale * (space.lengthScale || 1)) /
							(scaleFactorOf(space.matrix) || 1),
				yUp: space.yUp,
				lengthScale: 1,
			};
			const before = this.inlineSpaces.get(child);
			const change = diffSpace(before, next);
			if (change === 0) continue;
			this.inlineSpaces.set(child, next);
			child.spaceChanged(change);
		}
	}

	override childSpaceFor(child: BaseNode): Space {
		return this.inlineSpaces.get(child) ?? this.space;
	}

	/** Inline nodes are sized by their boxes, so the text hears them change. */
	override get watchesChildGeometry(): boolean {
		return true;
	}

	/** An inline node's box changed: lay the block out again. */
	override childGeometryChanged(child: BaseNode): void {
		if (child.parentNode !== this || !this.inlineBounds.has(child)) return;
		const before = this.inlineBounds.get(child) ?? null;
		if (sameBounds(before, child.ownBounds())) return;
		this.inlineEpoch++;
		this.invalidate(Invalidate.GEOMETRY);
		if (this.layoutWidth !== undefined) {
			this.parentNode?.childContentChanged(this);
		}
	}

	/** The node's own style props, as the baker takes them. */
	private styleInput(): TextStyleInput {
		const props = this.props;
		const inherited = this.context(textStyleContext);
		// Laid out by a container, the block hangs from its top-left corner.
		const laidOut = this.layoutWidth !== undefined;
		const anchored = !laidOut && props.anchor !== undefined;
		const alignment = anchored
			? anchorAlignment(props.anchor as TextAnchor)
			: undefined;
		return {
			fill: props.color ?? inherited?.color,
			fontSize: props.fontSize ?? inherited?.fontSize,
			fontFamily: props.fontFamily ?? inherited?.fontFamily,
			fontWeight: props.fontWeight ?? inherited?.fontWeight,
			italic: props.italic ?? inherited?.italic,
			align: laidOut ? "left" : (alignment?.align ?? props.align),
			baseline: laidOut ? "top" : (alignment?.baseline ?? props.baseline),
			opacity: props.opacity,
			letterSpacing: props.letterSpacing ?? inherited?.letterSpacing,
			halo: props.halo,
		};
	}

	/**
	 * Scene units per authored size: the groups' scale times the text's own
	 * `lengthUnit`, if it has one, and the length scale its theme defaults
	 * are divided by.
	 */
	private units(): { scale: number; lengthScale: number } {
		const space = this.space;
		const groups = scaleFactorOf(space.matrix);
		const unit = this.props.lengthUnit;
		if (unit === undefined)
			return { scale: groups, lengthScale: space.lengthScale };
		const lengthScale = lengthScaleOf(unit, this.context(pixelsPerUnitContext));
		return { scale: (groups * lengthScale) / space.lengthScale, lengthScale };
	}

	private currentStyle(): TextStyle {
		const { scale, lengthScale } = this.units();
		if (this.style && scale === this.styleScale) return this.style;
		this.styleScale = scale;
		this.style = bakeTextStyle(
			this.styleInput(),
			this.context(themeContext),
			scale,
			this.space.opacity,
			lengthScale,
		);
		return this.style;
	}

	/**
	 * Where the text is placed, in local units: `at` (or `x`/`y`) with `place`
	 * folded in, then the anchor's `offset`, then whatever `keepInside` moves.
	 * In a data space `at` and `x`/`y` are data coordinates: they are mapped to
	 * local units once, here, and everything after (`place`, `offset`,
	 * `keepInside`) is in those units.
	 */
	private position(): Point {
		const props = this.props;
		const delta = readDelta(props.place);
		const given = props.at ?? { x: props.x ?? 0, y: props.y ?? 0 };
		const map = this.space.positions;
		const at = map ? map.toScene(given) : given;
		const base = { x: at.x + delta.x, y: at.y + delta.y };
		if (this.layoutWidth !== undefined) return base;
		if (props.anchor !== undefined || props.offset !== undefined) {
			const gap = anchorGap(props.anchor ?? "center", props.offset);
			// `anchorGap` is y up on screen; local y runs the other way on a y-down stage.
			base.x += gap.x;
			base.y += this.space.yUp ? gap.y : -gap.y;
		}
		const padding = keepInsidePadding(props.keepInside);
		if (padding === null) return base;
		const shift = this.keepInsideShift(base, padding);
		return { x: base.x + shift.x, y: base.y + shift.y };
	}

	/**
	 * What must stay in view: the text's box in scene units were it placed at
	 * `at` (local units), with any ink that reaches past a plain line's.
	 */
	private sceneBox(at: Point): Bounds | null {
		const content = this.currentContent();
		const outline = this.isLine(content)
			? boxCorners(
					inkedLabelBox(content, this.currentStyle(), this.space.yUp),
					scaleFactorOf(this.space.matrix) || 1,
				)
			: this.localOutline()?.[0];
		if (!outline) return null;
		const matrix = compose(
			this.space.matrix,
			fromTranslationRotationScale({
				x: at.x,
				y: at.y,
				rotation: this.props.rotation,
			}),
		);
		const corners = outline.map((point) => applyToPoint(matrix, point));
		return boundsOf([corners]);
	}

	/** The local-unit shift that brings the text, placed at `at`, back inside its area. */
	private keepInsideShift(at: Point, padding: number): Point {
		const box = this.sceneBox(at);
		const space = this.space;
		if (!box) return { x: 0, y: 0 };
		const region = keepInsideRegion(this.followFrame().peek(), space.clip);
		const scene = keepInsideShift(box, region, padding);
		if (scene.x === 0 && scene.y === 0) return scene;
		const back = invert(space.matrix);
		return {
			x: back.a * scene.x + back.c * scene.y,
			y: back.b * scene.x + back.d * scene.y,
		};
	}

	/** The scene's frame, followed while `keepInside` is on: a camera move re-places the text. */
	private followFrame(): Readable<Bounds> {
		const frame = this.context(frameContext);
		if (frame !== this.frameSource) {
			this.stopFrame?.();
			this.frameSource = frame;
			this.stopFrame = frame.subscribe(() =>
				this.invalidate(Invalidate.TRANSFORM),
			);
		}
		return frame;
	}

	/* ----------------------------------------------------------- handles */

	/**
	 * The measured box in *local* units, anchored at the origin: the style is
	 * in the enclosing groups' scene units, so dividing by the space's scale
	 * lands back where `x`/`y` live. Oriented for the scene's `yUp`, as the
	 * glyphs are drawn; re-measured after a web font loads.
	 */
	protected override localOutline(): readonly Polyline[] | null {
		const space = this.space;
		return this.boxOf(
			this.currentText(),
			this.currentStyle(),
			this.currentBlock(),
			space.yUp,
			scaleFactorOf(space.matrix) || 1,
			fontLoads.peek(),
		);
	}

	/**
	 * Rotation is about the anchor, so the box rotates about its own origin
	 * before being translated into place; the handle is the rotated box.
	 */
	protected override localMatrix(): Matrix | null {
		const anchor = this.position();
		return this.handleMatrixOf(
			fromTranslationRotationScale({
				x: anchor.x,
				y: anchor.y,
				rotation: this.props.rotation,
			}),
		);
	}

	/** The measured box, as for any drawn node (inline nodes are inside it). */
	override bounds(): Bounds | null {
		return BaseNode.prototype.bounds.call(this);
	}

	override localBounds(): Bounds | null {
		return BaseNode.prototype.localBounds.call(this);
	}
}

/** A laid-out block: its fragments, its box, and where it put inline nodes. */
interface TextBlock {
	fragments: TextFragment[];
	box: Bounds;
	inlines: PlacedInline[];
}

/**
 * Whether two boxes are the same, to rounding: a box measured back through
 * an inverted space wobbles in its last bits as the space moves.
 */
function sameBounds(a: Bounds | null, b: Bounds | null): boolean {
	if (!a || !b) return a === b;
	const tolerance =
		1e-9 *
		Math.max(
			1,
			Math.abs(a.minX),
			Math.abs(a.maxX),
			Math.abs(a.minY),
			Math.abs(a.maxY),
		);
	return (
		Math.abs(a.minX - b.minX) <= tolerance &&
		Math.abs(a.minY - b.minY) <= tolerance &&
		Math.abs(a.maxX - b.maxX) <= tolerance &&
		Math.abs(a.maxY - b.maxY) <= tolerance
	);
}

/**
 * Makes a text definition: `text(props)` gives the string, and the shared
 * text pipeline does the rest (theme defaults, the enclosing space, reveal,
 * interaction, a measured handle).
 *
 * @example
 * ```ts
 * import { defineText, Invalidate, type TextProps, textProps } from "@sophistry/core";
 *
 * interface CounterProps extends TextProps {
 * 	value: number;
 * }
 *
 * export const counter = defineText<CounterProps>({
 * 	name: "Counter",
 * 	props: { ...textProps, value: { default: 0, invalidates: Invalidate.GEOMETRY } },
 * 	text: (props) => String(Math.round(props.value)),
 * });
 * ```
 *
 * @param options - See {@link TextOptions}.
 * @returns The definition; `create(props)` makes a {@link TextNode}.
 * @category Text & numbers
 */
export function defineText<P extends TextProps>(
	options: TextOptions<P>,
): Definition<P, TextNode<P>> {
	return definePrimitive<P, TextNode<P>>({
		name: options.name,
		props: options.props,
		node: (definition) => new TextNode<P>(definition, options),
	});
}

/**
 * Text, positioned in scene units and styled by the active theme: one line,
 * several (`"\n"` breaks), wrapped at a `width`, and styled run by run with
 * {@link TextSpan}s. Font size, letter spacing, width and the anchor are in
 * scene units, so text scales with any enclosing `group`. It is centred on its
 * anchor by default; `align`, `baseline` and `textAlign` move it. Handles
 * (`bounds()`, `pointAt(...)`) are the measured box: its lines, whatever
 * letters they hold.
 *
 * @example
 * ```ts
 * import { createScene, text } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.root.add(text.create({ text: "x²", x: 1, fontSize: 0.5 }));
 * scene.root.add(
 * 	text.create({
 * 		text: ["The ", { text: "derivative", fontWeight: 700, color: "#58c4dd" }, " measures change."],
 * 		width: 4,
 * 		y: -1,
 * 	}),
 * );
 * ```
 *
 * @category Text and formulas
 */
export const text = defineText<TextNodeProps>({
	name: "Text",
	props: {
		...textProps,
		text: { default: "", invalidates: Invalidate.GEOMETRY },
	},
	text: (props) => props.text ?? "",
});
