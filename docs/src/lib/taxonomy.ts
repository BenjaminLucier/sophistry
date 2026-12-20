/**
 * The atlas's two axes. A capability's `hue` names a Catppuccin swatch: the atlas filters, the
 * entry pages and the tour cards use it to mark what kind of thing a piece shows.
 */
export const CAPABILITIES = [
	{ id: "shapes", label: "Shapes and style", hue: "mauve" },
	{ id: "motion", label: "Motion", hue: "peach" },
	{ id: "maths", label: "Maths and formulas", hue: "green" },
	{ id: "charts", label: "Charts and plots", hue: "blue" },
	{ id: "interaction", label: "Interaction", hue: "pink" },
	{ id: "3d", label: "3D", hue: "sky" },
	{ id: "layout", label: "Layout", hue: "yellow" },
] as const;

export const LEVELS = [
	{ id: "first-steps", label: "First steps" },
	{ id: "building", label: "Building" },
	{ id: "showpiece", label: "Showpiece" },
] as const;

export type CapabilityId = (typeof CAPABILITIES)[number]["id"];
export type LevelId = (typeof LEVELS)[number]["id"];

export const CAPABILITY_IDS = CAPABILITIES.map((c) => c.id) as [
	CapabilityId,
	...CapabilityId[],
];
export const LEVEL_IDS = LEVELS.map((l) => l.id) as [LevelId, ...LevelId[]];

export function capability(id: CapabilityId) {
	return CAPABILITIES.find((c) => c.id === id) as (typeof CAPABILITIES)[number];
}

export function level(id: LevelId) {
	return LEVELS.find((l) => l.id === id) as (typeof LEVELS)[number];
}
