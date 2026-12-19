/**
 * `@sophistry/core/3d`: a perspective `camera3D`, flat-shaded meshes,
 * depth-sorted projection into the same 2D specs every other shape emits,
 * and the 3D primitives built on them. The renderer never learns 3D exists.
 *
 * @module @sophistry/core/3d
 * @packageDocumentation
 */

export { boxFaces } from "../3d/box.js";
export type { Bounds3, FitCameraOptions } from "../3d/camera-fit.js";
export { fitCamera } from "../3d/camera-fit.js";
export type { Camera3DProps } from "../3d/camera3d.js";
export { Camera3DNode, camera3D } from "../3d/camera3d.js";
export type { Camera3DValue } from "../3d/context.js";
export { camera3DContext, requireCamera3D } from "../3d/context.js";
export type { DepthItem, DepthSorter, DepthSource } from "../3d/depth-sort.js";
export { MAX_DEPTH_PAIRS, sortByDepth } from "../3d/depth-sort.js";
export type { SurfaceGraph3DScope } from "../3d/graph3d/context.js";
export { surfaceGraph3DContext } from "../3d/graph3d/context.js";
export type {
	FunctionGraph3D,
	FunctionGraph3DOptions,
	GraphDomain,
	GraphPoint,
	GraphRange,
	ResolvedGraphDomain,
} from "../3d/graph3d/function-graph3d.js";
export {
	functionGraph3D,
	graphDomainContains,
	resolveGraphDomain,
	surfaceGradient,
} from "../3d/graph3d/function-graph3d.js";
export type { LevelCurveOptions } from "../3d/graph3d/level-curve.js";
export { levelCurve } from "../3d/graph3d/level-curve.js";
export type {
	GraphAxisLabels,
	SurfaceGraph3DProps,
} from "../3d/graph3d/surface-graph3d.js";
export { surfaceGraph3D } from "../3d/graph3d/surface-graph3d.js";
export type { SurfacePoint3DProps } from "../3d/graph3d/surface-point3d.js";
export { surfacePoint3D } from "../3d/graph3d/surface-point3d.js";
export type {
	TangentPlane,
	TangentPlane3DProps,
} from "../3d/graph3d/tangent-plane3d.js";
export { tangentPlane, tangentPlane3D } from "../3d/graph3d/tangent-plane3d.js";
export type {
	Mesh3DOptions,
	Mesh3DProps,
	MeshFacesProps,
	OpenMesh3DProps,
	PreparedFace,
} from "../3d/mesh.js";
export {
	defineMesh3D,
	mesh3DProps,
	meshFaces,
	openMesh3DProps,
	prepareFaces,
	projectFaces,
} from "../3d/mesh.js";
export type { MeshFace, MeshLight } from "../3d/mesh-math.js";
export { isFrontFacing } from "../3d/mesh-math.js";
export type {
	OrbitControls3DController,
	OrbitControls3DHandlers,
	OrbitControls3DOptions,
	OrbitControls3DSceneOptions,
} from "../3d/orbit-controls.js";
export {
	orbitControls3D,
	orbitControlsHandlers,
} from "../3d/orbit-controls.js";
export type { PlatonicSolid } from "../3d/polyhedra.js";
export {
	convexHullFaces,
	orientFaces,
	PLATONIC_SOLIDS,
	polyhedronMeshFaces,
} from "../3d/polyhedra.js";
export type {
	Axes3DProps,
	Axis3DTickOptions,
} from "../3d/primitives/axes3d.js";
export { axes3D } from "../3d/primitives/axes3d.js";
export type { Cone3DProps } from "../3d/primitives/cone3d.js";
export { cone3D } from "../3d/primitives/cone3d.js";
export type { Curve3DProps } from "../3d/primitives/curve3d.js";
export { curve3D } from "../3d/primitives/curve3d.js";
export type { Cylinder3DProps } from "../3d/primitives/cylinder3d.js";
export { cylinder3D } from "../3d/primitives/cylinder3d.js";
export type {
	Grid3DProps,
	GridLines,
	GridPlane,
} from "../3d/primitives/grid3d.js";
export { grid3D, gridLineCount } from "../3d/primitives/grid3d.js";
export type { Label3DProps } from "../3d/primitives/label3d.js";
export { label3D } from "../3d/primitives/label3d.js";
export type { Line3DProps } from "../3d/primitives/line3d.js";
export { line3D } from "../3d/primitives/line3d.js";
export type {
	Polygon3DProps,
	PolygonWorld,
} from "../3d/primitives/polygon3d.js";
export { polygon3D } from "../3d/primitives/polygon3d.js";
export type {
	ConvexHull3DProps,
	PlatonicSolid3DProps,
	Polyhedron3DProps,
} from "../3d/primitives/polyhedron3d.js";
export {
	convexHull3D,
	dodecahedron3D,
	icosahedron3D,
	octahedron3D,
	polyhedron3D,
	tetrahedron3D,
} from "../3d/primitives/polyhedron3d.js";
export type { Polyline3DProps } from "../3d/primitives/polyline3d.js";
export { polyline3D } from "../3d/primitives/polyline3d.js";
export type { Cube3DProps, Prism3DProps } from "../3d/primitives/prism3d.js";
export { cube3D, prism3D } from "../3d/primitives/prism3d.js";
export type { RightAngle3DProps } from "../3d/primitives/right-angle3d.js";
export { rightAngle3D } from "../3d/primitives/right-angle3d.js";
export type { Dot3DProps, Sphere3DProps } from "../3d/primitives/sphere3d.js";
export { dot3D, sphere3D } from "../3d/primitives/sphere3d.js";
export type { SurfacePlot3DProps } from "../3d/primitives/surface-plot3d.js";
export {
	surfaceFaces,
	surfacePlot3D,
} from "../3d/primitives/surface-plot3d.js";
export type { Torus3DProps } from "../3d/primitives/torus3d.js";
export { torus3D } from "../3d/primitives/torus3d.js";
export type { Vector3DProps, VectorEnds } from "../3d/primitives/vector3d.js";
export { vector3D } from "../3d/primitives/vector3d.js";
export type { ProjectedPoint } from "../3d/project.js";
export {
	clipSegment,
	depthZ,
	projectPoint,
	projectScale,
} from "../3d/project.js";
export type { Shape3DProps } from "../3d/props3d.js";
export { shape3DProps } from "../3d/props3d.js";
export type { Axis } from "../3d/ring.js";
export { axisVector, ringPoints } from "../3d/ring.js";
export type { ProjectedPiece, Shape3DOptions } from "../3d/shape3d.js";
export { defineShape3D, Shape3DNode } from "../3d/shape3d.js";
export {
	add3,
	cross3,
	dot3,
	length3,
	negate3,
	normalize3,
	scale3,
	subtract3,
} from "../3d/vec3.js";
