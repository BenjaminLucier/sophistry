import MiniSearch from "minisearch";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SEARCH_OPTIONS } from "../../lib/search-options";

const search = new MiniSearch(SEARCH_OPTIONS);
search.addAll(
	Array.from({ length: 4 }, (_, i) => ({
		id: `/circle-${i}/`,
		title: `Circle ${i}`,
		section: "Gallery",
		summary: "A circle",
		text: "circle",
	})),
);
const INDEX = JSON.stringify(search);
const ok = () => new Response(INDEX);

let dispose: () => void;
let host: HTMLElement;

/** Mounts the search with an index module that has loaded nothing yet. */
async function mount(fetchIndex: () => Promise<Response>) {
	vi.stubGlobal("fetch", vi.fn(fetchIndex));
	// A fresh module has a fresh index, and needs the Solid it was loaded with.
	const { render } = await import("@solidjs/web");
	const { Search } = await import("./Search.tsx");
	dispose = render(() => <Search />, host);
	await settle();
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const openDialog = async () => {
	host.querySelector<HTMLButtonElement>(".search-open")?.click();
	await settle();
};
const input = () => host.querySelector("input") as HTMLInputElement;
const type = async (text: string) => {
	input().value = text;
	input().dispatchEvent(new Event("input", { bubbles: true }));
	await settle();
};
const options = () => [...host.querySelectorAll("[role=option]")];
const status = () => host.querySelector("[role=status]")?.textContent;

beforeEach(() => {
	vi.resetModules();
	host = document.body.appendChild(document.createElement("div"));
});
afterEach(() => {
	dispose();
	host.remove();
	vi.unstubAllGlobals();
});

test("the arrow keys keep the active result in view", async () => {
	await mount(async () => ok());
	await openDialog();
	await type("circle");
	expect(options()).toHaveLength(4);
	const scrolled: string[] = [];
	for (const option of options())
		option.scrollIntoView = () => void scrolled.push(option.id);
	input().dispatchEvent(
		new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
	);
	await settle();
	expect(options()[1]?.getAttribute("aria-selected")).toBe("true");
	expect(scrolled).toEqual([options()[1]?.id]);
});

test("nothing is called missing before the index has loaded", async () => {
	let load = (_: Response) => {};
	await mount(() => new Promise((resolve) => (load = resolve)));
	await openDialog();
	await type("zebra");
	expect(status()).toBe("");
	load(ok());
	await settle();
	expect(status()).toContain("Nothing matches “zebra”");
});

test("a failed load is reported and tried again", async () => {
	let online = false;
	await mount(async () => {
		if (!online) throw new TypeError("Failed to fetch");
		return ok();
	});
	await openDialog();
	await type("circ");
	expect(status()).toContain("Search could not load");
	online = true;
	await type("circle");
	expect(status()).toBe("");
	expect(options()).toHaveLength(4);
});
