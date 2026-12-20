/**
 * `@sophistry/react`: React bindings for Sophistry. A custom reconciler renders
 * Sophistry elements straight into the core scene graph; every primitive and
 * composite is a generated component (`Circle = wrap(circle)`). Hooks find the
 * enclosing `<Stage>` (`useScene`, `useClock`, `usePlayer`, `useTheme`) and
 * connect tracks (`useTrack`, `useTrackValue`, `useMovablePoint`, `usePanZoom`);
 * pass a track itself as a prop to update the scene without a React render.
 * @module @sophistry/react
 * @packageDocumentation
 */

export type { CameraProps } from "./camera.js";
export { Camera } from "./camera.js";
export type { ClockProviderProps } from "./context.js";
export { ClockProvider } from "./context.js";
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
	useAxes,
	useClock,
	useMovablePoint,
	usePlayer,
	useReadable,
	useResponsive,
	useScene,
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
export type { MultiStageProps, StageProps } from "./stage.js";
export { MultiStage, Stage } from "./stage.js";
export type { ComponentProps, SophistryComponent } from "./wrap.js";
export { wrap } from "./wrap.js";
