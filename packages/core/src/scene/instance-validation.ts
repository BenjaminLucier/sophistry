/**
 * Validation of an instances node's options: a shape definition whose
 * per-item channels and enter/exit states are instanceable props.
 */

import type { InstancesNodeProps } from "./instance-node.js";
import type { ShapeProps } from "./shape.js";
import { shapeOptionsOf } from "./shape.js";
import type { Definition, PropDescriptor } from "./types.js";

/**
 * Throws unless `prop` may be a per-item channel of `definition`: a prop it
 * has, marked `instanceable`.
 *
 * @internal
 */
export function checkChannel(
	definition: Definition<ShapeProps>,
	prop: string,
): void {
	const entry = (
		definition.descriptor as unknown as Record<string, PropDescriptor<unknown>>
	)[prop];
	if (!entry) {
		throw new TypeError(`instances: ${definition.name} has no prop "${prop}".`);
	}
	if (entry.instanceable !== true) {
		throw new TypeError(
			`instances: "${prop}" is not an instanceable prop of ${definition.name}, so it cannot vary per item; pass it in \`shared\`.`,
		);
	}
}

/**
 * Throws unless `definition` can be instanced with these options: a shape,
 * whose every channel (and enter or exit state) is instanceable. Run by
 * `instances()` so a mistake fails where it is written.
 *
 * @internal
 */
export function checkInstances(
	definition: Definition<ShapeProps>,
	props: Omit<InstancesNodeProps, "itemDefinition">,
): void {
	if (!shapeOptionsOf(definition)) {
		throw new TypeError(
			`instances: ${definition.name} is not a shape; instances() takes a definition made by defineShape.`,
		);
	}
	const transition = props.transition;
	for (const values of [
		props.channels,
		transition?.enter?.from,
		transition?.exit?.to,
	]) {
		if (values)
			for (const prop of Object.keys(values)) checkChannel(definition, prop);
	}
}
