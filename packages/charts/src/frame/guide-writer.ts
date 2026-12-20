/**
 * The node writer the guide sections share on one chart update: `keep`
 * updates or makes a node by role, and `previous` reads a prop of the node
 * last kept there. Internal to the frame; not exported from the package
 * entry.
 */

import type { SceneNode } from "@sophistry/core";

/** One chart update's kept guide nodes, written by role. */
export interface GuideWriter {
	keep(
		slot: string,
		definition: { create(props: never): SceneNode },
		props: object,
	): SceneNode;
	previous(slot: string, key: string): never;
}
