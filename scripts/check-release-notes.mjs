// Fails when a release leaves a merged change out of its notes: release-please
// skips a commit whose message it cannot parse, and only its log says so.
//
//   node scripts/check-release-notes.mjs   # or: pnpm check:release-notes
//
// HEAD is the release: release-please's commit, or its merge into main. Every
// commit since a package's last release tag that touches the package and whose
// type gets a changelog line has to be linked in that package's CHANGELOG.md.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

/** The types release-please writes a line for, and a breaking change of any type. */
const NOTED =
	/^(?:(?:feat|feature|fix|perf|deps|revert)(?:\([^)]*\))?|[a-z]+(?:\([^)]*\))?!):/i;

const { packages } = JSON.parse(
	readFileSync("release-please-config.json", "utf8"),
);
const released = JSON.parse(
	git("show", "HEAD^1:.release-please-manifest.json"),
);

const missing = [];
let noted = 0;
for (const [path, { component }] of Object.entries(packages)) {
	const version = released[path];
	if (version === undefined) {
		console.log(`check-release-notes: ${path} has no release yet; skipped`);
		continue;
	}
	const tag = `${component}-v${version}`;
	if (!git("tag", "--list", tag)) {
		console.error(`check-release-notes: no tag ${tag}; fetch the tags`);
		process.exit(1);
	}
	const notes = readFileSync(`${path}/CHANGELOG.md`, "utf8");
	const log = git("log", "--format=%H %s", `${tag}..HEAD^1`, "--", path);
	for (const line of log.split("\n").filter(Boolean)) {
		const sha = line.slice(0, line.indexOf(" "));
		const subject = line.slice(sha.length + 1);
		if (!NOTED.test(subject)) continue;
		if (notes.includes(`/commit/${sha}`)) noted++;
		else missing.push(`${path}/CHANGELOG.md: ${subject}`);
	}
}

if (missing.length > 0) {
	console.error("check-release-notes: merged changes missing from the notes:");
	for (const line of missing) console.error(`  - ${line}`);
	console.error(`
Add this to the description of each merged pull request named above, then run
the Release workflow's release-please job on main again:

BEGIN_COMMIT_OVERRIDE
the title, and a body without angle brackets
END_COMMIT_OVERRIDE`);
	process.exit(1);
}
console.log(`check-release-notes: all ${noted} changelog entries are there`);
