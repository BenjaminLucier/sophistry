/**
 * `@sophistry/solidjs`: Solid bindings for Sophistry. Every core definition is
 * a generated component (`Circle = wrap(circle)`), with `<Stage>`,
 * `<MultiStage>`, `<Camera>`, camera layouts, `<PanZoom>` and hooks. Each
 * component runs once, makes one retained scene node and returns its handle;
 * prop changes forward as one `node.set`. Pass a `Readable` prop for per-frame
 * animation so no Solid code runs per frame.
 * @module @sophistry/solidjs
 * @packageDocumentation
 */

export type { ClockProviderProps } from "./clock.js";
export { ClockProvider } from "./clock.js";
export { useAxes, useClock, useScene } from "./context.js";
export type { EachProps } from "./each.js";
export { Each } from "./each.js";
export * from "./generated/core.gen.js";
export type {
	MovablePoint,
	Player,
	PlayerOptions,
	TrackControl,
} from "./hooks.js";
export {
	useMovablePoint,
	usePlayer,
	useReadable,
	useResponsive,
	useTheme,
	useThemeReadable,
	useTrack,
	useTrackControl,
	useTrackValue,
} from "./hooks.js";
export type { InstancesProps } from "./instances.js";
export { Instances } from "./instances.js";
export type {
	CameraPaneProps,
	PictureInPictureProps,
	QuadViewProps,
	SplitScreenProps,
} from "./layouts.js";
export { PictureInPicture, QuadView, SplitScreen } from "./layouts.js";
export type { OrbitControls3DProps } from "./orbit-controls3d.js";
export { OrbitControls3D, useOrbitControls3D } from "./orbit-controls3d.js";
export type { PanZoomProps, UsePanZoomOptions } from "./pan-zoom.js";
export { PanZoom, usePanZoom } from "./pan-zoom.js";
export type { ShowProps } from "./show.js";
export { Show } from "./show.js";
export type { CameraProps, MultiStageProps, StageProps } from "./stage.js";
export { Camera, MultiStage, Stage } from "./stage.js";
export type { ComponentProps, SophistryComponent } from "./wrap.js";
export { wrap } from "./wrap.js";
