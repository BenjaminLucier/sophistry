import { describe, expect, it } from "vitest";
import {
	breakpointsOf,
	type ResponsiveBoxStyle,
	resolveBoxStyle,
} from "../box/style.js";
import { isResponsive, resolveResponsive } from "./responsive.js";

describe("resolveResponsive", () => {
	it("returns a plain value at every width", () => {
		expect(resolveResponsive(3, 0)).toBe(3);
		expect(resolveResponsive("row", 5000)).toBe("row");
	});

	it("takes base, then the largest breakpoint at or below the width", () => {
		const value = { base: 1, 600: 2, 1000: 3 };
		expect(resolveResponsive(value, 0)).toBe(1);
		expect(resolveResponsive(value, 599.9)).toBe(1);
		expect(resolveResponsive(value, 600)).toBe(2);
		expect(resolveResponsive(value, 999)).toBe(2);
		expect(resolveResponsive(value, 1000)).toBe(3);
	});

	it("is unset below the first breakpoint without a base", () => {
		expect(resolveResponsive({ 600: "row" }, 300)).toBeUndefined();
	});

	it("does not mistake other objects for breakpoint maps", () => {
		expect(isResponsive({ fr: 1 })).toBe(false);
		expect(isResponsive({ start: 1, span: 2 })).toBe(false);
		expect(isResponsive([1, 2])).toBe(false);
		expect(isResponsive({})).toBe(false);
		expect(isResponsive({ base: 1, 600: 2 })).toBe(true);
	});
});

describe("resolveBoxStyle", () => {
	const style: ResponsiveBoxStyle = {
		flexDirection: { base: "column", 600: "row" },
		gap: { base: 16, 600: [8, 32] },
		flexWrap: { 900: "wrap" },
		padding: 20,
		gridColumn: { start: 1, span: 2 },
	};

	it("resolves each property at the width", () => {
		expect(resolveBoxStyle(style, 400)).toEqual({
			flexDirection: "column",
			gap: 16,
			padding: 20,
			gridColumn: { start: 1, span: 2 },
		});
		expect(resolveBoxStyle(style, 1000)).toEqual({
			flexDirection: "row",
			gap: [8, 32],
			flexWrap: "wrap",
			padding: 20,
			gridColumn: { start: 1, span: 2 },
		});
	});

	it("returns a style with no breakpoints as it is", () => {
		const plain: ResponsiveBoxStyle = { padding: 4 };
		expect(resolveBoxStyle(plain, 100)).toBe(plain);
	});

	it("lists the breakpoints a style uses, ascending", () => {
		expect(breakpointsOf(style)).toEqual([600, 900]);
		expect(breakpointsOf({ gap: 2 })).toEqual([]);
	});
});
