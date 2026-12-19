/**
 * `<Show>`: conditional children that also follow a `Readable`.
 */

import type { MaybeReadable } from "@sophistry/core";
import { constant, derive, isReadable } from "@sophistry/core";
import { type ReactNode, useMemo } from "react";
import { useTrackValue } from "./hooks.js";

/**
 * Props of {@link Show}.
 *
 * @category Bindings
 */
export interface ShowProps {
	/**
	 * What decides: a `Readable` (a `Track<boolean>`, a `derive`), which the
	 * component follows, or a plain value, by truthiness.
	 */
	when: MaybeReadable<unknown>;
	/** Rendered while `when` is falsy. */
	fallback?: ReactNode;
	/** Rendered while `when` is truthy. */
	children?: ReactNode;
}

/**
 * Renders its children while `when` is truthy and `fallback` otherwise, where
 * `when` may be a `Readable`: the component re-renders only when its
 * truthiness flips, however often the `Readable` changes in between.
 *
 * @example
 * ```tsx
 * import { derive } from "@sophistry/core";
 * import { Circle, Show, Stage, useTrack } from "@sophistry/react";
 *
 * export function Figure() {
 * 	const radius = useTrack(1);
 * 	const large = derive(radius, (value) => value > 2);
 * 	return (
 * 		<Stage>
 * 			<Circle radius={radius} />
 * 			<Show when={large}>
 * 				<Circle radius={0.1} />
 * 			</Show>
 * 		</Stage>
 * 	);
 * }
 * ```
 *
 * @category Bindings
 */
export function Show(props: ShowProps): ReactNode {
	const { when } = props;
	const truthy = useMemo(
		() => (isReadable(when) ? derive(when, Boolean) : constant(Boolean(when))),
		[when],
	);
	const open = useTrackValue(truthy);
	return open ? (props.children ?? null) : (props.fallback ?? null);
}
