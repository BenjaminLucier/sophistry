/**
 * Theme roles inside a formula: `\textcolor{highlight}{x}` colours `x` with
 * the scene theme's `highlight`.
 *
 * KaTeX lays a formula out in a hidden DOM host, where a role name means
 * nothing, and the typeset outline is cached per formula, so it cannot know
 * the theme. A role name is therefore swapped for a reserved sentinel colour
 * before KaTeX sees it, the sentinel is read back from each measured glyph,
 * and each part carries the role (not a colour), so the theme resolves it
 * when the part is painted and a theme switch recolours it without
 * typesetting again.
 *
 * A name that is not a role (`red`, `#ff8800`, anything KaTeX understands)
 * is left alone and handled by KaTeX as usual.
 */

import type { ColorRole, ScalarRoleSlot } from "../themes/roles.js";
import { roles, SCALAR_ROLE_SLOTS } from "../themes/roles.js";

/** Sentinel red channel. Together with a green of 80 or 81 it marks a role. */
const MARK_RED = 250;
/** Green channel of a scalar slot's sentinel; blue is the slot's index. */
const SCALAR_GREEN = 80;
/** Green channel of a series sentinel; blue is the series index. */
const SERIES_GREEN = 81;
/** The highest series index a formula can name. */
export const MAX_FORMULA_SERIES_INDEX = 255;

const SERIES_NAME = /^series(\d+)$/;

function hex(channel: number): string {
	return channel.toString(16).padStart(2, "0");
}

function sentinel(green: number, blue: number): string {
	return `#${hex(MARK_RED)}${hex(green)}${hex(blue)}`;
}

/** The sentinel colour for a role name, or undefined for a name that is not a role. */
function sentinelFor(name: string): string | undefined {
	const slot = SCALAR_ROLE_SLOTS.indexOf(name as ScalarRoleSlot);
	if (slot >= 0) return sentinel(SCALAR_GREEN, slot);
	const series = SERIES_NAME.exec(name);
	if (series) {
		const index = Number(series[1]);
		if (index <= MAX_FORMULA_SERIES_INDEX) return sentinel(SERIES_GREEN, index);
	}
	return undefined;
}

const COLOR_COMMAND =
	/\\(textcolor|color)(\s*)\{\s*([A-Za-z][A-Za-z0-9]*)\s*\}/g;

/**
 * The role names a formula may use: the palette's single-colour slots
 * (`highlight`, `accent`, `muted`, ...) and `series0`, `series1`, ... for
 * the series colours (wrapping, like `roles.series`).
 *
 * @param tex - TeX source.
 * @returns The source with each `\textcolor{<role>}` / `\color{<role>}` given a sentinel colour; other colour names are untouched.
 *
 * @category Components
 */
export function rewriteRoleColors(tex: string): string {
	return tex.replace(
		COLOR_COMMAND,
		(whole, command: string, space: string, name: string) => {
			const color = sentinelFor(name);
			return color === undefined ? whole : `\\${command}${space}{${color}}`;
		},
	);
}

/** The channels of a computed `rgb()` / `rgba()` colour, or null for anything else. */
function channelsOf(css: string): [number, number, number] | null {
	const text = css.trim();
	const open = text.startsWith("rgba(") ? 5 : text.startsWith("rgb(") ? 4 : -1;
	if (open < 0 || !text.endsWith(")")) return null;
	// Linear in the input: split on runs of separators, no backtracking.
	const fields = text
		.slice(open, -1)
		.split(/[\s,/]+/)
		.filter((field) => field !== "");
	if (fields.length < 3) return null;
	const channels = fields
		.slice(0, 3)
		.map((field) => (/^\d+$/.test(field) ? Number(field) : Number.NaN));
	if (channels.some(Number.isNaN)) return null;
	return [channels[0] as number, channels[1] as number, channels[2] as number];
}

/**
 * What a measured part's CSS colour means: the role a sentinel stands for, or
 * the colour itself for anything KaTeX painted.
 *
 * @param css - A computed CSS colour read from the formula's DOM.
 * @returns A role, a CSS colour string, or undefined when there is none.
 *
 * @category Components
 */
export function partColorOf(
	css: string | undefined,
): string | ColorRole | undefined {
	if (css === undefined) return undefined;
	const channels = channelsOf(css);
	if (channels && channels[0] === MARK_RED) {
		const [, green, blue] = channels;
		if (green === SCALAR_GREEN) {
			const slot = SCALAR_ROLE_SLOTS[blue];
			if (slot) return roles[slot];
		}
		if (green === SERIES_GREEN) return roles.series(blue);
	}
	return css;
}
