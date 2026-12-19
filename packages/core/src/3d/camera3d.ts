/**
 * `camera3D` owns one `Projection` (a view matrix plus a perspective divide,
 * `geometry3d/camera.ts`) and provides it to its subtree. 3D shapes under it
 * project their world geometry into ordinary scene-unit specs, so the
 * renderer, picking, accessibility and 2D cameras need no knowledge of 3D.
 *
 * The camera is a container that does not transform: its children live in
 * its own space. Besides the projection it owns the depth sort shared by
 * everything under it, run by a hidden last child (`DepthSortNode`) so that
 * the sort lands after every primitive re-projected in the same commit.
 */

import type { Point } from "../geometry/path/types.js";
import { Projection } from "../geometry3d/camera.js";
import type { Point3 } from "../geometry3d/mat.js";
import { BaseContainer } from "../scene/container.js";
import { frameContext, Invalidate } from "../scene/context.js";
import { BaseNode } from "../scene/node.js";
import { definePrimitive } from "../scene/primitive.js";
import type {
	Definition,
	InvalidateBits,
	PropDescriptor,
	SceneNode,
} from "../scene/types.js";
import {
	type Bounds3,
	directionBetween,
	type FitCameraOptions,
	fitCamera,
} from "./camera-fit.js";
import { type Camera3DValue, camera3DContext } from "./context.js";
import { createDepthSorter, type DepthSorterRunner } from "./depth-sort.js";

/** @category Camera */
export interface Camera3DProps {
	/**
	 * Camera position, in world units. Must differ from `target`.
	 * @default `{ x: 6, y: 4, z: 8 }`
	 */
	eye?: Point3;
	/** What the camera looks at, in world units. Defaults to the world origin. */
	target?: Point3;
	/**
	 * Up direction (a direction, not a position). Must not be parallel to `eye - target`.
	 * @default `{ x: 0, y: 1, z: 0 }`
	 */
	up?: Point3;
	/**
	 * Per-axis stretch of the world before it is viewed: `{ x: 1, y: 1, z: 2 }`
	 * draws everything twice as tall along `z`, while the shapes inside keep
	 * their own coordinates (a point at `z: 3` is still at 3). `eye`, `target`
	 * and `up` are in the stretched space, so `fitCamera` bounds are too.
	 * Each factor must be positive.
	 * @default `{ x: 1, y: 1, z: 1 }`
	 */
	stretch?: Point3;
	/**
	 * Vertical field of view, in degrees (not radians).
	 * @default 50
	 */
	fov?: number;
	/**
	 * Where the camera's target lands on the stage.
	 * @default { x: 0, y: 0 }
	 */
	origin?: Point;
	/**
	 * How much the view is magnified: `2` draws everything twice as large
	 * (the visible part of the world half as wide), `0.5` half as large. At
	 * the default `1` the vertical field of view spans the stage's frame
	 * height as it was when the camera first refreshed; a later change of the
	 * stage's `units` does not change it.
	 * @default 1
	 */
	zoom?: number;
	/** The 3D shapes (and any 2D shapes) drawn through the camera. */
	children?: readonly SceneNode[];
}

const DEFAULT_EYE: Point3 = Object.freeze({ x: 6, y: 4, z: 8 });
const DEFAULT_TARGET: Point3 = Object.freeze({ x: 0, y: 0, z: 0 });
const DEFAULT_UP: Point3 = Object.freeze({ x: 0, y: 1, z: 0 });
const DEFAULT_ORIGIN: Point = Object.freeze({ x: 0, y: 0 });
const DEFAULT_STRETCH: Point3 = Object.freeze({ x: 1, y: 1, z: 1 });

/**
 * The hidden last child of a camera: refreshing it runs the camera's depth
 * sort. Being a node on the scene's dirty list is what orders the sort after
 * the primitives that asked for it (the list drains in order and grows while
 * it drains), and no child ever refreshes it as a parent.
 */
class DepthSortNode extends BaseNode {
	private readonly sorter: DepthSorterRunner;

	constructor(definition: Definition, sorter: DepthSorterRunner) {
		super(definition);
		this.sorter = sorter;
		// Nothing to do until a primitive asks.
		this.dirty = 0;
	}

	protected run(_dirty: InvalidateBits): void {
		this.sorter.sort();
	}
}

/** The definition behind `DepthSortNode`s: internal, never created through it. */
const depthSortDefinition: Definition = definePrimitive<object, BaseNode>({
	name: "DepthSort3D",
	props: {},
	node: () => {
		throw new Error("DepthSort3D nodes are made by camera3D.");
	},
});

/**
 * A `camera3D` node: provides its {@link Camera3DValue} to its subtree and
 * keeps its projection in sync with its props.
 *
 * @category Camera
 */
export class Camera3DNode extends BaseContainer<Camera3DProps> {
	/** The value provided under {@link camera3DContext}. */
	readonly value: Camera3DValue;
	private readonly projection = new Projection();
	private readonly sortNode: DepthSortNode;
	private readonly cameraListeners = new Set<() => void>();
	private originPoint: Point = DEFAULT_ORIGIN;
	/** The frame size when the camera first refreshed (see `zoom`). */
	private mountFrame: { width: number; height: number } | null = null;

