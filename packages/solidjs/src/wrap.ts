/**
 * `wrap(definition)`: any core definition as a Solid component. The generated
 * entries are one line per definition (`export const Circle = wrap(circle);`).
 *
 * A wrapped component is not a DOM component. It runs once, makes one scene
 * node with the definition's `create`, and returns the node handle; the parent
 * (a `<Stage>` or another wrapped container) collects the handles with Solid's
 * `children()` and hands them to core (`setChildren`). From then on Solid only
 * forwards prop changes one key at a time with `node.set`; nothing re-renders.
 */

import type { JSX } from "@solidjs/web";
import { isDev } from "@solidjs/web";
import type {
	ContainerNode,
	CreateProps,
	Definition,
	NodeOf,
	PropDescriptor,
	PropsOf,
	SceneNode,
} from "@sophistry/core";
import { axesHandle } from "@sophistry/core";
import type { CompositeNode } from "@sophistry/core/renderer";
import type { Component } from "solid-js";
import {
	children,
	createComponent,
	createRenderEffect,
	onCleanup,
	untrack,
} from "solid-js";
import { AxesContext, currentScene } from "./context.js";
import { childNodes, NO_NODES, sameNodes, warnOnce } from "./nodes.js";

/**
 * The keys of `P` holding nodes placed inside (a definition's
 * `"children"`-kind prop): what JSX children become. Recognised by type, a
 * `readonly SceneNode[]`, since a descriptor's `kind` is not a literal type.
 */
type ChildrenKeys<P> = {
	[K in keyof P]-?: IsNodeList<NonNullable<P[K]>> extends true ? K : never;
}[keyof P];

/**
 * Whether `T` is a list of scene nodes. A list of `any` (a chart's `data`
 * when the definition is typed `XProps<any>`) is not: `any[]` would match
 * `readonly SceneNode[]` and drop the prop.
 */
type IsNodeList<T> = [T] extends [readonly (infer E)[]]
	? 0 extends 1 & E
		? false
		: [E] extends [SceneNode]
			? true
			: false
	: false;

/**
 * Event-kind props: handlers (`onTap`, ...) and the `hover` sink. Typed as in
 * `P`, since core never binds them (a `Track` given to `hover` is written, not
 * read).
 */
type EventKey = `on${string}` | "hover";

/**
 * `T`, and a JSX element when `T` can be a scene node: a component returns
 * its node, so `label={<MathTex tex="x" />}` hands the node to the prop.
 */
type OrElement<T> = [Extract<T, SceneNode>] extends [never]
	? T
	: T | JSX.Element;

/** `P` minus its children keys, each value plain or a `Readable` to bind. */
type BindableProps<P> = {
	[K in keyof P as K extends ChildrenKeys<P> ? never : K]: K extends EventKey
		? P[K]
		: OrElement<CreateProps<P>[K]>;
};

/**
 * Whether a definition takes JSX children: it has a `"children"`-kind prop,
 * or (for primitives) its nodes are containers. A composite's node is always
 * a container internally, but only one with a children prop takes children.
 */
type TakesChildren<D> = [ChildrenKeys<PropsOf<D>>] extends [never]
	? NodeOf<D> extends CompositeNode<infer _P>
		? false
		: NodeOf<D> extends ContainerNode
			? true
			: false
	: true;

/**
 * The props of a component made by {@link wrap}: every prop of the definition,
 * each plain or a `Readable` (which binds in core with no Solid work per
 * frame), keeping its required/optional-ness; event props as in the
 * definition; `children` when the definition takes nodes inside; and `ref`,
 * called once with the node.
 *
 * @example
 * ```ts
 * import type { circle } from "@sophistry/core";
 * import type { ComponentProps } from "@sophistry/solidjs";
 *
 * type CircleProps = ComponentProps<typeof circle>; // { radius: number | Readable<number>; ... }
 * ```
 *
 * @typeParam D - The definition (`typeof circle`).
 *
 * @category Bindings
 */
export type ComponentProps<D> = BindableProps<PropsOf<D>> &
	(TakesChildren<D> extends true
		? { children?: JSX.Element }
		: // biome-ignore lint/complexity/noBannedTypes: no children prop at all
			{}) & {
		/** Called once, right after the node is created, with the node. */
		ref?: (node: NodeOf<D>) => void;
	};

/**
 * The component `wrap` returns for definition `D`.
 *
 * @typeParam D - The definition.
 *
 * @category Bindings
 */
export type SophistryComponent<D> = Component<ComponentProps<D>>;

/**
 * The definitions whose nodes publish a rectangular coordinate system to what
 * is inside them. By name: importing them here would put the axes, their text
 * layout and their scales in every bundle that renders a `<Circle>`.
 */
const AXES_FAMILY = new Set(["Axes", "NumberPlane", "ComplexPlane"]);

