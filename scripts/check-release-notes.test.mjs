import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(
	new URL("./check-release-notes.mjs", import.meta.url),
);

/** Git without the user's settings, such as signing. */
const env = {
	...process.env,
	GIT_CONFIG_GLOBAL: "/dev/null",
	GIT_CONFIG_NOSYSTEM: "1",
	GIT_AUTHOR_NAME: "test",
	GIT_AUTHOR_EMAIL: "test@example.com",
	GIT_COMMITTER_NAME: "test",
	GIT_COMMITTER_EMAIL: "test@example.com",
};

let repo;
const git = (...args) =>
	execFileSync("git", args, { cwd: repo, env, encoding: "utf8" }).trim();

function commit(message, files) {
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(repo, path)), { recursive: true });
		writeFileSync(join(repo, path), text);
	}
	git("add", "-A");
	git("commit", "-qm", message);
	return git("rev-parse", "HEAD");
}

const manifest = (version) =>
	JSON.stringify({ "packages/a": version, "packages/b": version });
const entry = (sha) => `* a fix ([${sha.slice(0, 7)}](x/commit/${sha}))\n`;

/** The release commit, with each package's notes. */
const release = (a, b) =>
	commit("chore: release main", {
		".release-please-manifest.json": manifest("0.2.0"),
		"packages/a/CHANGELOG.md": `# a\n${a}`,
		"packages/b/CHANGELOG.md": `# b\n${b}`,
	});

function check() {
	const { status, stdout, stderr } = spawnSync(process.execPath, [script], {
		cwd: repo,
		env,
		encoding: "utf8",
	});
	return { status, output: stdout + stderr };
}

beforeEach(() => {
	repo = mkdtempSync(join(tmpdir(), "release-notes-"));
	git("init", "-q", "-b", "main");
	commit("fix: before the last release", {
		".release-please-manifest.json": manifest("0.1.0"),
		"release-please-config.json": JSON.stringify({
			packages: {
				"packages/a": { component: "a" },
				"packages/b": { component: "b" },
			},
		}),
		"packages/a/x": "0",
		"packages/b/x": "0",
	});
	git("tag", "a-v0.1.0");
	git("tag", "b-v0.1.0");
});
afterEach(() => rmSync(repo, { recursive: true }));

test("passes when every fix is in its package's notes", () => {
	const sha = commit("fix(a): one (#1)", { "packages/a/x": "1" });
	release(entry(sha), "");
	assert.equal(check().status, 0);
});

test("fails and names a fix that the notes leave out", () => {
	const kept = commit("fix(a): one (#1)", { "packages/a/x": "1" });
	commit("perf(a): two (#2)", { "packages/a/x": "2" });
	release(entry(kept), "");
	const { status, output } = check();
	assert.equal(status, 1);
	assert.match(output, /packages\/a.*perf\(a\): two \(#2\)/);
	assert.doesNotMatch(output, /one \(#1\)/);
});

test("fails when a fix to two packages is in the notes of one", () => {
	const sha = commit("fix: both (#1)", {
		"packages/a/x": "1",
		"packages/b/x": "1",
	});
	release(entry(sha), "");
	const { status, output } = check();
	assert.equal(status, 1);
	assert.match(output, /packages\/b.*both/);
	assert.doesNotMatch(output, /packages\/a/);
});

test("wants a breaking change of any type", () => {
	commit("refactor(a)!: rename (#1)", { "packages/a/x": "1" });
	release("", "");
	assert.equal(check().status, 1);
});

test("ignores types without notes and changes outside the packages", () => {
	commit("test(a): more (#1)", { "packages/a/x": "1" });
	commit("fix(docs): a page (#2)", { "docs/page": "1" });
	release("", "");
	assert.equal(check().status, 0);
});

test("checks the merge of the release branch into a newer main", () => {
	git("switch", "-qc", "release");
	release("", "");
	git("switch", "-q", "main");
	commit("fix(a): late (#3)", { "packages/a/x": "3" });
	git("merge", "-q", "--no-ff", "-m", "merge", "release");
	const { status, output } = check();
	assert.equal(status, 1);
	assert.match(output, /late/);
});

test("fails when the last release's tag is missing", () => {
	release("", "");
	git("tag", "-d", "a-v0.1.0");
	const { status, output } = check();
	assert.equal(status, 1);
	assert.match(output, /a-v0\.1\.0/);
});
