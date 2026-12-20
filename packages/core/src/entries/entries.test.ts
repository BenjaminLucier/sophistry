/**
 * Entry curation: what the root exports, and what stays on the renderer
 * entry for renderers, bindings and tests.
 */

import { describe, expect, it } from "vitest";
import * as root from "../index.js";
import * as geometry from "./geometry.js";
import * as renderer from "./renderer.js";

describe("root entry", () => {
	it("exports createPointerChannel", () => {
		expect(typeof root.createPointerChannel).toBe("function");
	});

	it("exports the authoring helpers", () => {
		for (const name of [
			"forwardProps",
			"forwardedProps",
			"forwardHandlers",
			"measureLabel",
			"anchoredLabelProps",
			"besideLabelProps",
			"clipBounds",
			"cssColor",
			"resolveColorRamp",
		]) {
			expect(name in root, `${name} on the root`).toBe(true);
		}
	});

	it("exports the axis building blocks", () => {
		for (const name of [
			"ticksFor",
			"fadingTicks",
			"writesOrigin",
			"originWeight",
			"originBlocks",
			"resolveOrigin",
			"yieldOrigin",
			"gridLineNodes",
			"GRID_DEFAULTS",
			"axisFormatter",
			"measureAxisNumbers",
			"axisFacesFar",
			"numberLineProps",
		]) {
			expect(name in root, `${name} on the root`).toBe(true);
			expect(name in renderer, `${name} off the renderer entry`).toBe(false);
		}
		for (const name of [
			"rangeContains",
			"samePoint",
			"calendarAxis",
			"axisTimeZone",
			"temporalEpochMs",
		]) {
			expect(name in geometry, `${name} on /geometry`).toBe(true);
			expect(name in renderer, `${name} off the renderer entry`).toBe(false);
		}
	});

	it("exports the node classes public definitions are typed with", () => {
		// A package's declarations name these through the root, or not at all.
		for (const name of ["CompositeNode", "InteractionGroupNode"]) {
			expect(name in root, `${name} on the root`).toBe(true);
		}
		expect(renderer.CompositeNode).toBe(root.CompositeNode);
	});

	it("keeps scene-graph plumbing off the root", () => {
		for (const name of [
			"SceneGraph",
			"sceneInternals",
			"resetFrameLoop",
			"BaseNode",
			"GroupNode",
			"instancesDefinition",
			"DEFAULT_BOX_CLASS",
			"plainShapeSpec",
			"itemAt",
			"BaseContainer",
			"ANY_CONTEXT",
			"createInteractionRegistry",
		]) {
			expect(name in root, `${name} on the root`).toBe(false);
			expect(name in renderer, `${name} on the renderer entry`).toBe(true);
		}
	});
});
