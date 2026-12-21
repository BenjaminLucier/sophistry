/**
 * The scene's interaction wiring: registry, focus and pointer channels, the
 * pointer driver, the accessibility mirror and the focus-ring scheduler.
 */

import type { Matrix } from "../geometry/transform.js";
import type { ScenePointer } from "../interact/pointer.js";
import { createPointerChannel } from "../interact/pointer.js";
import type {
	FocusChannel,
	InteractionRegistry,
} from "../interact/registry.js";
import type { Readable } from "../reactive/index.js";
import type { FocusItem } from "../render/a11y.js";
import { createAccessibilityMirror, focusIds } from "../render/a11y.js";
import type { CameraView } from "../render/camera.js";
import type { Renderer } from "../render/canvas-renderer.js";
import type { PointerDriver } from "../render/pointer.js";
import { createPointerDriver } from "../render/pointer.js";
import type { DrawSpec } from "../spec/types.js";
import { requestFrame } from "../tween/frame-loop.js";
import { pointerContext } from "./context.js";
import type { SceneGraph } from "./graph.js";
import {
	createFocusChannel,
	createInteractionRegistry,
} from "./interaction.js";
import type { SceneSize } from "./scene.js";

/** What {@link createSceneInteraction} needs from the scene. */
export interface SceneInteractionOptions {
	readonly graph: SceneGraph;
	readonly canvas: HTMLCanvasElement | null;
	readonly element: HTMLElement | null;
	readonly interactive: boolean;
	readonly snapshot: Readable<readonly DrawSpec[]>;
	readonly size: Readable<SceneSize>;
	readonly canonicalView: Readable<Matrix>;
	readonly cameraViews: Readable<readonly CameraView[]>;
	readonly dpr: Readable<number>;
	isDisposed(): boolean;
	getRenderer(): Renderer | null;
	onCleanup(cleanup: () => void): void;
	onExtensionCleanup(cleanup: () => void): void;
}

/** The scene's interaction channels and DOM drivers. */
export interface SceneInteraction {
	readonly registry: InteractionRegistry;
	readonly focus: FocusChannel;
	readonly pointer: Readable<ScenePointer | null>;
	readonly driver: PointerDriver | null;
	setFocusItem(item: FocusItem | null): void;
}

/** Creates the interaction layer of one scene. */
export function createSceneInteraction(
	options: SceneInteractionOptions,
): SceneInteraction {
	const { graph, canvas, element } = options;
	const registry = createInteractionRegistry(graph);
	const focus = createFocusChannel();
	const pointer = createPointerChannel();
	graph.root.provide(pointerContext, pointer.state);
	options.onCleanup(() => registry.dispose());

	/* ---------------------------------------- pointer and accessibility */

	// Beside the renderer, not inside it: picking reads the snapshot the
	// renderer is handed and nothing else, so it stays off the paint path. The
	// driver gets the same views and the same canonical matrix the renderer
	// paints through, so `pickCamera` resolves overlap the way the painting
	// does and a gesture cannot land in a pane it isn't over.
	let driver: PointerDriver | null = null;
	if (canvas && element && options.interactive) {
		const activeDriver = createPointerDriver({
			canvas,
			host: element,
			registry,
			snapshot: options.snapshot,
			size: options.size,
			canonicalView: options.canonicalView,
			cameraViews: options.cameraViews,
			dpr: options.dpr,
			pointer: (value) => pointer.set(value),
			focus: (id) => focus.set(id, "pointer"),
		});
		driver = activeDriver;
		options.onExtensionCleanup(() => activeDriver.destroy());

		const mirror = createAccessibilityMirror({
			host: element,
			registry,
			focus,
			snapshot: options.snapshot,
			size: options.size,
			canonicalView: options.canonicalView,
			cameraViews: options.cameraViews,
			dpr: options.dpr,
			driver: () => driver,
			onItem: (item) => options.getRenderer()?.setFocusItem(item),
		});
		options.onExtensionCleanup(() => mirror.dispose());

		/**
		 * The focus ring: the focused node and the rest of its group, only while
		 * focus is visible (moved by a key). Re-read in the commit phase after
		 * the focus or the registry went stale.
		 */
		let ringed: readonly number[] | null = null;
		let withdrawRing: (() => void) | null = null;
		const syncRing = () => {
			withdrawRing = null;
			if (options.isDisposed()) return;
			const ids = focusIds(registry, focus);
			const same =
				ids === ringed ||
				(ids !== null &&
					ringed !== null &&
					ids.length === ringed.length &&
					ids.every((id, i) => id === ringed?.[i]));
			if (same) return;
			ringed = ids;
			options.getRenderer()?.setFocus(ids);
		};
		const requestRing = () => {
			if (options.isDisposed() || withdrawRing) return;
			withdrawRing = requestFrame("commit", syncRing);
		};
		const stopRing = [
			focus.state.subscribe(requestRing),
			registry.version.subscribe(requestRing),
		];
		options.onExtensionCleanup(() => {
			withdrawRing?.();
			for (const stop of stopRing) stop();
		});
	}

	return {
		registry,
		focus,
		pointer: pointer.state,
		driver,
		setFocusItem(item) {
			options.getRenderer()?.setFocusItem(item);
		},
	};
}
