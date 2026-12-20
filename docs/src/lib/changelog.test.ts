import { describe, expect, it } from "vitest";
import { mergeChangelogs } from "./changelog";

const core = `# @sophistry/core

## [0.2.0](https://x/compare) (2026-12-20)


### Features

* **core:** one main entry ([#91](https://x/91)) ([cb3c277](https://x/c))

### ⚠ BREAKING CHANGES

* each package has one main entry.

## [0.1.0](https://x/compare) (2026-12-19)


### Miscellaneous Chores

* **core:** Synchronize sophistry versions
`;

const charts = `# @sophistry/charts

## [0.2.0](https://x/compare) (2026-12-20)


### Features

* **core:** one main entry ([#91](https://x/91)) ([cb3c277](https://x/c))
* **charts:** a waffle chart
  that wraps ([1234567](https://x/d))
`;

describe("mergeChangelogs", () => {
	const merged = mergeChangelogs([core, charts]);

	it("lists releases newest first, breaking changes before features", () => {
		expect(merged.indexOf("## 0.2.0 (2026-12-20)")).toBeLessThan(
			merged.indexOf("## 0.1.0"),
		);
		expect(merged.indexOf("### Breaking changes")).toBeLessThan(
			merged.indexOf("### Features"),
		);
	});

	it("keeps a change shared by several packages once, and joins wrapped lines", () => {
		expect(merged.match(/one main entry \(/g)).toHaveLength(1);
		expect(merged).toContain("- **charts:** a waffle chart that wraps");
	});

	it("drops release chores and says so for a version-only release", () => {
		expect(merged).not.toContain("Synchronize");
		expect(merged).toMatch(
			/## 0\.1\.0 \(2026-12-19\)\n\nA version-only release/,
		);
	});
});

describe("a change a later release repeats", () => {
	const later = `## [0.3.0](https://x/compare) (2026-12-21)

### Features

* **core:** one main entry ([#91](https://x/91)) ([cb3c277](https://x/c))
* **codegen:** something new ([abcdef1](https://x/e))
`;
	const merged = mergeChangelogs([core, later]);

	it("stays under the earliest release that lists it", () => {
		const v3 = merged.slice(
			merged.indexOf("## 0.3.0"),
			merged.indexOf("## 0.2.0"),
		);
		expect(v3).toContain("something new");
		expect(v3).not.toContain("one main entry");
		expect(merged.match(/one main entry \(/g)).toHaveLength(1);
	});
});

describe("the older entry style", () => {
	const old = `## 0.2.0

### Minor Changes

- [#5](https://x/pull/5) [\`2ee6b3b\`](https://x/c) Thanks [@someone](https://x/u)! - Boxes animate.

  They move to their new place.

### Patch Changes

- Updated dependencies [[\`2ee6b3b\`](https://x/c)]:
  - @sophistry/core@0.2.0
`;
	const merged = mergeChangelogs([old, old]);

	it("keeps the text with its pull request, once, and drops dependency bumps", () => {
		expect(merged).toContain(
			"### Features\n\n- Boxes animate. They move to their new place. ([#5](https://x/pull/5))",
		);
		expect(merged.match(/Boxes animate/g)).toHaveLength(1);
		expect(merged).not.toContain("Updated dependencies");
	});
});
