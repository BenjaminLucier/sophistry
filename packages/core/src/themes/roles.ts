/**
 * Colour roles: typed tokens naming a slot of the scene's current theme.
 *
 * A role is an object, never a string, so a typo (`roles.hilight`) is a
 * compile error and a role cannot be mistaken for a CSS colour name. Any
 * colour prop takes a {@link ColorSpec}: a plain colour (CSS string or
 * `Color`) or a role. A role is resolved against the theme the prop is
 * painted under, every time the style is built, so it follows a palette or
 * light/dark switch with no `derive` in between.
 *
 * Roles name the palette's built-in slots only; a palette can change a slot's
 * value (`definePalette`) but cannot add a slot.
 */

import { cssColor } from "../color/index.js";
import type { ColorInput } from "../color/types.js";
import type { Theme, ThemePalette } from "./types.js";

declare const roleBrand: unique symbol;

/**
 * The palette slots that hold one colour each.
 *
 * @category Theming
 */
export type ScalarRoleSlot =
	| "background"
	| "foreground"
	| "muted"
	| "accent"
	| "surface"
	| "grid"
	| "border"
	| "highlight"
	| "positive"
	| "negative"
	| "warning"
	| "info";

/**
 * Every slot a role can name: the {@link ScalarRoleSlot}s plus the indexed
 * `series` and `ramp` lists and the three `axes`.
 *
 * @category Theming
 */
export type RoleSlot = ScalarRoleSlot | "series" | "ramp" | "axes";

/**
 * A role naming one colour of the current theme. Made only by {@link roles}
 * (a role cannot be written as an object literal) and resolved by
 * {@link resolveColor}.
 *
 * @category Theming
 */
export type ColorRole = ScalarColorRole | IndexedColorRole | AxisColorRole;

/**
 * A role for a single-colour slot, such as `roles.highlight`.
 *
 * @category Theming
 */
export interface ScalarColorRole {
	readonly [roleBrand]: true;
	readonly slot: ScalarRoleSlot;
}

/**
 * A role for an entry of a list slot: `roles.series(2)`, `roles.ramp(0)`.
 * The index wraps around the list (see {@link roles}).
 *
 * @category Theming
 */
export interface IndexedColorRole {
	readonly [roleBrand]: true;
	readonly slot: "series" | "ramp";
	readonly index: number;
}

/**
 * A role for one of the three axis hues: `roles.axes.x`.
 *
 * @category Theming
 */
export interface AxisColorRole {
	readonly [roleBrand]: true;
	readonly slot: "axes";
	readonly axis: "x" | "y" | "z";
}

/**
 * What a colour prop takes: an arbitrary colour (a CSS string or a `Color`
 * such as `BLUE`) or a {@link ColorRole}.
 *
 * @category Theming
 */
export type ColorSpec = ColorInput | ColorRole;

/** Every role this module made; the only ones {@link isColorRole} accepts. */
const issued = new WeakSet<object>();

function issue<R extends ColorRole>(role: Omit<R, typeof roleBrand>): R {
	const frozen = Object.freeze(role) as unknown as R;
	issued.add(frozen);
	return frozen;
}

function scalar(slot: ScalarRoleSlot): ScalarColorRole {
	return issue<ScalarColorRole>({ slot });
}

const indexed = new Map<string, IndexedColorRole>();

function indexedRole(slot: "series" | "ramp", index: number): IndexedColorRole {
	if (!Number.isInteger(index)) {
		throw new RangeError(
			`roles.${slot}(${index}): the index must be an integer. Indices outside the list wrap around it.`,
		);
	}
	const key = `${slot}:${index}`;
	let role = indexed.get(key);
	if (!role) {
		role = issue<IndexedColorRole>({ slot, index });
		indexed.set(key, role);
	}
	return role;
}

