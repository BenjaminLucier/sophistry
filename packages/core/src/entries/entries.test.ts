/**
 * Entry curation: what the root exports, and what stays on the narrower
 * entries for bindings, tests and extension packages.
 */

import { describe, expect, it } from "vitest";
import * as root from "../index.js";
import * as binding from "./binding.js";
import * as internal from "./internal.js";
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

	it("keeps scene-graph plumbing off the root", () => {
		const homes = {
			SceneGraph: testing,
			sceneInternals: testing,
			resetFrameLoop: testing,
			BaseNode: binding,
			CompositeNode: binding,
			GroupNode: binding,
			instancesDefinition: binding,
			BaseContainer: internal,
			ANY_CONTEXT: internal,
			createInteractionRegistry: internal,
		};
		for (const [name, home] of Object.entries(homes)) {
			expect(name in root, `${name} on the root`).toBe(false);
			expect(name in home, `${name} on its entry`).toBe(true);
		}
	});
});
