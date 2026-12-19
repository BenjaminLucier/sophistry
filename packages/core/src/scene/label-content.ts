/**
 * Labels the caller decides: a plain string (text, as before) or a scene
 * node (a `mathTex`, a group, anything), placed beside an anchor point.
 *
 * A node's size is not always known when it is added (a formula typesets
 * asynchronously), so the node sits in a holder group and the holder is
 * moved onto the anchor once the node's own box exists; a node with a
 * `ready()` (as `mathTex` has) is waited for while it reports `pending()`,
 * and the placement reruns when it lands. Core never knows what the node is.
 *
 * Internal: not in the barrel.
 */

import type { Bounds, Point } from "../geometry/index.js";
import type { Readable } from "../reactive/index.js";
import { anchorFacing, anchorShift } from "../spec/anchor.js";
import type { Vec2 } from "../spec/layout.js";
import type { ColorSpec } from "../themes/roles.js";
import type { CompositeContext } from "./composite.js";
import { group } from "./group.js";
import type { TextHalo, TextNodeProps } from "./text.js";
import { text } from "./text.js";
import type { ContainerNode, SceneNode } from "./types.js";

/** What an anchored label needs. */
export interface AnchoredLabelOptions {
	text: string;
	/** The point to sit beside, in the enclosing space's units. */
	at: Point;
	direction: Vec2;
	gap: number;
	fontSize: number;
	color: ColorSpec;
	zIndex?: number;
	opacity?: number;
	progress?: number;
	/** An outline around the glyphs; see `TextNodeProps.halo`. */
	halo?: boolean | TextHalo;
}

/**
 * The `text` position props that put a label beside `at`: its box point
 * facing `at` (`anchor`) on `at`, pushed off along `direction` by `gap`
 * (`offset`).
 *
 * @param at - The point the label sits beside.
 * @param direction - The unit direction to push the label off along.
 * @param gap - How far from `at`, in the enclosing space's units.
 * @returns The label's `x`, `y`, `anchor` and `offset`.
 * @category Extending
 */
export function besideLabelProps(at: Point, direction: Vec2, gap: number) {
	return {
		x: at.x,
		y: at.y,
		anchor: anchorFacing(direction),
		offset: { x: direction.x * gap, y: direction.y * gap },
	};
}

/**
 * The `text` props of a label that sits beside a point: the box point facing
 * the point (`anchor`) on the point, pushed off along `direction` by `gap`
 * (`offset`). A string and a node placed with the same anchor and offset (see
 * `labelSlot`) stand in the same place.
 *
 * @param options - The text, point, direction, gap and style.
 * @returns Props to spread into a `text` node.
 * @category Extending
 */
export function anchoredLabelProps(options: AnchoredLabelOptions) {
	return {
		text: options.text,
		...besideLabelProps(options.at, options.direction, options.gap),
		fontSize: options.fontSize,
		color: options.color,
		zIndex: options.zIndex,
		opacity: options.opacity,
		progress: options.progress,
		halo: options.halo,
	};
}

/**
 * What a label prop takes: plain text, or a scene node such as
 * `mathTex.create({ tex: "\\hat{\\imath}" })`, which the library places and
 * takes ownership of.
 *
 * @category Coordinate systems & graphs
 */
export type LabelContent = string | SceneNode;

/** Whether `content` is a node rather than text. */
export function isLabelNode(
	content: LabelContent | undefined | null,
): content is SceneNode {
	return typeof content === "object" && content !== null;
}

/**
 * Where a label sits: beside `at`, towards `direction`, `gap` away; or, with
 * no `direction`, centred on `at`.
 */
export interface LabelAnchor {
	at: Point;
	direction?: Vec2;
	gap?: number;
}

/** How a plain-text label looks (a node brings its own). */
export interface LabelStyle {
	/** Defaults to the text's own default size where the label is centred, else 0.3. */
	fontSize?: number;
	color: ColorSpec;
	halo?: boolean | TextHalo;
}

/** A value, or something following one: how a label takes its paint order, opacity and reveal. */
type Following<T> = T | Readable<T>;

/** What a label shares with the composite that owns it. */
export interface LabelBindings {
	zIndex?: Following<number | undefined>;
	opacity?: Following<number | undefined>;
	progress?: Following<number | undefined>;
}

/** The size of a label beside a point, when the caller names none. */
const DEFAULT_FONT_SIZE = 0.3;

/** What `ready` and `pending` look like on a node that typesets. */
interface Settling {
	ready?: () => Promise<unknown>;
	pending?: () => boolean;
	ownBounds?: () => Bounds | null;
}

/** Nodes already waited for once (those that cannot say whether they are pending). */
const waitedFor = new WeakSet<object>();
/** Nodes being waited for now. */
const waiting = new WeakSet<object>();

/** Reruns the owner's `update` once `node` has finished typesetting, if it can say so. */
function rerunWhenSettled<P extends object>(
	ctx: CompositeContext<P>,
	node: SceneNode,
	reason: keyof P,
	box: Bounds | null,
): void {
	const handle = node as unknown as Settling;
	if (typeof handle.ready !== "function" || waiting.has(node)) return;
	if (typeof handle.pending === "function") {
		if (!handle.pending()) return;
	} else if (box !== null || waitedFor.has(node)) return;
	waitedFor.add(node);
	waiting.add(node);
	const done = () => {
		waiting.delete(node);
		if (!ctx.node.disposed) ctx.invalidate(reason);
	};
	handle.ready().then(done, () => waiting.delete(node));
}

