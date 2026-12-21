/**
 * The scene's DOM: the box and canvas it paints into, and the figure name and
 * description on that box.
 */

import type { Readable } from "../reactive/index.js";
import type { SceneOptions } from "./scene.js";

/**
 * Classes of the box a scene creates inside its `host`, unless `class`
 * replaces them. Exported (through `./internal`) for the bindings, which
 * restore it when their `boxClass` prop is removed.
 *
 * @internal
 */
export const DEFAULT_CLASS = "w-full overflow-hidden rounded-xl";

/** Visually hidden, still read by assistive technology. */
const DESCRIPTION_STYLE =
	"position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;";

/** Makes each scene's description element's id unique on the page. */
let descriptionCount = 0;

/** What {@link createSceneDom} builds and updates. */
export interface SceneDom {
	/** The canvas painted into, or null for a headless scene. */
	readonly canvas: HTMLCanvasElement | null;
	/** The box the canvas sits in, or null for a headless scene. */
	readonly element: HTMLElement | null;
	/** The box this module created inside `host`, if any. */
	readonly created: HTMLElement | null;
	/** Changes the figure's accessible name. */
	setLabel(label: string | undefined): void;
	/** Changes the figure's description. */
	setDescription(description: string | undefined): void;
}

/** Builds the scene's DOM and figure labelling. */
export function createSceneDom(
	options: SceneOptions,
	headless: boolean,
	aspect: Readable<number>,
	onCleanup: (cleanup: () => void) => void,
): SceneDom {
	let canvas: HTMLCanvasElement | null = null;
	let element: HTMLElement | null = null;
	let created: HTMLElement | null = null;

	if (!headless) {
		if (options.canvas) {
			canvas = options.canvas;
			element = canvas.parentElement ?? canvas;
			// See the created canvas below for why the CSS size is pinned.
			if (!canvas.style.width) canvas.style.width = "100%";
			if (!canvas.style.height) canvas.style.height = "100%";
		} else {
			const host = options.host as HTMLElement;
			const document = host.ownerDocument;
			const box = document.createElement("div");
			box.className = options.class ?? DEFAULT_CLASS;
			// Inline rather than utility classes: the canvas-sizing feedback loop
			// below must hold even in a page whose utility pipeline never scans
			// this package, so the critical sizing cannot depend on generated CSS.
			// `relative` so the accessibility mirror's absolutely positioned
			// elements are placed against the canvas.
			box.style.aspectRatio = String(aspect.peek());
			onCleanup(
				aspect.subscribe(() => {
					box.style.aspectRatio = String(aspect.peek());
				}),
			);
			box.style.position = "relative";
			box.style.width = "100%";
			box.style.overflow = "hidden";
			const surface = document.createElement("canvas");
			surface.className = "block h-full w-full";
			// The backing store is `box rect × dpr` device pixels; without a CSS
			// size pinning the canvas to the box, it would lay out at its
			// intrinsic (backing-store) size, grow the box, and the resize
			// observer would multiply by dpr again: an exponential loop that ends
			// at the browser's maximum-canvas-area error.
			surface.style.display = "block";
			surface.style.width = "100%";
			surface.style.height = "100%";
			// A picture with no text and no structure; the accessibility mirror is
			// what assistive technology reads instead.
			surface.setAttribute("aria-hidden", "true");
			box.append(surface);
			host.append(box);
			canvas = surface;
			element = box;
			created = box;
		}
	}

	/* ----------------------------------------------- figure name and text */

	let descriptionElement: HTMLElement | null = null;
	/** Names the box; a box with neither a label nor a description is no figure. */
	const writeFigure = (
		label: string | undefined,
		description: string | undefined,
	) => {
		if (!element || element === canvas) return;
		if (label === undefined) element.removeAttribute("aria-label");
		else element.setAttribute("aria-label", label);
		if (description === undefined) {
			descriptionElement?.remove();
			descriptionElement = null;
			element.removeAttribute("aria-describedby");
		} else {
			if (!descriptionElement) {
				descriptionElement = element.ownerDocument.createElement("div");
				descriptionElement.id = `sophistry-description-${++descriptionCount}`;
				descriptionElement.setAttribute("style", DESCRIPTION_STYLE);
				element.prepend(descriptionElement);
				element.setAttribute("aria-describedby", descriptionElement.id);
			}
			descriptionElement.textContent = description;
		}
		if (label === undefined && description === undefined) {
			element.removeAttribute("role");
		} else element.setAttribute("role", "figure");
	};
	let figureLabel = options.label;
	let figureDescription = options.description;
	writeFigure(figureLabel, figureDescription);

	return {
		canvas,
		element,
		created,
		setLabel(label) {
			figureLabel = label;
			writeFigure(figureLabel, figureDescription);
		},
		setDescription(description) {
			figureDescription = description;
			writeFigure(figureLabel, figureDescription);
		},
	};
}
