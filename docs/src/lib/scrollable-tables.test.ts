import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { watchTables } from "./scrollable-tables";

let resized: () => void;

beforeEach(() => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			constructor(callback: (entries: { target: Element }[]) => void) {
				resized = () =>
					callback(
						[...document.querySelectorAll("table")].map((target) => ({
							target,
						})),
					);
			}
			observe() {}
		},
	);
	document.body.innerHTML = `<div class="prose">
		<h2 id="props">Props</h2><p>Text</p><table></table>
		<h2 id="later">Later</h2>
	</div>`;
});
afterEach(() => vi.unstubAllGlobals());

const table = () => document.querySelector("table") as HTMLTableElement;
const measure = (content: number, box: number) => {
	Object.defineProperty(table(), "scrollWidth", {
		value: content,
		configurable: true,
	});
	Object.defineProperty(table(), "clientWidth", {
		value: box,
		configurable: true,
	});
	resized();
};

test("a table that overflows takes focus and is named by its heading", () => {
	watchTables(document);
	measure(700, 340);
	expect(table().getAttribute("tabindex")).toBe("0");
	expect(table().getAttribute("aria-labelledby")).toBe("props");
});

test("a table that fits is not a tab stop", () => {
	watchTables(document);
	measure(700, 700);
	expect(table().hasAttribute("tabindex")).toBe(false);
	measure(700, 340);
	measure(700, 700);
	expect(table().hasAttribute("tabindex")).toBe(false);
	expect(table().hasAttribute("aria-labelledby")).toBe(false);
});