/** What `wrap` accepts: any definition, whatever its props and node type. */
// biome-ignore lint/suspicious/noExplicitAny: a definition of any props
type AnyDefinition = Definition<any, any>;

/**
 * Turns a core definition into a Solid component. The component runs once,
 * makes one node, forwards each prop change with `node.set`, passes JSX
 * children to the definition, calls `ref` once with the node and disposes it
 * with the owner; it returns the node handle, never DOM, and is only valid
 * under a `<Stage>` or another wrapped container. The set of props is fixed at
 * creation: pass a key from the start with an `undefined` value rather than
 * adding it later through a dynamic spread. Unknown keys are ignored with a
 * dev warning.
 *
 * @param definition - A definition from `@sophistry/core` (or a feature
 * package), e.g. `circle`.
 * @returns A component whose props are {@link ComponentProps} of it.
 * @category Bindings
 */
export function wrap<D extends AnyDefinition>(
	definition: D,
): SophistryComponent<D> {
	const descriptor = definition.descriptor as Record<
		string,
		PropDescriptor<unknown>
	>;
	const name = definition.name;
	const childrenKey = Object.keys(descriptor).find(
		(key) => descriptor[key]?.kind === "children",
	);
	const takesChildren = childrenKey !== undefined || definition.container;

	function Wrapped(props: ComponentProps<D>): JSX.Element {
		const source = props as unknown as Record<string, unknown>;
		if (isDev && !currentScene()) {
			warnOnce(
				`${name}:outside`,
				`<${name}> was rendered outside a <Stage>. Scene components return scene nodes, not DOM: render them inside a <Stage> or another scene container.`,
			);
		}

		// Keys only: no prop value is read here.
		const keys: string[] = [];
		let childrenGiven = false;
		for (const key of Object.keys(source)) {
			if (key === "children") {
				childrenGiven = true;
			} else if (key === "ref") {
				// Handled after creation.
			} else if (key === childrenKey || !(key in descriptor)) {
				if (isDev) {
					warnOnce(
						`${name}:${key}`,
						key === childrenKey
							? `<${name}>: pass nodes as JSX children, not as the "${key}" prop; ignored.`
							: `<${name}> has no prop "${key}"; ignored.`,
					);
				}
			} else {
				keys.push(key);
			}
		}

		// The axes family gives what is inside it a handle to the system it
		// publishes; the node does not exist yet, so the handle looks it up late.
		let node: SceneNode | undefined;
		const providesAxes = AXES_FAMILY.has(name) && "xRange" in descriptor;
		const handle = providesAxes ? axesHandle(() => node) : null;

		// Children are created before the node, so a composite's `setup` sees them.
		let resolved: (() => readonly SceneNode[]) | null = null;
		let nodes: readonly SceneNode[] = NO_NODES;
		if (childrenGiven) {
			if (takesChildren) {
				const resolvedChildren = children(() =>
					providesAxes
						? createComponent(AxesContext, {
								value: handle,
								get children() {
									return source.children as JSX.Element;
								},
							})
						: (source.children as JSX.Element),
				);
				resolved = () => childNodes(resolvedChildren.toArray(), name);
				nodes = untrack(resolved);
			} else if (isDev) {
				warnOnce(
					`${name}:children`,
					`<${name}> takes no children; they are ignored.`,
				);
			}
		}

		// One render effect per prop; the first run collects what `create` is
		// given, and later runs write only the changed key.
		const initial: Record<string, unknown> = {};
		for (const key of keys) {
			createRenderEffect(
				() => source[key],
				(value) => {
					if (node) {
						(node.set as (key: string, value: unknown) => void)(key, value);
					} else {
						initial[key] = value;
					}
				},
			);
		}
		if (childrenKey !== undefined && nodes.length > 0) {
			initial[childrenKey] = nodes;
		}

		node = (definition.create as (props: object) => SceneNode)(initial);
		const created = node;
		if (childrenKey === undefined && nodes.length > 0) {
			(created as ContainerNode).setChildren(nodes);
		}
		const write = (key: string, value: unknown) =>
			(created.set as (key: string, value: unknown) => void)(key, value);

		// Write children only when the list changed.
		if (resolved) {
			let current = nodes;
			createRenderEffect(resolved, (next) => {
				if (sameNodes(next, current)) return;
				current = next;
				if (childrenKey !== undefined) write(childrenKey, next);
				else (created as ContainerNode).setChildren(next);
			});
		}

		const ref = untrack(() => source.ref) as
			| ((node: NodeOf<D>) => void)
			| undefined;
		ref?.(created as NodeOf<D>);
		onCleanup(() => created.dispose());

		return created as unknown as JSX.Element;
	}

	Object.defineProperty(Wrapped, "name", { value: name });
	return Wrapped as Component<ComponentProps<D>>;
}