/**
 * A label node's box in its own units, or `null` while it has no size (a
 * formula still typesetting).
 */
export function labelNodeBox(node: SceneNode): Bounds | null {
	const handle = node as unknown as Settling;
	return handle.ownBounds ? handle.ownBounds() : null;
}

/**
 * `node` held in a group, which {@link placeLabelNode} moves: the caller's
 * node is never given a position of its own.
 */
export function holdLabelNode(node: SceneNode): SceneNode {
	return group.create({ children: [node] });
}

/**
 * Moves `holder` so the box of the node inside it sits beside `anchor`, and
 * has `ctx` run its `update` again (with `reason` in the changes) once a
 * node that is still typesetting lands. Without a box yet the holder rests
 * on the anchor.
 *
 * @param ctx - The composite that owns the label.
 * @param holder - What {@link holdLabelNode} made.
 * @param options - The anchor, and the prop that names the label.
 */
export function placeLabelNode<P extends object>(
	ctx: CompositeContext<P>,
	holder: SceneNode,
	inner: SceneNode,
	options: { anchor: LabelAnchor; reason: keyof P },
): void {
	const box = placeHolder(holder as ContainerNode, options.anchor);
	rerunWhenSettled(ctx, inner, options.reason, box);
}

/**
 * Moves `holder` so the box of the node inside it sits beside `anchor`.
 * Without a box yet (the node has no size), the holder rests on the anchor.
 */
function placeHolder(
	holder: ContainerNode,
	anchor: LabelAnchor,
): Bounds | null {
	const inner = holder.children[0];
	const target = holder as unknown as SceneNode<{ x?: number; y?: number }>;
	if (!inner) return null;
	const box = labelNodeBox(inner);
	if (!box) {
		target.update({ x: anchor.at.x, y: anchor.at.y });
		return null;
	}
	const shift = anchor.direction
		? anchorShift(box, anchorFacing(anchor.direction), anchor.at, {
				x: anchor.direction.x * (anchor.gap ?? 0),
				y: anchor.direction.y * (anchor.gap ?? 0),
			})
		: anchorShift(box, "center", anchor.at);
	target.update(shift);
	return box;
}

/** What {@link labelSlot} needs. */
export interface LabelSlotOptions<P extends object> {
	/** Names the slot among the composite's children lists. */
	slot: string;
	/** The prop whose change reruns the composite once a node's size arrives. */
	reason: keyof P;
	anchor: LabelAnchor;
	style: LabelStyle;
	bindings?: LabelBindings;
}

/**
 * The child nodes of a composite's label: none for no content, a text node
 * for a string, or the caller's node held in a group for a node. Kept across
 * updates (the text node is reused; a node is placed again each update), and
 * disposed when the content goes away or is replaced.
 *
 * @param ctx - The composite's context.
 * @param content - The label, or nothing.
 * @param options - Slot, anchor and style.
 * @returns The nodes to return among the composite's children.
 */
export function labelSlot<P extends object>(
	ctx: CompositeContext<P>,
	content: LabelContent | undefined | null,
	options: LabelSlotOptions<P>,
): SceneNode[] {
	const absent = content === undefined || content === null || content === "";
	const items: LabelContent[] = absent ? [] : [content];
	const bindings = options.bindings ?? {};
	const bind = (node: SceneNode) => {
		const target = node as SceneNode<Record<string, unknown>>;
		for (const key of ["zIndex", "opacity", "progress"] as const) {
			if (key in bindings && bindings[key] !== undefined) {
				if (key === "zIndex" && node.type === "Group") continue;
				if (key === "progress" && node.type === "Group") continue;
				target.set(key, bindings[key]);
			}
		}
	};
	const apply = (node: SceneNode, item: LabelContent) => {
		if (isLabelNode(item)) {
			bind(node);
			placeLabelNode(ctx, node, item, options);
			return;
		}
		const label = node as SceneNode<TextNodeProps>;
		const { at, direction, gap } = options.anchor;
		const { fontSize, color, halo } = options.style;
		if (direction) {
			label.update(
				anchoredLabelProps({
					text: item,
					at,
					direction,
					gap: gap ?? 0,
					fontSize: fontSize ?? DEFAULT_FONT_SIZE,
					color,
					halo,
				}),
			);
		} else {
			label.update({
				text: item,
				x: at.x,
				y: at.y,
				align: "center",
				baseline: "middle",
				color,
				halo,
				...(fontSize === undefined ? {} : { fontSize }),
			});
		}
		bind(node);
	};
	return ctx.list<LabelContent, SceneNode>(options.slot, items, {
		key: (item) => (isLabelNode(item) ? item : "text"),
		create: (item): SceneNode => {
			const node: SceneNode = isLabelNode(item)
				? holdLabelNode(item)
				: text.create({ text: "" });
			apply(node, item);
			return node;
		},
		update: apply,
	});
}
