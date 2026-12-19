/**
 * `<Show>`: Solid's own `<Show>` that also follows a `Readable`.
 */

import type { JSX } from "@solidjs/web";
import type { MaybeReadable } from "@sophistry/core";
import { isReadable } from "@sophistry/core";
import type { Accessor } from "solid-js";
import { createComponent, Show as SolidShow } from "solid-js";
import { useTrackValue } from "./hooks.js";

/**
 * Props of {@link Show}.
 *
 * @category Bindings
 */
export interface ShowProps {
	/**
	 * What decides: a `Readable` (a `Track<boolean>`, a `derive`), which the
	 * component follows, or a value or accessor read of Solid's own, by
	 * truthiness.
	 */
	when: MaybeReadable<unknown>;
	/** Rendered while `when` is falsy. */
	fallback?: JSX.Element;
	/** Rendered while `when` is truthy. */
	children?: JSX.Element;
}

/**
 * Renders its children while `when` is truthy and `fallback` otherwise. It is
 * Solid's `<Show>` with a `Readable` accepted for `when`: the children are
 * made and disposed as the `Readable` flips, with no framework code running
 * per frame in between. A plain value behaves exactly as in Solid's own.
 *
 * Whether `when` is a `Readable` is decided when the component is created.
 * The function-child and `keyed` forms of Solid's `<Show>` are not offered.
 *
 * @example
 * ```tsx
 * import { derive, track } from "@sophistry/core";
 * import { Circle, Show, Stage } from "@sophistry/solidjs";
 *
 * const radius = track(1);
 * const large = derive(radius, (value) => value > 2);
 *
 * export const Figure = () => (
 * 	<Stage>
 * 		<Circle radius={radius} />
 * 		<Show when={large}>
 * 			<Circle radius={0.1} />
 * 		</Show>
 * 	</Stage>
 * );
 * ```
 *
 * @category Bindings
 */
export function Show(props: ShowProps): JSX.Element {
	const source = props.when;
	const open: Accessor<unknown> = isReadable(source)
		? useTrackValue(source)
		: () => props.when;
	return createComponent(SolidShow, {
		get when() {
			return Boolean(open());
		},
		get fallback() {
			return props.fallback;
		},
		get children() {
			return props.children;
		},
	} as never) as unknown as JSX.Element;
}
