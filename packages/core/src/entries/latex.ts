/**
 * `@sophistry/core/latex`: LaTeX formulas as scene geometry. KaTeX typesets, and
 * glyphs become outlines the renderer strokes and fills like any shape, so a
 * formula draws on with `progress`, follows the theme and morphs between
 * formulas. Typesetting is async, cached per formula, and skipped on the
 * server.
 *
 * The scene definitions are `mathTex` (a formula, written on with
 * `progress`, coloured per part with `partFill`) and `mathTransform` (a morph
 * between two formulas); `createLatex` is the formula as a `Readable` for
 * per-glyph work. Underneath is the pure pipeline: measure (KaTeX layout read
 * back from the DOM), outline (glyph contours from the KaTeX fonts), place and
 * morph.
 *
 * @module @sophistry/core/latex
 * @packageDocumentation
 */

export type { CurveLabelProps } from "../latex/curve-label.js";
export { curveLabel } from "../latex/curve-label.js";
export type { FaceName } from "../latex/fonts.js";
export {
	ensureWebFonts,
	KATEX_FAMILIES,
	loadFace,
	resolveFace,
} from "../latex/fonts.js";
export type {
	Latex,
	LatexHandle,
	LatexOptions,
	LatexStatus,
} from "../latex/latex.js";
export { createLatex, placeOutline } from "../latex/latex.js";
export type { MathTexProps, PartFill } from "../latex/math-tex.js";
export { MathTexNode, mathTex } from "../latex/math-tex.js";
export type { MathTransformProps } from "../latex/math-transform.js";
export { MathTransformNode, mathTransform } from "../latex/math-transform.js";
export type {
	MatrixBrackets,
	MatrixCell,
	MatrixHighlight,
	MatrixLayout,
	MatrixProps,
} from "../latex/matrix.js";
export { isHighlighted, matrix, matrixLayout } from "../latex/matrix.js";
export type {
	MeasuredAtom,
	MeasuredGlyph,
	MeasuredRule,
	MeasuredSvg,
	Measurement,
	MeasureOptions,
	PixelRect,
} from "../latex/measure.js";
export { HOST_FONT_SIZE, measureLatex } from "../latex/measure.js";
export type {
	LatexMorph,
	LatexMorphOptions,
	MorphedPart,
} from "../latex/morph.js";
export { crossFade, FADE_STAGGER, morphLatex } from "../latex/morph.js";
export type { OpenTypeFont } from "../latex/opentype-font.js";
export type { LatexOutline, LatexPart } from "../latex/outline.js";
export { latexOutline, outlineLatex, partPathData } from "../latex/outline.js";
export { OUTLINE_RATIO } from "../latex/outline-stroke.js";
export type { PlacedLatex, PlacedPart } from "../latex/placed.js";
export { partColorOf, rewriteRoleColors } from "../latex/role-colors.js";
