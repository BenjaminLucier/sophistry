/**
 * `definePrimitive`: how a node kind becomes a definition (name, props
 * descriptor, `create`). Most primitives are shapes made with `defineShape`;
 * non-shape nodes subclass `BaseNode` or `BaseContainer` and pass a `create`
 * to {@link definePrimitive}. Subtree nodes are composites (`defineComposite`).
 */

import type { BaseNode } from "./node.js";
import type {
	CreateArguments,
	CreateProps,
	DeclaredInstanceable,
	Definition,
	PropsDescriptor,
} from "./types.js";

/**
 * Options for {@link definePrimitive}.
 *
 * @category Scene graph
 */
export interface PrimitiveOptions<
	P extends object,
	N extends BaseNode<P>,
	I extends keyof P = never,
> {
	/** PascalCase display and codegen name (`"Circle"`). */
	name: string;
	/** One entry per prop of `P` (every key of `I` marked `instanceable: true`). */
	props: PropsDescriptor<P, I>;
	/**
	 * Whether the nodes take children.
	 * @default false
	 */
	container?: boolean;
	/** Constructs a bare node for `definition` (props are written afterwards). */
	node: (definition: Definition<P, N>) => N;
}

/**
 * Makes a primitive definition from a descriptor and a node constructor;
 * `create(props)` constructs the node and writes the props (a `Readable`
 * binds).
 *
 * @example
 * ```ts
 * import { definePrimitive, Invalidate } from "@sophistry/core";
 * import { BaseNode } from "@sophistry/core/renderer";
 *
 * interface MarkerProps {
 * 	size?: number;
 * }
 *
 * class MarkerNode extends BaseNode<MarkerProps> {
 * 	// A drawable builds its spec from `this.props` here and publishes it.
 * 	protected run(): void {
 * 		this.publish(null);
 * 	}
 * }
 *
 * export const marker = definePrimitive<MarkerProps, MarkerNode>({
 * 	name: "Marker",
 * 	props: { size: { default: 1, invalidates: Invalidate.GEOMETRY } },
 * 	node: (definition) => new MarkerNode(definition),
 * });
 * ```
 *
 * @param options - See {@link PrimitiveOptions}.
 * @returns The definition. `I` (optional) declares the props `instances()`
 *   may drive per item; see {@link Definition}.
 * @category Scene graph
 */
export function definePrimitive<
	P extends object,
	N extends BaseNode<P>,
	I extends keyof P = never,
>(
	options: PrimitiveOptions<P, N, I>,
): Definition<P, N, DeclaredInstanceable<P, I>> {
	const definition: Definition<P, N, DeclaredInstanceable<P, I>> = {
		kind: "primitive",
		name: options.name,
		descriptor: options.props,
		container: options.container ?? false,
		create: (...args: CreateArguments<P>) =>
			options.node(definition).init(args[0] as CreateProps<P> | undefined),
	};
	return Object.freeze(definition);
}
