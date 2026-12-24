/**
 * Solid reactivity contracts: no untracked-read warnings from the bindings,
 * a prop's getter runs once per meaningful change, and Solid values feed a
 * core `derive` through tracked reads.
 */

import { render } from "@solidjs/web";
import type { Scene, SceneNode } from "@sophistry/core";
import { derive, track } from "@sophistry/core";
import type { Accessor } from "solid-js";
import { createSignal, flush, Show } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Each } from "./each.js";
import { Circle } from "./generated/core.gen.js";
import { useReadable, useTheme, useThemeReadable } from "./hooks.js";
import { PictureInPicture, QuadView, SplitScreen } from "./layouts.js";
import { OrbitControls3D } from "./orbit-controls3d.js";
import { PanZoom } from "./pan-zoom.js";
import { Show as BindingShow } from "./show.js";
import { Camera, Stage } from "./stage.js";
import type { DomHarness } from "./test/dom.js";
import { installDom, mountPoint } from "./test/dom.js";

let dom: DomHarness;
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
	dom = installDom();
	warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
	dom.restore();
	vi.restoreAllMocks();
});

/** Counts how often a prop expression runs; the value is the signal's. */
function counted<T>(read: Accessor<T>): { read: () => T; count: () => number } {
	let count = 0;
	return {
		read: () => {
			count++;
			return read();
		},
		count: () => count,
	};
}

describe("prop getters are read once per change", () => {
	it("reads a component prop once at creation and once per change", () => {
		const [radius, setRadius] = createSignal(1);
		const probe = counted(radius);
		let node: SceneNode | undefined;
		const dispose = render(
			() => (
				<Stage>
					<Circle
						radius={probe.read()}
						ref={(created) => {
							node = created;
						}}
					/>
				</Stage>
			),
			mountPoint(),
		);
		flush();
		expect(probe.count()).toBe(1);
		expect(node?.get("radius" as never)).toBe(1);
		setRadius(2);
		flush();
		expect(probe.count()).toBe(2);
		expect(node?.get("radius" as never)).toBe(2);
		dispose();
	});

	it("reads a side-effecting expression once, not once per access", () => {
		let counter = 0;
		const next = () => ++counter;
		let node: SceneNode | undefined;
		const dispose = render(
			() => (
				<Stage>
					<Circle
						radius={next()}
						ref={(created) => {
							node = created;
						}}
					/>
				</Stage>
			),
			mountPoint(),
		);
		flush();
		expect(counter).toBe(1);
		expect(node?.get("radius" as never)).toBe(1);
		dispose();
	});

	it("reads every <Stage> and <Camera> option once", () => {
		const [units, setUnits] = createSignal(8);
		const stage = counted(units);
		const camera = counted(units);
		const dispose = render(
			() => (
				<Stage units={stage.read()}>
					<Camera units={camera.read()} />
				</Stage>
			),
			mountPoint(),
		);
		flush();
		expect([stage.count(), camera.count()]).toEqual([1, 1]);
		setUnits(10);
		flush();
		expect([stage.count(), camera.count()]).toEqual([2, 2]);
		dispose();
	});

	it("reads a layout's pane list once, however many options the panes have", () => {
		const [units] = createSignal(4);
		const panes = counted(
			() => [{ units: units(), border: "red" }, {}] as const,
		);
		const inset = counted(() => ({ units: units(), center: { x: 0, y: 0 } }));
		const quad = counted(() => [{}, {}, {}, { units: units() }] as const);
		const dispose = render(
			() => (
				<Stage>
					<SplitScreen panes={panes.read() as never} />
					<PictureInPicture main={{}} inset={inset.read()} />
					<QuadView panes={quad.read() as never} />
				</Stage>
			),
			mountPoint(),
		);
		flush();
		expect([panes.count(), inset.count(), quad.count()]).toEqual([1, 1, 1]);
		dispose();
	});

	it("reads <PanZoom> props once, not at every gesture", () => {
		const [minUnits, setMinUnits] = createSignal(2);
		const probe = counted(minUnits);
		let scene: Scene | undefined;
		const dispose = render(
			() => (
				<Stage
					ref={(created) => {
						scene = created;
					}}
				>
					<PanZoom minUnits={probe.read()} />
				</Stage>
			),
			mountPoint(),
		);
		flush();
		expect(probe.count()).toBe(1);
		const host = scene?.element as HTMLElement;
		host.dispatchEvent(
			new WheelEvent("wheel", { deltaY: -100, cancelable: true }),
		);
		expect(probe.count()).toBe(1);
		setMinUnits(3);
		flush();
		expect(probe.count()).toBe(2);
		dispose();
	});
});

