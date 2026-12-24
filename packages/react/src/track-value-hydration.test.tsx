import { colorMode, modePreference } from "@sophistry/core";
import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useThemeReadable, useTrackValue } from "./hooks.js";

beforeEach(() => {
	document.documentElement.dataset.mode = "light";
	document.documentElement.dataset.pref = "system";
});

afterEach(() => {
	delete document.documentElement.dataset.mode;
	delete document.documentElement.dataset.pref;
	document.body.replaceChildren();
});

function Mode() {
	return <p>{useTrackValue(colorMode)}</p>;
}
function Preference() {
	return <p>{useTrackValue(modePreference)}</p>;
}
function ThemeMode() {
	return <p>{useTrackValue(useThemeReadable()).mode}</p>;
}

describe("useTrackValue on the page's colour mode", () => {
	it.each([
		["colorMode", Mode, "light"],
		["modePreference", Preference, "system"],
		["the page's theme", ThemeMode, "light"],
	])(
		"hydrates %s as the server's dark, then follows the page",
		async (_name, Shown, page) => {
			const host = document.body.appendChild(document.createElement("div"));
			// The server has no page to read, so it renders the dark fallback.
			host.innerHTML = "<p>dark</p>";
			const sent = host.firstElementChild;
			const onRecoverableError = vi.fn();
			const root = await act(async () =>
				hydrateRoot(host, <Shown />, { onRecoverableError }),
			);
			expect(onRecoverableError).not.toHaveBeenCalled();
			expect(host.firstElementChild).toBe(sent);
			expect(host.textContent).toBe(page);
			await act(async () => root.unmount());
		},
	);
});
