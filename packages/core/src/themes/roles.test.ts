/**
 * Colour roles: every slot resolves against the theme's palette, series and
 * ramp indices wrap, a role cannot be forged, a bad role is a type error, and
 * a role in a colour prop follows the scene's theme.
 */

import { describe, expect, it } from "vitest";
import { BLUE } from "../color/index.js";
import { track } from "../reactive/index.js";
import { createScene } from "../scene/scene.js";
import { text } from "../scene/text.js";
import { circle } from "../shapes/circle.js";
import { definePalette } from "./palette.js";
import type { ColorRole, ColorSpec } from "./roles.js";
import {
	isColorRole,
	resolveColor,
	resolveRole,
	roles,
	SCALAR_ROLE_SLOTS,
} from "./roles.js";
import { resolveTheme } from "./theme.js";

const dark = resolveTheme({ mode: "dark" });
const light = resolveTheme({ mode: "light" });

describe("roles", () => {
	it("resolves every scalar slot to the palette's colour", () => {
		for (const slot of SCALAR_ROLE_SLOTS) {
			expect(resolveRole(roles[slot], dark.palette), slot).toBe(
				dark.palette[slot],
			);
			expect(resolveRole(roles[slot], light.palette), slot).toBe(
				light.palette[slot],
			);
		}
	});

	it("resolves axes, series and ramp entries", () => {
		expect(resolveRole(roles.axes.x, dark.palette)).toBe(dark.palette.axes.x);
		expect(resolveRole(roles.axes.y, dark.palette)).toBe(dark.palette.axes.y);
		expect(resolveRole(roles.axes.z, dark.palette)).toBe(dark.palette.axes.z);
		expect(resolveRole(roles.series(2), dark.palette)).toBe(
			dark.palette.series[2],
		);
		expect(resolveRole(roles.ramp(1), dark.palette)).toBe(dark.palette.ramp[1]);
	});

	it("wraps a series index past the end, and counts back from the end when negative", () => {
		const { series } = dark.palette;
		const n = series.length;
		expect(resolveRole(roles.series(n), dark.palette)).toBe(series[0]);
		expect(resolveRole(roles.series(n + 3), dark.palette)).toBe(series[3]);
		expect(resolveRole(roles.series(-1), dark.palette)).toBe(series[n - 1]);
		expect(resolveRole(roles.series(-n), dark.palette)).toBe(series[0]);
		expect(resolveRole(roles.ramp(-1), dark.palette)).toBe(
			dark.palette.ramp.at(-1),
		);
	});

	it("wraps around a one-colour list", () => {
		const palette = definePalette({
			name: "mono",
			dark: { background: "#000", foreground: "#fff", accent: "#f00" },
		}).dark;
		expect(palette.series).toHaveLength(1);
		expect(resolveRole(roles.series(5), palette)).toBe(palette.series[0]);
		expect(resolveRole(roles.series(-3), palette)).toBe(palette.series[0]);
	});

	it("rejects an index that is not an integer when the role is made", () => {
		expect(() => roles.series(1.5)).toThrow(RangeError);
		expect(() => roles.series(Number.NaN)).toThrow(RangeError);
		expect(() => roles.ramp(Number.POSITIVE_INFINITY)).toThrow(RangeError);
	});

	it("hands back the same token for the same slot", () => {
		expect(roles.series(2)).toBe(roles.series(2));
		expect(roles.series(2)).not.toBe(roles.series(3));
		expect(roles.highlight).toBe(roles.highlight);
	});

	it("tokens are frozen objects, not strings", () => {
		expect(typeof roles.highlight).toBe("object");
		expect(Object.isFrozen(roles.highlight)).toBe(true);
		expect(Object.isFrozen(roles.series(0))).toBe(true);
		expect(Object.isFrozen(roles.axes)).toBe(true);
	});

	it("recognises only tokens it made", () => {
		expect(isColorRole(roles.highlight)).toBe(true);
		expect(isColorRole(roles.series(1))).toBe(true);
		expect(isColorRole(roles.axes.z)).toBe(true);
		expect(isColorRole({ slot: "highlight" })).toBe(false);
		expect(isColorRole("highlight")).toBe(false);
		expect(isColorRole(BLUE)).toBe(false);
		expect(isColorRole(null)).toBe(false);
		expect(isColorRole(undefined)).toBe(false);
	});
});

describe("resolveColor", () => {
	it("passes a CSS string and a Color through as plain colours", () => {
		expect(resolveColor("#123456", dark)).toBe("#123456");
		expect(resolveColor(BLUE, dark)).toBe(resolveColor(BLUE, light));
	});

	it("resolves a role against the theme it is given", () => {
		expect(resolveColor(roles.highlight, dark)).toBe(dark.palette.highlight);
		expect(resolveColor(roles.highlight, light)).toBe(light.palette.highlight);
		expect(resolveColor(roles.highlight, dark)).not.toBe(
			resolveColor(roles.highlight, light),
		);
	});

	it("a custom palette overrides a slot's value, and the role follows it", () => {
		const brand = definePalette({
			name: "brand",
			dark: {
				background: "#101010",
				foreground: "#eeeeee",
				accent: "#3366ff",
				highlight: "#d4af37",
				series: ["#111111", "#222222", "#333333"],
			},
		});
		const theme = resolveTheme({ palette: brand, mode: "dark" });
		expect(resolveColor(roles.highlight, theme)).toBe("#d4af37");
		expect(resolveColor(roles.accent, theme)).toBe("#3366ff");
		expect(resolveColor(roles.series(4), theme)).toBe("#222222");
	});
});