/**
 * The colour roles. One property per scalar slot of a palette, `series(i)` and
 * `ramp(i)` for the lists, and `axes.x` / `axes.y` / `axes.z`.
 *
 * `series(i)` and `ramp(i)` wrap: an index past the end of the list returns
 * to its start (`series(6)` on a six-colour palette is `series(0)`), and a
 * negative index counts back from the end (`series(-1)` is the last colour).
 * A palette's lists always have at least one entry, so a role always
 * resolves. A non-integer index throws a `RangeError` when the role is made.
 *
 * @example
 * ```ts
 * import { circle, roles } from "@sophistry/core";
 *
 * circle.create({ radius: 1, fill: roles.series(2), stroke: roles.highlight });
 * ```
 *
 * @category Theming
 */
export const roles: {
	readonly background: ScalarColorRole;
	readonly foreground: ScalarColorRole;
	readonly muted: ScalarColorRole;
	readonly accent: ScalarColorRole;
	readonly surface: ScalarColorRole;
	readonly grid: ScalarColorRole;
	readonly border: ScalarColorRole;
	readonly highlight: ScalarColorRole;
	readonly positive: ScalarColorRole;
	readonly negative: ScalarColorRole;
	readonly warning: ScalarColorRole;
	readonly info: ScalarColorRole;
	/** The `index`th series colour, wrapping around the palette's list. */
	series(index: number): IndexedColorRole;
	/** The `index`th ramp colour, wrapping around the palette's list. */
	ramp(index: number): IndexedColorRole;
	readonly axes: {
		readonly x: AxisColorRole;
		readonly y: AxisColorRole;
		readonly z: AxisColorRole;
	};
} = Object.freeze({
	background: scalar("background"),
	foreground: scalar("foreground"),
	muted: scalar("muted"),
	accent: scalar("accent"),
	surface: scalar("surface"),
	grid: scalar("grid"),
	border: scalar("border"),
	highlight: scalar("highlight"),
	positive: scalar("positive"),
	negative: scalar("negative"),
	warning: scalar("warning"),
	info: scalar("info"),
	series: (index: number) => indexedRole("series", index),
	ramp: (index: number) => indexedRole("ramp", index),
	axes: Object.freeze({
		x: issue<AxisColorRole>({ slot: "axes", axis: "x" }),
		y: issue<AxisColorRole>({ slot: "axes", axis: "y" }),
		z: issue<AxisColorRole>({ slot: "axes", axis: "z" }),
	}),
});

/**
 * The names a role can be given as a string (`\textcolor{highlight}{x}` in a
 * formula): the scalar slots.
 *
 * @category Theming
 */
export const SCALAR_ROLE_SLOTS: readonly ScalarRoleSlot[] = Object.freeze([
	"background",
	"foreground",
	"muted",
	"accent",
	"surface",
	"grid",
	"border",
	"highlight",
	"positive",
	"negative",
	"warning",
	"info",
]);

/**
 * Whether a value is a role made by {@link roles}. Objects that merely look
 * like one are not.
 *
 * @param value - Anything.
 * @returns True for a {@link ColorRole}.
 *
 * @category Theming
 */
export function isColorRole(value: unknown): value is ColorRole {
	return typeof value === "object" && value !== null && issued.has(value);
}

/** `index` wrapped into `0..length-1`; negative counts from the end. */
export function wrapIndex(index: number, length: number): number {
	return ((index % length) + length) % length;
}

/**
 * A role's CSS colour in one palette.
 *
 * @param role - The role.
 * @param palette - A theme's resolved tokens.
 * @returns A CSS colour string.
 *
 * @category Theming
 */
export function resolveRole(role: ColorRole, palette: ThemePalette): string {
	switch (role.slot) {
		case "series":
		case "ramp": {
			const list = palette[role.slot];
			return list[wrapIndex(role.index, list.length)] as string;
		}
		case "axes":
			return palette.axes[role.axis];
		default:
			return palette[role.slot];
	}
}

/**
 * A {@link ColorSpec} as the CSS string Canvas2D wants: a role is looked up
 * in `theme`, any other colour is serialised as by `cssColor`.
 *
 * @param value - A colour or a role.
 * @param theme - The theme the colour is painted under.
 * @returns A CSS colour string.
 *
 * @category Theming
 */
export function resolveColor(value: ColorSpec, theme: Theme): string {
	return isColorRole(value)
		? resolveRole(value, theme.palette)
		: cssColor(value);
}
