/**
 * coords: coordinate systems (axes, planes, number lines) and the context
 * they publish.
 */

export type { AxesProps, AxisOptions } from "./axes.js";
export { axes, numberLineProps } from "./axes.js";
export type {
	AxisTickSource,
	OriginNumberOptions,
} from "./axis-composition.js";
export {
	fadingTicks,
	originBlocks,
	originWeight,
	resolveOrigin,
	ticksFor,
	writesOrigin,
	yieldOrigin,
} from "./axis-composition.js";
export type {
	AxisNumberOptions,
	NumberFormatOptions,
	TickLabel,
	TickLabelFormatter,
} from "./axis-labels.js";
export { axisFormatter, measureAxisNumbers } from "./axis-labels.js";
export type {
	Complex,
	ComplexCoordinateSystem,
	ComplexPlaneProps,
} from "./complex-plane.js";
export {
	complexCoordsOf,
	complexPlane,
	imaginaryTick,
} from "./complex-plane.js";
export type {
	AxesHandle,
	AxisPosition,
	CartesianCoordinateSystem,
	CartesianOptions,
	CoordinateSystem,
	XAxisPosition,
	YAxisPosition,
} from "./coords.js";
export {
	axesHandle,
	axesOf,
	axisFacesFar,
	axisPositionValue,
	coordsContext,
	coordsOf,
	coordsReadable,
	createCartesianCoords,
	createPhases,
	crossingValue,
	isCartesian,
	phaseProgress,
	publishCoords,
	requireAxes,
	requireCoords,
	UNDER_AXES_Z_INDEX,
} from "./coords.js";
export type {
	CurveSampling,
	FunctionGraphHandle,
	FunctionGraphProps,
	GraphHighlight,
	ParametricGraphProps,
	PolarGraphProps,
} from "./function-graph.js";
export {
	functionGraph,
	graphHandle,
	parametricGraph,
	polarGraph,
	sampleRuns,
} from "./function-graph.js";
export type {
	GraphJump,
	GraphJumpInput,
	GraphMarker,
	GraphPoint,
	StepSide,
} from "./function-graph-marks.js";
export type {
	AreaUnderGraphProps,
	LineToGraphProps,
	RiemannRectanglesProps,
	SecantSlopeGroupProps,
} from "./graph-annotations.js";
export {
	angleOfTangent,
	areaUnderGraph,
	horizontalLineToGraph,
	inputToGraphPoint,
	riemannRectangles,
	secantSlopeGroup,
	slopeOfSecant,
	verticalLineToGraph,
} from "./graph-annotations.js";
export type { GraphPointProps } from "./graph-point.js";
export { graphPoint } from "./graph-point.js";
export type { TangentProps } from "./graph-tangent.js";
export { derivative, tangent, tangentSlope } from "./graph-tangent.js";
export type { GridLinesOptions } from "./grid-lines.js";
export { GRID_DEFAULTS, gridLineNodes } from "./grid-lines.js";
export type { ImplicitFunctionProps } from "./implicit-function.js";
export { implicitFunction } from "./implicit-function.js";
export type { LabelContent } from "./label-content.js";
export type { LabeledLineProps } from "./labeled-line.js";
export { labeledLine } from "./labeled-line.js";
export type {
	LatticeLines,
	LatticeOptions,
	LatticeProps,
} from "./lattice.js";
export { lattice, latticeLines } from "./lattice.js";
export type {
	ContourPlotProps,
	ImplicitRegionProps,
	RegionProps,
} from "./level-set-plots.js";
export { contourPlot, implicitRegion, region } from "./level-set-plots.js";
export type { LinearImageProps, LinearImageSource } from "./linear-image.js";
export { linearImage, linearImagePoints } from "./linear-image.js";
export type {
	BasisVectorsProps,
	LinearTransformProps,
} from "./linear-transform.js";
export {
	basisVectors,
	LinearTransformNode,
	linearTransform,
	transformDeterminant,
} from "./linear-transform.js";
export type { MapInput, MapViewProps, PanelRanges } from "./map-view.js";
export { mapFunction, mapPolygon, mapView } from "./map-view.js";
export type { NumberLineProps, UnitIntervalProps } from "./number-line.js";
export { numberLine, unitInterval } from "./number-line.js";
export type { NumberPlaneProps } from "./number-plane.js";
export { numberPlane } from "./number-plane.js";
export type {
	AzimuthUnits,
	PolarCoordinateSystem,
	PolarPlaneProps,
} from "./polar-plane.js";
export { piMultipleLabel, polarCoordsOf, polarPlane } from "./polar-plane.js";
export type {
	CovarianceEllipseProps,
	QuadraticEllipseProps,
} from "./statistical-ellipses.js";
export {
	covarianceEllipse,
	quadraticEllipse,
} from "./statistical-ellipses.js";
export type { TangentLineProps } from "./tangent.js";
export { tangentLine } from "./tangent.js";
export type {
	FieldEngine,
	FieldEnvironment,
	FieldProps,
	StreamLinesProps,
	VectorFieldHandle,
	VectorFieldProps,
} from "./vector-field.js";
export {
	createFieldEngine,
	fieldHandle,
	streamLines,
	vectorField,
} from "./vector-field.js";
