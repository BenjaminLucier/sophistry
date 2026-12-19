/**
 * Entry curation: what the root exports, and what stays on the narrower
 * entries for bindings, tests and extension packages.
 */

import { describe, expect, it } from "vitest";
import * as root from "../index.js";
import * as binding from "./binding.js";
import * as geometry from "./geometry.js";
import * as internal from "./internal.js";
import * as renderer from "./renderer.js";
import * as testing from "./testing.js";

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
		expect(binding.CompositeNode).toBe(root.CompositeNode);
	});

	it("keeps scene-graph plumbing off the root", () => {
		const homes = {
			SceneGraph: testing,
			sceneInternals: testing,
			resetFrameLoop: testing,
			BaseNode: binding,
			GroupNode: binding,
			instancesDefinition: binding,
			BaseContainer: renderer,
			ANY_CONTEXT: renderer,
			createInteractionRegistry: renderer,
		};
		for (const [name, home] of Object.entries(homes)) {
			expect(name in root, `${name} on the root`).toBe(false);
			expect(name in home, `${name} on its entry`).toBe(true);
		}
	});
});

describe("internal entry", () => {
	it("is the renderer entry under its old name", () => {
		expect(Object.keys(internal).sort()).toEqual(Object.keys(renderer).sort());
		expect(internal.createCanvasRenderer).toBe(renderer.createCanvasRenderer);
	});
});
