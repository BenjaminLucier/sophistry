/**
 * `usePlayer` over a component's life: effects that React runs again
 * (StrictMode, Activity), and calls made after the unmount.
 */

import { createClock, type Player, track, valueTo } from "@sophistry/core";
import { act, render } from "@testing-library/react";
import { Activity, StrictMode, useEffect, useLayoutEffect } from "react";
import { describe, expect, it } from "vitest";
import { ClockProvider } from "./context.js";
import { usePlayer } from "./hooks.js";

function Child({ run }: { run: () => void }) {
	useLayoutEffect(run, [run]);
	return null;
}

function setup() {
	const clock = createClock();
	const value = track(0);
	const players: Player[] = [];
	const starts = {
		play: (player: Player) =>
			void player.play(valueTo(value, 5, { duration: 0.5 })),
		timeline: (player: Player) =>
			void player.timeline(valueTo(value, 5, { duration: 0.5 })).play(),
	};
	function Parent({ start }: { start: keyof typeof starts }) {
		const player = usePlayer();
		players[0] = player;
		return <Child run={starts[start].bind(null, player)} />;
	}
	const finish = () => {
		for (let step = 0; step < 20; step++) clock.advance(1 / 20);
	};
	return { clock, value, players, Parent, finish };
}

describe("usePlayer when React runs effects again", () => {
	it.each(["play", "timeline"] as const)(
		"runs %s from a child's layout effect under StrictMode",
		async (start) => {
			const { clock, value, Parent, finish } = setup();
			await act(async () => {
				render(
					<StrictMode>
						<ClockProvider clock={clock}>
							<Parent start={start} />
						</ClockProvider>
					</StrictMode>,
				);
			});
			finish();
			expect(value.peek()).toBe(5);
		},
	);

	it("runs from a child's layout effect when an Activity shows again", async () => {
		const { clock, value, Parent, finish } = setup();
		const tree = (mode: "visible" | "hidden") => (
			<ClockProvider clock={clock}>
				<Activity mode={mode}>
					<Parent start="play" />
				</Activity>
			</ClockProvider>
		);
		const view = render(tree("visible"));
		await act(async () => view.rerender(tree("hidden")));
		finish();
		expect(value.peek()).toBe(0);
		await act(async () => view.rerender(tree("visible")));
		finish();
		expect(value.peek()).toBe(5);
	});

	it("aborts what a hidden Activity starts", async () => {
		const { clock, value, players, Parent, finish } = setup();
		const tree = (mode: "visible" | "hidden") => (
			<ClockProvider clock={clock}>
				<Activity mode={mode}>
					<Parent start="play" />
				</Activity>
			</ClockProvider>
		);
		const view = render(tree("visible"));
		await act(async () => view.rerender(tree("hidden")));
		const run = players[0]?.play(valueTo(value, 9, { duration: 0.5 }));
		await expect(run).resolves.toBe("aborted");
		finish();
		expect(value.peek()).toBe(0);
	});

	it("aborts a first run started after the unmount", async () => {
		const clock = createClock();
		const value = track(0);
		let player: Player | undefined;
		function Script() {
			const own = usePlayer();
			useEffect(() => {
				player = own;
			}, [own]);
			return null;
		}
		const view = render(
			<ClockProvider clock={clock}>
				<Script />
			</ClockProvider>,
		);
		await act(async () => view.unmount());
		const run = player?.play(valueTo(value, 5, { duration: 0.5 }));
		clock.advance(1);
		await expect(run).resolves.toBe("aborted");
		expect(value.peek()).toBe(0);
	});
});
