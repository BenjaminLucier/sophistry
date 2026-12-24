import { afterEach, describe, expect, it, vi } from "vitest";
import { loadFace } from "./fonts.js";

const imports = vi.hoisted(() => ({ count: 0 }));

vi.mock("opentype.js", () => {
	imports.count++;
	if (imports.count === 1) throw new Error("chunk not loaded");
	return { parse: () => ({ unitsPerEm: 1000 }) };
});

afterEach(() => vi.unstubAllGlobals());

describe("loadFace", () => {
	it("recovers after the font parser or the font failed to load", async () => {
		let online = false;
		vi.stubGlobal("fetch", async () => ({
			ok: online,
			status: online ? 200 : 503,
			statusText: "",
			arrayBuffer: async () => new ArrayBuffer(0),
		}));
		await expect(loadFace("KaTeX_Main-Regular")).rejects.toThrow("503");
		online = true;
		await expect(loadFace("KaTeX_Main-Regular")).rejects.toThrow();
		await expect(loadFace("KaTeX_Main-Regular")).resolves.toMatchObject({
			unitsPerEm: 1000,
		});
	});
});
