// @vitest-environment node

/**
 * Server rendering of the package as npm ships it: compiled for the browser,
 * then loaded by plain Node, where Solid resolves to its server build. The
 * same app then hydrates that HTML in a fresh process with a DOM.
 */

import { spawnSync } from "node:child_process";
import { join } from "node:path";
import solid from "@solidjs/vite-plugin";
import { build } from "vite";
import { beforeAll, describe, expect, it } from "vitest";

const directory = join(import.meta.dirname, "..");
const APP = "virtual:app.js";

const app = `
import { createComponent, createSignal } from "solid-js";
import { dynamic } from "@solidjs/web";
import { Circle, Stage, useTheme } from ${JSON.stringify(join(import.meta.dirname, "index.ts"))};
const paragraph = dynamic(() => "p", { static: true });
const [count, setCount] = createSignal(1);
export const increment = () => setCount((value) => value + 1);
const themed = () => {
	const theme = useTheme();
	return paragraph({ get title() { return theme().mode; } });
};
export const App = () => [
	createComponent(themed, {}),
	createComponent(Stage, {
		class: "figure",
		get children() { return createComponent(Circle, { radius: 1 }); },
	}),
	paragraph({ get title() { return "count " + count(); } }),
];
`;

const server = `
const { renderToString } = await import("@solidjs/web");
process.stdout.write(renderToString(App));
`;

/** A light page. Runs before the bundle: core looks for a DOM at import. */
const page = `
const { Window } = await import("happy-dom");
const window = new Window();
const context = new Proxy({}, {
	get: (target, key) => key in target ? target[key] : () => ({ width: 1 }),
	set: (target, key, value) => { target[key] = value; return true; },
});
window.HTMLCanvasElement.prototype.getContext = () => context;
window._$HY = { events: [], completed: new WeakSet(), r: {}, fe() {} };
for (const key of ["document", "Element", "HTMLElement", "Node", "MutationObserver", "ResizeObserver", "IntersectionObserver", "_$HY"])
	globalThis[key] = window[key];
globalThis.window = window;
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.document.documentElement.dataset.mode = "light";
`;

const client = `
const { hydrate } = await import("@solidjs/web");
const { flush } = await import("solid-js");
const { body } = document;
body.innerHTML = process.env.HTML;
const sent = [...body.querySelectorAll("p")];
hydrate(App, body);
increment();
flush();
await new Promise((settled) => setTimeout(settled));
process.stdout.write(JSON.stringify({
	canvases: body.querySelectorAll(".figure canvas").length,
	kept: [...body.querySelectorAll("p")].every((node, i) => node === sent[i]),
	titles: sent.map((node) => node.getAttribute("title")),
}));
process.exit(0);
`;

let bundle: string;

beforeAll(async () => {
	const result = await build({
		root: directory,
		configFile: false,
		logLevel: "silent",
		plugins: [
			solid(),
			{
				name: "app",
				resolveId: (id) => (id === APP ? `\0${APP}` : undefined),
				load: (id) => (id === `\0${APP}` ? app : undefined),
			},
		],
		build: {
			write: false,
			minify: false,
			rollupOptions: {
				input: APP,
				preserveEntrySignatures: "strict",
				external: [/^solid-js/, /^@solidjs\/web/],
			},
		},
	});
	const outputs = Array.isArray(result) ? result : [result];
	bundle = outputs
		.flatMap((output) => ("output" in output ? output.output : []))
		.flatMap((file) => (file.type === "chunk" ? [file.code] : []))
		.join("\n");
}, 30_000);

function run(script: string, setup = "", html = ""): string {
	const child = spawnSync(
		process.execPath,
		[...(setup ? ["--conditions=browser"] : []), "--input-type=module"],
		{
			cwd: directory,
			input: `{${setup}}\n${bundle}\n{${script}}`,
			encoding: "utf8",
			env: { ...process.env, NODE_OPTIONS: "", HTML: html },
		},
	);
	expect(child.stderr).toBe("");
	return child.stdout;
}

describe("the published build on a server", () => {
	it("renders the empty box of a stage", () => {
		expect(run(server)).toMatch(/<div[^>]* class="figure"[^>]*><\/div>/);
	});

	it("hydrates a stage and the elements after it", () => {
		const html = run(server);
		expect(JSON.parse(run(client, page, html))).toEqual({
			canvases: 1,
			kept: true,
			titles: ["light", "count 2"],
		});
	});
});
