/**
 * The site's changelog, built from each package's CHANGELOG.md (written by release-please) at
 * build time. The packages share one version, so their notes merge into one list per release.
 */

/** Section headings in the order a reader needs them. Others follow in file order. */
const SECTION_ORDER = [
	"⚠ BREAKING CHANGES",
	"Features",
	"Bug Fixes",
	"Performance Improvements",
];
/** Sections that only record the release machinery. */
const SKIPPED_SECTIONS = new Set(["Miscellaneous Chores", "Dependencies"]);

interface Release {
	version: string;
	date: string;
	sections: Map<string, string[]>;
}

const RELEASE =
	/^## \[?(\d+\.\d+\.\d+)\]?(?:\([^)]*\))?(?: \((\d{4}-\d{2}-\d{2})\))?/;
const SECTION = /^### (.+)$/;
const COMMIT = /\(\[([0-9a-f]{7,})\]\(/;
/** An older entry style: "[#5](pr) [`2ee6b3b`](commit) Thanks [@name](profile)! - text". */
const THANKS =
	/^\[#(\d+)\]\(([^)]+)\) \[`[0-9a-f]+`\]\([^)]+\) Thanks \[@[^\]]+\]\([^)]+\)! - ([\s\S]*)$/;
/** That style's section names, as the ones above. */
const SECTION_ALIASES: Record<string, string> = {
	"Major Changes": "⚠ BREAKING CHANGES",
	"Minor Changes": "Features",
	"Patch Changes": "Bug Fixes",
};

/** A bullet's text and the key that matches it across packages; null drops it. */
function entry(raw: string): { text: string; key: string } | null {
	if (raw.startsWith("Updated dependencies")) return null;
	const thanks = raw.match(THANKS);
	if (thanks?.[3]) {
		const text = thanks[3].trim();
		return { text: `${text} ([#${thanks[1]}](${thanks[2]}))`, key: text };
	}
	return { text: raw, key: raw.match(COMMIT)?.[1] ?? raw };
}

function compareVersions(a: string, b: string): number {
	const pa = a.split(".").map(Number);
	const pb = b.split(".").map(Number);
	for (let i = 0; i < 3; i++) {
		const d = (pb[i] ?? 0) - (pa[i] ?? 0);
		if (d !== 0) return d;
	}
	return 0;
}

/**
 * Merges the packages' changelogs into one Markdown document, newest release first. A change
 * listed by several packages appears once, under the earliest release that lists it (matched by
 * its commit, or by its text when it names none).
 */
export function mergeChangelogs(files: readonly string[]): string {
	const releases = new Map<string, Release>();
	const items: {
		version: string;
		section: string;
		text: string;
		key: string;
	}[] = [];

	for (const file of files) {
		let version: string | undefined;
		let section: string | undefined;
		let bullet: string[] | undefined;
		const flush = () => {
			if (!version || !section || !bullet) return;
			const found = entry(bullet.join(" ").trim());
			bullet = undefined;
			if (found) items.push({ version, section, ...found });
		};
		for (const line of file.split("\n")) {
			const r = line.match(RELEASE);
			if (r?.[1]) {
				flush();
				version = r[1];
				if (!releases.has(version)) {
					releases.set(version, {
						version,
						date: r[2] ?? "",
						sections: new Map(),
					});
				}
				section = undefined;
				continue;
			}
			const s = line.match(SECTION);
			if (s?.[1]) {
				flush();
				const name = SECTION_ALIASES[s[1]] ?? s[1];
				section = SKIPPED_SECTIONS.has(name) ? undefined : name;
				continue;
			}
			if (!section) continue;
			if (line.startsWith("* ") || line.startsWith("- ")) {
				flush();
				bullet = [line.slice(2)];
			} else if (bullet && line.trim() !== "") {
				bullet.push(line.trim());
			}
		}
		flush();
	}

	const earliest = new Map<string, string>();
	for (const item of items) {
		const seen = earliest.get(item.key);
		if (!seen || compareVersions(item.version, seen) > 0)
			earliest.set(item.key, item.version);
	}
	const placed = new Set<string>();
	for (const item of items) {
		const id = `${item.section}:${item.key}`;
		if (earliest.get(item.key) !== item.version || placed.has(id)) continue;
		placed.add(id);
		const release = releases.get(item.version);
		const list = release?.sections.get(item.section) ?? [];
		list.push(item.text);
		release?.sections.set(item.section, list);
	}

	const out: string[] = [];
	for (const release of [...releases.values()].sort((a, b) =>
		compareVersions(a.version, b.version),
	)) {
		out.push(
			`## ${release.version}${release.date ? ` (${release.date})` : ""}`,
			"",
		);
		const names = [...release.sections.keys()].sort((a, b) => {
			const ia = SECTION_ORDER.indexOf(a);
			const ib = SECTION_ORDER.indexOf(b);
			return (
				(ia === -1 ? SECTION_ORDER.length : ia) -
				(ib === -1 ? SECTION_ORDER.length : ib)
			);
		});
		if (names.length === 0) {
			out.push(
				"A version-only release: every package moved to this version together.",
				"",
			);
			continue;
		}
		for (const name of names) {
			out.push(
				`### ${name === "⚠ BREAKING CHANGES" ? "Breaking changes" : name}`,
				"",
			);
			for (const item of release.sections.get(name) ?? [])
				out.push(`- ${item}`);
			out.push("");
		}
	}
	return out.join("\n");
}
