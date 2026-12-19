/**
 * Roles inside a formula: `\textcolor{<role>}` is swapped for a sentinel
 * colour before KaTeX sees it and read back as the role; other colour names
 * are left to KaTeX.
 */

import { describe, expect, it } from "vitest";
import { roles, SCALAR_ROLE_SLOTS } from "../themes/roles.js";
import { placeOutline } from "./latex.js";
import { partColorOf, rewriteRoleColors } from "./role-colors.js";

/** The sentinel a slot is rewritten to, read back the way the DOM reports it. */
function readBack(tex: string): string {
	const match = /\\(?:textcolor|color)\s*\{#([0-9a-f]{6})\}/.exec(tex);
	const hex = match?.[1] ?? "";
	const channel = (at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
	return `rgb(${channel(0)}, ${channel(2)}, ${channel(4)})`;
}

describe("rewriteRoleColors", () => {
	it("rewrites every scalar slot name, and reads back as that role", () => {
		for (const slot of SCALAR_ROLE_SLOTS) {
			const tex = rewriteRoleColors(`\\textcolor{${slot}}{x}`);
			expect(tex, slot).toMatch(/^\\textcolor\{#[0-9a-f]{6}\}\{x\}$/);
			expect(partColorOf(readBack(tex)), slot).toBe(roles[slot]);
		}
	});

	it("rewrites series names, reading back the index", () => {
		const tex = rewriteRoleColors("\\textcolor{series3}{x}");
		expect(partColorOf(readBack(tex))).toBe(roles.series(3));
		expect(partColorOf(readBack(rewriteRoleColors("\\color{series0}x")))).toBe(
			roles.series(0),
		);
	});

	it("leaves names that are not roles to KaTeX", () => {
		for (const tex of [
			"\\textcolor{red}{x}",
			"\\textcolor{#ff8800}{x}",
			"\\textcolor{hilight}{x}",
			"\\textcolor{series}{x}",
			"\\textcolor{series256}{x}",
			"\\textcolor{axes}{x}",
			"x + y",
		]) {
			expect(rewriteRoleColors(tex), tex).toBe(tex);
		}
	});

	it("handles several, nested and \\color forms in one formula", () => {
		const tex = rewriteRoleColors(
			"\\textcolor{highlight}{a + \\textcolor{muted}{b}} + {\\color{positive} c} + \\textcolor{red}{d}",
		);
		expect(tex).not.toContain("highlight");
		expect(tex).not.toContain("muted");
		expect(tex).not.toContain("positive");
		expect(tex).toContain("\\textcolor{red}{d}");
		expect(tex.match(/#fa50[0-9a-f]{2}/g)).toHaveLength(3);
	});

	it("tolerates spaces around the name", () => {
		expect(rewriteRoleColors("\\textcolor { highlight }{x}")).toMatch(
			/^\\textcolor \{#fa50[0-9a-f]{2}\}\{x\}$/,
		);
	});
});

describe("partColorOf", () => {
	it("keeps a colour KaTeX painted", () => {
		expect(partColorOf("rgb(255, 0, 0)")).toBe("rgb(255, 0, 0)");
		expect(partColorOf(undefined)).toBeUndefined();
	});

	it("reads rgba and slash forms of a sentinel", () => {
		expect(partColorOf("rgba(250, 80, 7, 1)")).toBe(roles.highlight);
		expect(partColorOf("rgb(250 80 7 / 1)")).toBe(roles.highlight);
	});

	it("reads a hostile, very long input quickly", () => {
		const started = performance.now();
		expect(partColorOf(`rgb(1${" ".repeat(50000)}) `)).toBe(
			`rgb(1${" ".repeat(50000)}) `,
		);
		expect(partColorOf(`rgb(${"1 ".repeat(30000)}x)`)).toBeDefined();
		expect(performance.now() - started).toBeLessThan(500);
	});

	it("an unused sentinel slot is just a colour", () => {
		expect(partColorOf("rgb(250, 80, 200)")).toBe("rgb(250, 80, 200)");
	});
});

describe("placeOutline", () => {
	it("carries a part's role or colour onto the placed part", () => {
		const unit = [
			{ x: 0, y: 0 },
			{ x: 1, y: 0 },
			{ x: 1, y: 1 },
		];
		const part = (color?: string) => ({
			kind: "glyph" as const,
			polylines: [unit],
			box: { minX: 0, minY: 0, maxX: 1, maxY: 1 },
			color,
		});
		const placed = placeOutline(
			{
				parts: [part(), part("rgb(1, 2, 3)"), part("rgb(250, 80, 7)")],
				width: 3,
				height: 1,
			},
			1,
		);
		expect(placed.parts.map((p) => p.color)).toEqual([
			undefined,
			"rgb(1, 2, 3)",
			roles.highlight,
		]);
	});
});
