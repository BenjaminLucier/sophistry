import { resolveTheme } from "@sophistry/core";
import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTheme } from "./hooks.js";

const foreground = (mode: "light" | "dark") =>
	resolveTheme({ mode }).palette.foreground;

function Themed() {
	return <p>{useTheme().palette.foreground}</p>;
}

beforeEach(() => {
	document.documentElement.dataset.mode = "light";
});

afterEach(() => {
	delete document.documentElement.dataset.mode;
	document.body.replaceChildren();
});

describe("useTheme outside a stage", () => {
	it("hydrates the server's dark theme, then follows a light page", async () => {
		const host = document.body.appendChild(document.createElement("div"));
		// The server has no page to read, so it renders the dark fallback.
		host.innerHTML = `<p>${foreground("dark")}</p>`;
		const sent = host.firstElementChild;
		const onRecoverableError = vi.fn();
		const root = await act(async () =>
			hydrateRoot(host, <Themed />, { onRecoverableError }),
		);
		expect(onRecoverableError).not.toHaveBeenCalled();
		expect(host.firstElementChild).toBe(sent);
		expect(host.textContent).toBe(foreground("light"));
		await act(async () => root.unmount());
	});
});
