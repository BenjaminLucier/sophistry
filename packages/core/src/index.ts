/**
 * `@sophistry/core`: the framework-free scene graph, its primitives,
 * animations and renderer.
 *
 * @module @sophistry/core
 * @packageDocumentation
 */

export * from "./3d/index.js";
export * from "./anim/index.js";
export * from "./box/index.js";
export * from "./color/index.js";
export type { AnchoredLabelOptions } from "./coords/axis-labels.js";
export {
	anchoredLabelProps,
	besideLabelProps,
} from "./coords/axis-labels.js";
export * from "./coords/index.js";
export * from "./diagrams/index.js";
export type {
	Bounds,
	IntegrateOptions,
	Matrix,
	MatrixInput,
	MatrixRows,
	NumberTexOptions,
	Point,
	Range,
	RangeTransition,
	SingularValueDecomposition,
	SolveOptions,
} from "./entries/geometry.js";
export {
	asMatrix,
	crossings,
	erf,
	erfc,
	gamma,
	integrate,
	logGamma,
	matrixFromRows,
	matrixRows,
	matrixTex,
	normalCdf,
	normalPdf,
	normalQuantile,
	numberTex,
	polarDecompose,
	singularValueDecomposition,
	solve,
} from "./entries/geometry.js";
export * from "./export/index.js";
export type { Random } from "./geometry/random.js";
export { random } from "./geometry/random.js";
export type { Point3 } from "./geometry3d/index.js";
export type {
	BoundsSource,
	ClampOptions,
	ConstraintName,
	ConstraintSpec,
	DragConstraint,
	DragContext,
	SnapOptions,
	ValueSource,
} from "./interact/constrain.js";
export {
	alongDirection,
	alongPath,
	axisX,
	axisY,
	chain,
	constraints,
	free,
	inFrame,
	onCircle,
	snapTo,
	snapToGrid,
	toBounds,
} from "./interact/constrain.js";
export type {
	DraggableProps,
	DragOptions,
	DragParam,
	FlagSource,
	MovablePoint,
} from "./interact/drag.js";
export { draggable, movablePoint } from "./interact/drag.js";
export type { DropOptions, DropTargetProps } from "./interact/drop.js";
export { dropTarget } from "./interact/drop.js";
export type {
	AngleParamOptions,
	CurveParamOptions,
	GraphParamOptions,
	LineParamOptions,
	LineSource,
	ScalarParamOptions,
} from "./interact/param.js";
export {
	angleParam,
	curveParam,
	graphParam,
	lineParam,
	pathParam,
	pointParam,
	scalarParam,
	snapToStep,
} from "./interact/param.js";
export type { Partition, PartitionOptions } from "./interact/partition.js";
export { movePartition, partition } from "./interact/partition.js";
export type { PointerChannel, ScenePointer } from "./interact/pointer.js";
export { createPointerChannel } from "./interact/pointer.js";
export type { FocusChannel, FocusSource } from "./interact/registry.js";
export type {
	AccessibleValue,
	DragBehaviour,
	DropTarget,
	HitArea,
	InteractionHandlers,
	InteractionProps,
	KeyboardBehaviour,
	PointerEvents,
	SceneNodeWheelEvent,
	ScenePointerEvent,
	Sink,
} from "./interact/types.js";
export * from "./labels/index.js";
export * from "./network/index.js";
export * from "./reactive/index.js";
export type { CameraView, PipCorner, Viewport } from "./render/camera.js";
export {
	FULL_VIEWPORT,
	pictureInPictureViewports,
	quadViewports,
	splitViewports,
} from "./render/camera.js";
export type { PointerDriver } from "./render/pointer.js";
export * from "./scene/index.js";
export {
	forwardedProps,
	forwardHandlers,
	forwardProps,
} from "./shapes/forward.js";
export * from "./shapes/index.js";
export type { KeepInside, TextAnchor, TextOffset } from "./spec/anchor.js";
export {
	anchorFractions,
	anchorGap,
	anchorShift,
	TEXT_ANCHORS,
} from "./spec/anchor.js";
export type { ShapeGeometry, ShapeWrite } from "./spec/bake.js";
export { DEFAULT_FONT_WEIGHT } from "./spec/bake.js";
export type { ClipShape } from "./spec/clip.js";
export { clipBounds } from "./spec/clip.js";
export type { ColorRampSpec } from "./spec/colorRampProp.js";
export { resolveColorRamp } from "./spec/colorRampProp.js";
export * from "./spec/gradient.js";
export * from "./spec/layout.js";
export type { LabelMetrics, MetricsStyle } from "./spec/metrics.js";
export { measureLabel } from "./spec/metrics.js";
export type {
	LaidOutFragment,
	LayoutInline,
	LayoutRun,
	TextLayout,
	TextLayoutOptions,
} from "./spec/text-layout.js";
export { layoutText } from "./spec/text-layout.js";
export type {
	ClipRegion,
	DrawSpec,
	ImagePixels,
	ImageSpec,
	MarkOutline,
	MarksSpec,
	ShapeSpec,
	TextSpec,
} from "./spec/types.js";
export * from "./themes/index.js";
export * from "./tween/index.js";