	constructor(definition: Definition<Camera3DProps>) {
		super(definition);
		// One sort over every piece drawn under this camera, so faces of separate
		// solids interleave by depth instead of each solid sorting alone.
		const sorter = createDepthSorter(
			() => this.projection.eye,
			() => this.sortNode.invalidate(Invalidate.UPDATE),
		);
		this.sortNode = new DepthSortNode(depthSortDefinition, sorter);
		this.value = {
			origin: () => {
				this.refresh();
				return this.originPoint;
			},
			ensure: () => {
				this.refresh();
				return this.projection;
			},
			subscribe: (onChange) => {
				this.cameraListeners.add(onChange);
				return () => {
					this.cameraListeners.delete(onChange);
				};
			},
			depthOrder: sorter,
		};
		this.provide(camera3DContext, this.value);
		this.setChildren([this.sortNode]);
	}

	/** The children as given, without the camera's hidden sort node. */
	override get children(): readonly SceneNode[] {
		return this.childNodes.filter((child) => child !== this.sortNode);
	}

	override setChildren(children: readonly SceneNode[]): void {
		// The sort node stays last, whatever the caller passes.
		const sortNode = this.sortNode;
		const given = children.filter((child) => child !== sortNode);
		super.setChildren(sortNode ? [...given, sortNode] : given);
	}

	override add<N extends SceneNode>(
		child: N,
		before: SceneNode | null = null,
	): N {
		return super.add(child, before ?? this.sortNode);
	}

	protected override propChanged<K extends keyof Camera3DProps>(
		key: K,
		descriptor: PropDescriptor<Camera3DProps[K]>,
	): void {
		if (descriptor.kind === "children") {
			this.setChildren(this.props.children ?? []);
			return;
		}
		super.propChanged(key, descriptor);
	}

	private currentFrame(): { width: number; height: number } {
		const frame = this.context(frameContext).peek();
		return { width: frame.maxX - frame.minX, height: frame.maxY - frame.minY };
	}

	/**
	 * Points the camera at `bounds` from where it is now: sets `target` to the
	 * box's centre and `eye` along the current viewing direction, far enough
	 * back that the whole box is in view (see {@link fitCamera}). Replaces any
	 * track or binding on `eye` and `target`; to animate the move, tween to
	 * the result of `fitCamera` instead.
	 *
	 * @param bounds - The world-space box to frame.
	 * @param options - `padding` and `direction` (default: the current one); see {@link FitCameraOptions}.
	 * @returns The `eye` and `target` that were set.
	 */
	fitTo(
		bounds: Bounds3,
		options: Pick<FitCameraOptions, "direction" | "padding"> = {},
	): { eye: Point3; target: Point3 } {
		const props = this.props;
		const frame = this.mountFrame ?? this.currentFrame();
		const fit = fitCamera(bounds, {
			direction:
				options.direction ??
				directionBetween(
					props.eye ?? DEFAULT_EYE,
					props.target ?? DEFAULT_TARGET,
					DEFAULT_EYE,
				),
			padding: options.padding,
			fov: props.fov ?? 50,
			zoom: props.zoom ?? 1,
			aspect: frame.width / frame.height,
		});
		this.set("eye", fit.eye);
		this.set("target", fit.target);
		return fit;
	}

	protected override run(dirty: InvalidateBits): void {
		if (!(dirty & Invalidate.UPDATE)) return;
		const props = this.props;
		// The frame height at the first refresh, read once: following it would
		// re-project the whole scene on every zoom frame.
		if (this.mountFrame === null) {
			this.mountFrame = this.currentFrame();
		}
		this.projection.update(
			{
				eye: props.eye ?? DEFAULT_EYE,
				target: props.target ?? DEFAULT_TARGET,
				up: props.up ?? DEFAULT_UP,
				stretch: props.stretch ?? DEFAULT_STRETCH,
				fovY: ((props.fov ?? 50) * Math.PI) / 180,
			},
			this.mountFrame.height * Math.max(1e-6, props.zoom ?? 1),
		);
		this.originPoint = props.origin ?? DEFAULT_ORIGIN;
		for (const onChange of [...this.cameraListeners]) onChange();
	}
}

/**
 * A perspective camera that every 3D shape inside it is drawn through. Put 3D
 * shapes in its `children` (they throw without a camera above them). The
 * world is right-handed, y up; content projects into scene units, so 2D
 * shapes share the stage and 2D cameras zoom both. Every prop is bindable:
 * animate `eye` with a track. Pair with {@link orbitControls3D} for
 * drag-to-orbit.
 *
 * @example
 * ```ts
 * import { createScene, track } from "@sophistry/core";
 * import { camera3D, cube3D, sphere3D } from "@sophistry/core/3d";
 *
 * const scene = createScene({ host: document.querySelector("#figure")!, units: 10 });
 * const eye = track({ x: 6, y: 4, z: 8 });
 * scene.add(
 * 	camera3D.create({
 * 		eye,
 * 		children: [cube3D.create({ size: 2 }), sphere3D.create({ center: { x: 2, y: 0, z: 0 } })],
 * 	}),
 * );
 * ```
 *
 * @see {@link https://sophistry.dev/guides/3d/}
 * @category Camera
 */
export const camera3D = definePrimitive<Camera3DProps, Camera3DNode>({
	name: "Camera3D",
	container: true,
	props: {
		eye: { default: DEFAULT_EYE, invalidates: Invalidate.UPDATE },
		target: { default: DEFAULT_TARGET, invalidates: Invalidate.UPDATE },
		up: { default: DEFAULT_UP, invalidates: Invalidate.UPDATE },
		stretch: { default: DEFAULT_STRETCH, invalidates: Invalidate.UPDATE },
		fov: { default: 50, invalidates: Invalidate.UPDATE },
		origin: { default: DEFAULT_ORIGIN, invalidates: Invalidate.UPDATE },
		zoom: { default: 1, invalidates: Invalidate.UPDATE },
		children: { kind: "children", invalidates: Invalidate.NONE },
	},
	node: (definition) => new Camera3DNode(definition),
});
