/**
 * `@sophistry/solidjs`: Solid bindings for Sophistry. Every core
 * definition as a component (generated: `export const Circle =
 * wrap(circle);`), `<Stage>`, `<MultiStage>`, `<Camera>`, the camera layouts
 * (`<SplitScreen>`, `<PictureInPicture>`, `<QuadView>`), `<PanZoom>`, and
 * hooks.
 *
 * Components are not DOM components. Each runs once, makes one retained
 * scene node, and returns its handle; the stage collects the handles and core
 * owns the tree from then on. A changed Solid prop is forwarded with one
 * `node.set(key, value)`; nothing re-renders.
 *
 * ## Tracks in Solid
 *
 * For per-frame animation, pass the `Readable` itself as the prop. It binds
 * in core: the animation writes the track, the node pulls it at commit, and
 * no Solid code runs per frame.
 *
 * ```tsx
 * const radius = track(1);                      // or useTrack(1)
 * <Circle radius={radius} />                    // binds: zero Solid work per frame
 * player.play(valueTo(radius, 3, { duration: 1 }));
 * ```
 *
 * A Solid signal works too (`radius={size()}`), but every change then runs a
 * Solid effect and a `set`: fine for state that changes on user input, wasteful
 * for 60 writes a second. Use `useTrackValue(track)` only to show a value in
 * DOM or for logic that must run in Solid.
 *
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
