/**
 * The design system as data, read from the docs' own tokens file, so the design page shows the
 * values the site paints with and its contrast ratios are computed, not copied.
 */
import tokens from "../styles/tokens.css?raw";

export type Mode = "dark" | "light";

function declarations(selector: string): Record<string, string> {
	const start = tokens.indexOf(`${selector} {`);
	if (start < 0) throw new Error(`tokens.css has no block for ${selector}`);
	const body = tokens.slice(start, tokens.indexOf("}", start));
	const vars: Record<string, string> = {};
	for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
		vars[m[1] ?? ""] = (m[2] ?? "").replace(/\s+/g, " ").trim();
	}
	return vars;
}

/** Each mode's colour roles, `page` → `#1e1e2e`. */
export const MODES: Record<Mode, Record<string, string>> = {
	dark: declarations('[data-mode="dark"]'),
	light: declarations('[data-mode="light"]'),
};

/** The tokens both modes share: type steps, space, widths, radii, motion. */
export const SCALE = declarations(":root");

export const MODE_NAMES: Record<Mode, string> = {
	dark: "Mocha",
	light: "Latte",
};

export interface Role {
	name: string;
	use: string;
}

export const COLOUR_GROUPS: { title: string; roles: Role[] }[] = [
	{
		title: "Surfaces",
		roles: [
			{
				name: "page",
				use: "The page and every stage. A canvas sits on it with no frame.",
			},
			{
				name: "sunken",
				use: "Wells set into the page: inline code, title bars, card feet, fields.",
			},
			{ name: "raised", use: "What floats: dialogs, menus, toasts." },
		],
	},
	{
		title: "Ink",
		roles: [
			{ name: "ink-strong", use: "Headings and strong text." },
			{ name: "ink", use: "Body text." },
			{ name: "ink-soft", use: "Secondary text: leads, captions, labels." },
			{
				name: "ink-faint",
				use: "Marks only, such as list bullets. Never text.",
			},
		],
	},
	{
		title: "Lines",
		roles: [
			{ name: "rule", use: "Separates. Decorative." },
			{
				name: "rule-strong",
				use: "Frames dialogs and table heads; chips at rest.",
			},
			{
				name: "control-border",
				use: "The 3:1 edge that says “this is a control”.",
			},
		],
	},
	{
		title: "Brand",
		roles: [
			{
				name: "primary",
				use: "The one hue with a job: links, the primary button, the current section, pressed chips, slider thumbs.",
			},
			{ name: "primary-hover", use: "A primary button under the pointer." },
			{ name: "on-primary", use: "Text and icons on primary." },
			{ name: "primary-wash", use: "Selections and pressed chips." },
			{ name: "focus", use: "The keyboard focus ring: 2px, 2px out." },
			{ name: "mark", use: "The logo only." },
		],
	},
	{
		title: "Status",
		roles: [
			{
				name: "danger",
				use: "Destructive actions and errors, always with a word or an icon.",
			},
			{ name: "success", use: "Done, copied, passed." },
			{ name: "warning", use: "Needs attention." },
			{ name: "info", use: "A note." },
		],
	},
];

function luminance(hex: string): number {
	const n = Number.parseInt(hex.slice(1), 16);
	const channel = (c: number) => {
		const s = c / 255;
		return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	};
	return (
		0.2126 * channel((n >> 16) & 255) +
		0.7152 * channel((n >> 8) & 255) +
		0.0722 * channel(n & 255)
	);
}

/** WCAG 2.x contrast ratio of two `#rrggbb` colours. */
export function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

/** The pairs the design promises, with the ratio each needs. */
export const PAIRS: { fg: string; bg: string; needs: number }[] = [
	{ fg: "ink", bg: "page", needs: 4.5 },
	{ fg: "ink-strong", bg: "page", needs: 4.5 },
	{ fg: "ink-soft", bg: "page", needs: 4.5 },
	{ fg: "ink-soft", bg: "sunken", needs: 4.5 },
	{ fg: "ink-soft", bg: "raised", needs: 4.5 },
	{ fg: "primary", bg: "page", needs: 4.5 },
	{ fg: "on-primary", bg: "primary", needs: 4.5 },
	{ fg: "success", bg: "sunken", needs: 4.5 },
	{ fg: "danger", bg: "page", needs: 4.5 },
	{ fg: "control-border", bg: "page", needs: 3 },
	{ fg: "control-border", bg: "raised", needs: 3 },
	{ fg: "focus", bg: "page", needs: 3 },
];

export const TYPE_STYLES: {
	name: string;
	family: "prose" | "ui" | "mono";
	size: string;
	weight: number;
	leading: number;
	tracking?: string;
	sample: string;
	use: string;
}[] = [
	{
		name: "Display",
		family: "prose",
		size: "3.4rem",
		weight: 600,
		leading: 1.05,
		tracking: "-0.028em",
		sample: "Every piece, running",
		use: "Page titles",
	},
	{
		name: "Heading 2",
		family: "prose",
		size: "1.758rem",
		weight: 600,
		leading: 1.2,
		tracking: "-0.012em",
		sample: "Scrub to any frame",
		use: "Sections",
	},
	{
		name: "Heading 3",
		family: "prose",
		size: "1.40625rem",
		weight: 600,
		leading: 1.2,
		tracking: "-0.012em",
		sample: "Tracks and derive",
		use: "Subsections",
	},
	{
		name: "Lead",
		family: "prose",
		size: "1.40625rem",
		weight: 400,
		leading: 1.45,
		sample: "Working examples to read, run and copy.",
		use: "The sentence under a title",
	},
	{
		name: "Reading",
		family: "prose",
		size: "1.125rem",
		weight: 400,
		leading: 1.68,
		sample:
			"A scene is a tree of shapes whose properties are tracks: values over time.",
		use: "Prose, at a 40rem measure",
	},
	{
		name: "Button",
		family: "ui",
		size: "0.95rem",
		weight: 600,
		leading: 1,
		sample: "Take a tour",
		use: "Buttons and controls",
	},
	{
		name: "Interface",
		family: "ui",
		size: "0.95rem",
		weight: 400,
		leading: 1.5,
		sample: "Calculus, beginner",
		use: "Labels, tables, navigation",
	},
	{
		name: "Caption",
		family: "ui",
		size: "0.75rem",
		weight: 500,
		leading: 1.3,
		sample: "86 charts in 8 groups",
		use: "Small print",
	},
	{
		name: "Code",
		family: "mono",
		size: "0.875rem",
		weight: 400,
		leading: 1.6,
		sample: "scene.seek(2.5)",
		use: "Code, file names, live readouts",
	},
];

export const FAMILY_NAMES = {
	prose: "Source Serif 4",
	ui: "Hanken Grotesk",
	mono: "JetBrains Mono",
} as const;
