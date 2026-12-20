/**
 * `<Instances>`: core's `instances()` as a JSX child of a `<Stage>`.
 */

import type { JSX } from "@solidjs/web";
import type {
	Definition,
	InstancesNode,
	InstancesOptions,
	SceneNode,
} from "@sophistry/core";
import { instancesDefinition } from "@sophistry/core/renderer";
import { createComponent } from "solid-js";
import { wrap } from "./wrap.js";

const InstancesNodeComponent = wrap(instancesDefinition);

/**
 * Props for {@link Instances}: core's `InstancesOptions` (`data`, `key`,
 * `channels`, `shared`, `transition`), plus the shape `definition` it draws.
 *
 * @category Instancing
 */
export interface InstancesProps<
	T,
	P extends object,
	N extends SceneNode<P>,
	I extends keyof P,
	K = T,
> extends InstancesOptions<T, P, I, K> {
	/** The shape every item is an instance of (`circle`, `rect`, ...). */
	definition: Definition<P, N, I>;
	/** Called once with the node (`animateItem`, `promote`, `onItem`, ...). */
	ref?: (node: InstancesNode<T, P, N, I, K>) => void;
}

/**
 * Thousands of items drawn as one node (core's `instances()`) in JSX order
 * with its siblings. `data`, `channels`, `shared` and `transition` update the
 * node like any prop; a `Readable` for `data` follows with no Solid work.
 *
 * To render a node you built yourself, call `instances()` and add it with
 * `scene.add(...)` from `<Stage ref>`.
 *
 * @example
 * ```tsx
 * import { circle } from "@sophistry/core";
 * import { Instances, Stage } from "@sophistry/solidjs";
 *
 * const ids = Array.from({ length: 1000 }, (_, id) => id);
 *
 * export const Figure = () => (
 * 	<Stage>
 * 		<Instances
 * 			definition={circle}
 * 			data={ids}
 * 			channels={{ center: (id) => ({ x: (id % 40) / 2 - 10, y: Math.floor(id / 40) / 2 - 6 }) }}
 * 			shared={{ radius: 0.2 }}
 * 		/>
 * 	</Stage>
 * );
 * ```
 *
 * @param props - See {@link InstancesProps}.
 * @returns The node.
 * @category Instancing
 */
export function Instances<
	T,
	P extends object,
	N extends SceneNode<P>,
	I extends keyof P,
	K = T,
>(props: InstancesProps<T, P, N, I, K>): JSX.Element {
	// Only the props given are forwarded, each read through, so a changed prop
	// updates the node and a missing one keeps its default.
	const forwarded: Record<string, unknown> = {};
	for (const key of Object.keys(props)) {
		const name = key === "definition" ? "itemDefinition" : key;
		Object.defineProperty(forwarded, name, {
			enumerable: true,
			get: () => (props as unknown as Record<string, unknown>)[key],
		});
	}
	return createComponent(
		InstancesNodeComponent,
		forwarded as Parameters<typeof InstancesNodeComponent>[0],
	);
}
