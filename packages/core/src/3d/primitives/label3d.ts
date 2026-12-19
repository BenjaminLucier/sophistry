/**
 * `label3D`: a text label anchored at a world point. The text is 2D (core's
 * `text`), so it always faces the viewer and keeps its size in scene units;
 * only its position and paint order follow the camera. On a camera move the
 * composite re-projects the anchor and writes `x`, `y`, `zIndex` and
 * `visible` (hidden while the anchor is behind the eye) to its one `text`
 * child, without rebuilding anything.
 */

import type { ColorInput } from "../../color/types.js";
import type { Point3 } from "../../geometry3d/mat.js";
import {
	type CompositeContext,
	defineComposite,
} from "../../scene/composite.js";
import { Invalidate } from "../../scene/context.js";
import { text } from "../../scene/text.js";
import type { SceneNode } from "../../scene/types.js";
import { type Camera3DValue, camera3DContext } from "../context.js";
import { depthZ, projectPoint } from "../project.js";

const DEFAULT_ORIGIN: Point3 = Object.freeze({ x: 0, y: 0, z: 0 });
const LABEL_FONT_SIZE = 0.34;

/** @category Primitives */
export interface Label3DProps {
	/** The text. */
	text: string;
	/** World-space anchor, in world units. Defaults to the world origin. */
	at?: Point3;
	/** Text colour. Defaults to the theme foreground. */
	color?: ColorInput;
	/**
	 * Font size, in scene units (not scaled by depth).
	 * @default 0.34
	 */
	fontSize?: number;
	/** Opacity, 0..1. */
	opacity?: number;
}

/** What a `label3D` keeps between its setup and its updates. */
interface LabelState {
	text: SceneNode;
	camera: Camera3DValue | null;
	stopCamera: (() => void) | null;
}

const labelStates = new WeakMap<object, LabelState>();

/** The camera above, (re)subscribing when it changed: a move reruns `update`. */
function connectCamera(
	ctx: CompositeContext<Label3DProps>,
	state: LabelState,
): Camera3DValue {
	const camera = ctx.context(camera3DContext);
	if (camera === state.camera && camera) return camera;
	state.stopCamera?.();
	state.stopCamera = null;
	if (!camera) throw new Error("label3D must be inside a camera3D.");
	state.camera = camera;
	state.stopCamera = camera.subscribe(() => ctx.invalidate(camera3DContext));
	return camera;
}

/** Projects the anchor and moves the label there (hidden behind the eye). */
function placeLabel(
	ctx: CompositeContext<Label3DProps>,
	state: LabelState,
): void {
	const projected = projectPoint(
		connectCamera(ctx, state),
		ctx.props.at ?? DEFAULT_ORIGIN,
	);
	const caption = state.text as ReturnType<typeof text.create>;
	if (!projected) {
		caption.set("visible", false);
		return;
	}
	caption.update({
		x: projected.x,
		y: projected.y,
		zIndex: depthZ(projected.depth),
		visible: true,
	});
}

/**
 * A text label at a world-space point: a core `text` at the anchor's
 * projection, painted at the anchor's depth, hidden while the anchor is
 * behind the eye. Text, colour, size and opacity are bound to the label;
 * only the anchor (and the camera) rerun `update`. Must be inside a
 * `camera3D`.
 *
 * @example
 * ```ts
 * import { label3D } from "@sophistry/core/3d";
 *
 * const name = label3D.create({ text: "P", at: { x: 1, y: 2, z: 0 } });
 * ```
 *
 * @category Primitives
 */
export const label3D = defineComposite<Label3DProps>({
	name: "Label3D",
	props: {
		text: { default: "", invalidates: Invalidate.NONE },
		at: { default: DEFAULT_ORIGIN, invalidates: Invalidate.UPDATE },
		color: { invalidates: Invalidate.NONE },
		fontSize: { default: LABEL_FONT_SIZE, invalidates: Invalidate.NONE },
		opacity: { invalidates: Invalidate.NONE },
	},
	setup: (ctx) => {
		const state: LabelState = {
			text: text.create({
				text: ctx.prop("text"),
				color: ctx.prop("color"),
				fontSize: ctx.prop("fontSize"),
				opacity: ctx.prop("opacity"),
			}),
			camera: null,
			stopCamera: null,
		};
		labelStates.set(ctx, state);
		ctx.onDispose(() => {
			state.stopCamera?.();
			state.stopCamera = null;
		});
		placeLabel(ctx, state);
		return [state.text];
	},
	update: (_changed, ctx) => {
		const state = labelStates.get(ctx);
		if (state) placeLabel(ctx, state);
		return undefined;
	},
});
