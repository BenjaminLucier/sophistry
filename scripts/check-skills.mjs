// Fails when a skills/<name>/SKILL.md has frontmatter that `npx skills add` skips.
//
//   node scripts/check-skills.mjs   # or: pnpm check:skills
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const skills = fileURLToPath(new URL("../skills", import.meta.url));
const problems = [];
const names = readdirSync(skills, { withFileTypes: true })
	.filter((entry) => entry.isDirectory())
	.map((entry) => entry.name);
if (names.length === 0) problems.push("skills/ holds no skill");

for (const name of names) {
	const file = `skills/${name}/SKILL.md`;
	const path = join(skills, name, "SKILL.md");
	if (!existsSync(path)) {
		problems.push(`${file} is missing`);
		continue;
	}
	const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(
		readFileSync(path, "utf8"),
	)?.[1];
	if (front === undefined) {
		problems.push(`${file} has no frontmatter`);
		continue;
	}
	try {
		const data = parse(front);
		if (data?.name !== name) {
			problems.push(`${file}: name must be "${name}", the folder's name`);
		}
		if (typeof data?.description !== "string" || !data.description.trim()) {
			problems.push(`${file}: description must be a non-empty string`);
		}
	} catch (error) {
		problems.push(
			`${file}: invalid YAML (quote a value that contains ": "): ${error.message}`,
		);
	}
}

if (problems.length > 0) {
	console.error("check-skills: `npx skills add` needs valid frontmatter:");
	for (const problem of problems) console.error(`  - ${problem}`);
	process.exit(1);
}
console.log(`check-skills: ${names.length} skill(s) valid`);
