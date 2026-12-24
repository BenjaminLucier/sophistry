/**
 * A typeset formula's parts, already placed in scene units. Split out from
 * `MathTex.tsx` (where `createLatex` produces them) because
 * `morph.ts` matches parts between two formulas and that is core geometry
 * work, not JSX.
 */

import type { Bounds, Polyline } from "../geometry/path/types.js";
import type { ColorRole } from "../themes/roles.js";
import type { LatexPart } from "./outline.js";

/**
 * A part with its geometry already in the stage's scene units, y-up.
 *
 * @category Measuring & outlines
 */
export interface PlacedPart {
	/** Where the part came from: a font glyph, a CSS rule (fraction bar), or a stretchy SVG piece. */
	kind: LatexPart["kind"];
	/** Source character; present on glyphs only. */
	char?: string;
	/** Closed contours in scene units. A glyph with a counter has more than one. */
	polylines: Polyline[];
	/** Bounding box of `polylines`, in scene units. */
	box: Bounds;
	/**
	 * What `\\textcolor` gave the part: a theme role (`\\textcolor{highlight}{x}`)
	 * or the CSS colour KaTeX painted. Absent when the part takes the formula's
	 * own `fill`.
	 */
	color?: string | ColorRole;
}

/** Outlines mirrored top to bottom about y = 0. */
export function flipLines(lines: readonly Polyline[]): Polyline[] {
	return lines.map((line) => line.map((point) => ({ ...point, y: -point.y })));
}

/**
 * A formula for a stage whose y runs down the screen: mirrored about its
 * centre, so that it is upright there. The parts keep their order.
 */
export function flipPlaced(placed: PlacedLatex): PlacedLatex {
	return {
		...placed,
		parts: placed.parts.map((part) => ({
			...part,
			polylines: flipLines(part.polylines),
			box: { ...part.box, minY: -part.box.maxY, maxY: -part.box.minY },
		})),
		baseline: placed.baseline === undefined ? undefined : -placed.baseline,
	};
}

/**
 * A typeset formula centred on the origin, as returned by `createLatex`.
 *
 * @category Measuring & outlines
 */
export interface PlacedLatex {
	/** Drawable pieces in reading order (left to right, then top to bottom). */
	parts: PlacedPart[];
	/** Width of the formula's box, in scene units. */
	width: number;
	/** Height of the formula's box, in scene units. */
	height: number;
	/** The first line's baseline: its y in scene units, y up, about the centre. */
	baseline?: number;
}