describe("typing", () => {
	// Never called: `tsc` checks the `@ts-expect-error` lines, so a bad role
	// that stopped being an error would fail the typecheck.
	const typeChecks = () => {
		const specs: ColorSpec[] = [roles.highlight, "red", BLUE, roles.series(0)];
		// @ts-expect-error `hilight` is not a slot
		void roles.hilight;
		// @ts-expect-error a role's name is not a role
		const bare: ColorRole = "highlight";
		// @ts-expect-error an object literal is not a role
		const forged: ColorRole = { slot: "highlight" };
		// @ts-expect-error there is no slot called `brand`
		void roles.brand;
		// @ts-expect-error a series index is a number
		void roles.series("2");
		// @ts-expect-error `x` is an axis, not a top-level role
		void roles.x;
		// @ts-expect-error roles cannot be added to
		roles.gold = roles.highlight;
		// @ts-expect-error not a slot
		circle.create({ radius: 1, fill: roles.hilight });
		// @ts-expect-error a role's name as a string is not a ColorRole
		const named: ColorRole = "series";
		circle.create({
			radius: 1,
			fill: roles.highlight,
			stroke: roles.series(2),
		});
		text.create({ text: "a", color: roles.muted, halo: { color: roles.grid } });
		return [specs, bare, forged, named];
	};

	it("is checked by the typechecker", () => {
		expect(typeof typeChecks).toBe("function");
	});

	it("a string is not a role at run time either", () => {
		expect(isColorRole("highlight")).toBe(false);
		expect(() => roles.series("2" as unknown as number)).toThrow(RangeError);
	});
});

describe("roles in a scene", () => {
	function fillOf(
		scene: ReturnType<typeof createScene>,
		node: { spec: unknown },
	) {
		scene.commit();
		return (node.spec as { style: { fill: string } }).style.fill;
	}

	it("a shape's fill role follows a theme switch", () => {
		const scene = createScene({ headless: true, mode: "dark" });
		const node = scene.add(circle.create({ radius: 1, fill: roles.highlight }));
		expect(fillOf(scene, node)).toBe(dark.palette.highlight);
		scene.setTheme({ mode: "light" });
		expect(fillOf(scene, node)).toBe(light.palette.highlight);
		scene.dispose();
	});

	it("a shape's stroke role follows a palette switch", () => {
		const scene = createScene({ headless: true, mode: "dark" });
		const node = scene.add(
			circle.create({ radius: 1, stroke: roles.series(1), fill: roles.accent }),
		);
		scene.commit();
		const before = node.spec as { style: { stroke: string } };
		expect(before.style.stroke).toBe(dark.palette.series[1]);
		const brand = definePalette({
			name: "brand",
			dark: {
				background: "#000",
				foreground: "#fff",
				accent: "#0f0",
				series: ["#a00", "#b00"],
			},
		});
		scene.setTheme({ palette: brand, mode: "dark" });
		scene.commit();
		const after = node.spec as { style: { stroke: string; fill: string } };
		expect(after.style.stroke).toBe("#b00");
		expect(after.style.fill).toBe("#0f0");
		scene.dispose();
	});

	it("a role from a Readable follows the Readable and the theme", () => {
		const scene = createScene({ headless: true, mode: "dark" });
		const pick = track<ColorSpec>(roles.positive);
		const node = scene.add(circle.create({ radius: 1, fill: pick }));
		expect(fillOf(scene, node)).toBe(dark.palette.positive);
		pick.set(roles.negative);
		expect(fillOf(scene, node)).toBe(dark.palette.negative);
		pick.set("#abcdef");
		expect(fillOf(scene, node)).toBe("#abcdef");
		scene.setTheme({ mode: "light" });
		pick.set(roles.negative);
		expect(fillOf(scene, node)).toBe(light.palette.negative);
		scene.dispose();
	});

	it("text colour, halo and span colours take roles", () => {
		const scene = createScene({ headless: true, mode: "dark" });
		const node = scene.add(
			text.create({
				text: "label",
				color: roles.highlight,
				halo: { color: roles.surface },
			}),
		);
		scene.commit();
		const style = (
			node.spec as { style: { fill: string; halo?: { color: string } } }
		).style;
		expect(style.fill).toBe(dark.palette.highlight);
		expect(style.halo?.color).toBe(dark.palette.surface);
		scene.setTheme({ mode: "light" });
		scene.commit();
		const next = (
			node.spec as { style: { fill: string; halo?: { color: string } } }
		).style;
		expect(next.fill).toBe(light.palette.highlight);
		expect(next.halo?.color).toBe(light.palette.surface);
		scene.dispose();
	});

	it("the scene background takes a role", () => {
		const scene = createScene({
			headless: true,
			mode: "dark",
			background: roles.surface,
		});
		expect(scene.background.peek()).toBe(dark.palette.surface);
		scene.setTheme({ mode: "light" });
		expect(scene.background.peek()).toBe(light.palette.surface);
		scene.setBackground(roles.highlight);
		expect(scene.background.peek()).toBe(light.palette.highlight);
		scene.dispose();
	});
});
