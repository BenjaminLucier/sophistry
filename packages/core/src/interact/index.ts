/**
 * Pure interaction: hit testing over specs, per-item picking in batched
 * layers, item order and boxes for keyboard walking, drag constraints, drop
 * targets and the interaction vocabulary (events, handlers, records). No DOM
 * events: the pointer driver in `render/` turns those into calls here.
 */

export type {
	BoundsSource,
	ClampOptions,
	ConstraintName,
	ConstraintSpec,
	DragConstraint,
	DragContext,
	SnapOptions,
	ValueSource,
} from "./constrain.js";
export {
	alongDirection,
	alongPath,
	arcTableFor,
	axisX,
	axisY,
	chain,
	closestPointOnTable,
	constraints,
	free,
	inFrame,
	onCircle,
	resolveConstraint,
	snapTo,
	snapToGrid,
	toBounds,
} from "./constrain.js";
export type {
	DraggableProps,
	DragOptions,
	DragParam,
	FlagSource,
	MovablePoint,
} from "./drag.js";
export { draggable, movablePoint } from "./drag.js";
export type { DropOptions, DropTargetProps } from "./drop.js";
export { dropTarget } from "./drop.js";
export type { HitCache } from "./hit.js";
export {
	boundsContain,
	boundsOfNodes,
	boundsOfSpec,
	createHitCache,
	distanceToPolyline,
	distanceToPolylines,
	hitSpec,
	hitTest,
	indexSpecs,
	itemAt,
	pointInClip,
	pointInRings,
	textBoxAt,
	windingNumber,
} from "./hit.js";
export {
	ITEM_KEYS,
	itemBox,
	itemCenter,
	itemCount,
	itemPosition,
	stepItem,
} from "./item-order.js";
export type {
	AngleParamOptions,
	CurveParamOptions,
	GraphParamOptions,
	LineParamOptions,
	LineSource,
	ScalarParamOptions,
} from "./param.js";
export {
	addAmount,
	angleParam,
	curveParam,
	graphParam,
	lineParam,
	pathParam,
	pointParam,
	scalarParam,
	snapToStep,
} from "./param.js";
export type { Partition, PartitionOptions } from "./partition.js";
export { movePartition, partition } from "./partition.js";
export { pickMark, pickPixel } from "./pick-items.js";
export type { PointerChannel, ScenePointer } from "./pointer.js";
export { createPointerChannel, samePointer } from "./pointer.js";
export type {
	FocusChannel,
	FocusSource,
	InteractionRegistry,
} from "./registry.js";
export { DEFAULT_SLOP } from "./slop.js";
export type {
	AccessibleValue,
	DragBehaviour,
	DropTarget,
	HitArea,
	HitCandidate,
	HitOptions,
	InteractionHandlers,
	InteractionProps,
	InteractionRecord,
	KeyboardBehaviour,
	PointerEvents,
	SceneNodeWheelEvent,
	ScenePointerEvent,
	Sink,
} from "./types.js";
export {
	dataDirection,
	dataField,
	hasInteraction,
	isFocusable,
	wouldBeFocusable,
	writeSink,
} from "./types.js";