describe("no untracked-read warnings", () => {
	it("props, a Track in <Show when>, and a <Show> accessor in a prop are quiet", () => {
		const [size, setSize] = createSignal<number | undefined>(2);
		const t = track(1);
		const dispose = render(
			() => (
				<Stage units={size() ?? 8}>
					<Show when={t}>{(bound) => <Circle radius={bound()} />}</Show>
					<Show when={size()}>{(value) => <Circle radius={value()} />}</Show>
					<Camera units={size()} />
					<PanZoom minUnits={size()} />
				</Stage>
			),
			mountPoint(),
		);
		flush();
		setSize(3);
		flush();
		setSize(undefined);
		flush();
		expect(warn).not.toHaveBeenCalled();
		dispose();
	});
});

describe("no warnings for signals read at creation", () => {
	it("in Show's when, Each's of and the options of OrbitControls3D", () => {
		const [count, setCount] = createSignal(1);
		const eye = track({ x: 6, y: 4, z: 8 });
		const dispose = render(
			() => (
				<Stage>
					<BindingShow when={count() > 0}>
						<Circle radius={1} />
					</BindingShow>
					<Each of={[count()]}>{(item) => <Circle radius={item()} />}</Each>
					<OrbitControls3D eye={eye} minRadius={count()} />
				</Stage>
			),
			mountPoint(),
		);
		flush();
		setCount(2);
		flush();
		expect(warn).not.toHaveBeenCalled();
		dispose();
	});
});

describe("Solid values in a derive", () => {
	/** The radius a circle's bound prop currently resolves to. */
	function radiusOf(scene: Scene, node: SceneNode): number {
		scene.commit();
		return node.bounds()?.maxX ?? Number.NaN;
	}

	it("useReadable feeds a <Show> accessor into a derive, tracked and warning-free", () => {
		const [factor, setFactor] = createSignal<number | undefined>(2);
		const progress = track(1);
		let scene: Scene | undefined;
		let node: SceneNode | undefined;
		const dispose = render(
			() => (
				<Stage
					ref={(created) => {
						scene = created;
					}}
				>
					<Show when={factor()}>
						{(value) => {
							const scale = useReadable(value);
							return (
								<Circle
									radius={derive([progress, scale], (p, k) => p * k)}
									ref={(created) => {
										node = created;
									}}
								/>
							);
						}}
					</Show>
				</Stage>
			),
			mountPoint(),
		);
		flush();
		if (!scene || !node) throw new Error("not mounted");
		expect(radiusOf(scene, node)).toBe(2);
		setFactor(5);
		flush();
		expect(radiusOf(scene, node)).toBe(5);
		progress.set(2);
		expect(radiusOf(scene, node)).toBe(10);
		expect(warn).not.toHaveBeenCalled();
		dispose();
	});

	it("a bare accessor read inside a derive is what warns", () => {
		const [factor] = createSignal(2);
		const dispose = render(
			() => (
				<Stage>
					<Circle radius={derive(track(1), (p) => p * factor())} />
				</Stage>
			),
			mountPoint(),
		);
		flush();
		expect(warn).toHaveBeenCalled();
		dispose();
	});

	it("a palette read through useThemeReadable follows the theme", () => {
		const [mode, setMode] = createSignal<"light" | "dark">("light");
		const progress = track(0);
		let scene: Scene | undefined;
		let colour: (() => string) | undefined;
		const dispose = render(
			() => (
				<Stage
					mode={mode()}
					ref={(created) => {
						scene = created;
					}}
				>
					<Accent
						onColour={(read) => {
							colour = read;
						}}
					/>
				</Stage>
			),
			mountPoint(),
		);
		function Accent(props: { onColour: (read: () => string) => void }) {
			const theme = useThemeReadable();
			const stroke = derive(
				[progress, theme],
				(_, { palette }) => palette.accent,
			);
			props.onColour(() => stroke.peek());
			return <Circle radius={1} stroke={stroke} />;
		}
		flush();
		const light = colour?.();
		setMode("dark");
		flush();
		expect(scene?.theme.peek().mode).toBe("dark");
		expect(colour?.()).not.toBe(light);
		expect(colour?.()).toBe(scene?.theme.peek().palette.accent);
		expect(warn).not.toHaveBeenCalled();
		dispose();
	});

	it("useTheme's accessor is read in a tracked scope", () => {
		let seen: string | undefined;
		function Reader() {
			const theme = useTheme();
			return <Circle radius={1} stroke={theme().palette.accent} />;
		}
		const dispose = render(
			() => (
				<Stage ref={(scene) => (seen = scene.theme.peek().palette.accent)}>
					<Reader />
				</Stage>
			),
			mountPoint(),
		);
		flush();
		expect(seen).toBeTypeOf("string");
		expect(warn).not.toHaveBeenCalled();
		dispose();
	});
});
