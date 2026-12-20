/** @jsxImportSource react */
/**
 * `<Camera>`: one view of the enclosing stage's scene, as a component over
 * `scene.addCamera(...)`.
 */

import type { CameraOptions, Camera as SceneCamera } from "@sophistry/core";
import type { GroupNode } from "@sophistry/core/renderer";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { Group } from "./generated/core.gen.js";
import { useScene } from "./hooks.js";

/**
 * Props for {@link Camera}: the options of `scene.addCamera(...)` minus
 * `anchor` (the component is its own anchor). `units`, `center`, `border`
 * and `background` take a `Readable` to bind (a camera following a moving
 * point, or a border following the theme, re-renders nothing).
 *
 * @category Stage & cameras
 */
export type CameraProps = Omit<CameraOptions, "anchor">;

/**
 * One view of the scene: a rectangle of the canvas (`viewport`) and what it
 * looks at, with an optional `border` and `background`. Draws nothing; place it
 * inside a `<Stage>` or `<MultiStage>`. Cameras paint in JSX order (later over
 * earlier) and props apply on every render. `splitViewports`,
 * `pictureInPictureViewports` and `quadViewports` from `@sophistry/core` give
 * common viewports.
 *
 * @param props - See {@link CameraProps}.
 * @returns Nothing.
 * @throws Outside a `<Stage>`.
 * @category Stage & cameras
 */
export function Camera(props: CameraProps): ReactNode {
	const scene = useScene();
	const camera = useRef<SceneCamera | null>(null);
	const anchor = useRef<GroupNode>(null);
	const latest = useRef(props);
	latest.current = props;

	// The anchor's ref is set before this layout effect runs (children commit first).
	useLayoutEffect(() => {
		const made = scene.addCamera({
			...latest.current,
			anchor: anchor.current,
		});
		camera.current = made;
		return () => {
			made.dispose();
			if (camera.current === made) camera.current = null;
		};
	}, [scene]);

	const { units, center, yUp, viewport, border, borderWidth, background } =
		props;
	useLayoutEffect(() => {
		camera.current?.update({
			units,
			center,
			yUp,
			viewport,
			border,
			borderWidth,
			background,
		});
	}, [units, center, yUp, viewport, border, borderWidth, background]);

	return <Group ref={anchor} />;
}
