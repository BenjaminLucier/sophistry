/**
 * Renders that React starts and drops: nodes of a tree that suspended or threw
 * are disposed, and the nodes that are shown stay.
 */

import type { Scene } from "@sophistry/core";
import { track } from "@sophistry/core";
import { act, cleanup, render } from "@testing-library/react";
import {
	Component,
	createRef,
	type ReactNode,
	Suspense,
	startTransition,
	use,
	useState,
} from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Circle, Group } from "./generated/core.gen.js";
import { Stage } from "./stage.js";
import { type DomHarness, installDom } from "./test-dom.js";

let dom: DomHarness;
beforeEach(() => {
	dom = installDom();
});
afterEach(() => {
	cleanup();
	dom.restore();
	vi.restoreAllMocks();
});

/** A track that counts what is subscribed to it. */
function countedTrack(initial: number) {
	const source = track(initial);
	let subscribers = 0;
	return {
		source: {
			peek: () => source.peek(),
			subscribe(onStale: () => void) {
				subscribers++;
				const stop = source.subscribe(onStale);
				return () => {
					subscribers--;
					stop();
				};
			},
		},
		subscribers: () => subscribers,
	};
}

function Loaded(props: { radius: Promise<number> }): ReactNode {
	return <Circle radius={use(props.radius)} />;
}

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };
	static getDerivedStateFromError() {
		return { failed: true };
	}
	override render(): ReactNode {
		return this.state.failed ? null : this.props.children;
	}
}

describe("a dropped render", () => {
	it("leaves no subscription when its tree suspends before it is shown", async () => {
		const { source, subscribers } = countedTrack(1);
		const { promise, resolve } = Promise.withResolvers<number>();
		const ref = createRef<Scene>();
		let view: ReturnType<typeof render> | undefined;
		await act(async () => {
			view = render(
				<Stage ref={ref}>
					<Suspense fallback={<Circle radius={9} />}>
						<Group>
							<Circle radius={source} />
						</Group>
						<Loaded radius={promise} />
					</Suspense>
				</Stage>,
			);
		});
		expect(ref.current?.root.children).toHaveLength(1);
		expect(subscribers()).toBe(0);

		await act(async () => {
			resolve(2);
			await promise;
		});
		expect(ref.current?.root.children).toHaveLength(2);
		expect(subscribers()).toBe(1);

		view?.unmount();
		expect(subscribers()).toBe(0);
	});

	it("leaves no subscription when a component throws", () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const { source, subscribers } = countedTrack(1);
		const Bad = (): ReactNode => {
			throw new Error("bad");
		};
		render(
			<Boundary>
				<Stage>
					<Circle radius={source} />
					<Bad />
				</Stage>
			</Boundary>,
		);
		expect(subscribers()).toBe(0);
	});

	it("keeps the shown nodes when an update of the same tree suspends", async () => {
		const { source, subscribers } = countedTrack(1);
		const { promise, resolve } = Promise.withResolvers<number>();
		const ref = createRef<Scene>();
		const tree = (next: boolean) => (
			<Stage ref={ref}>
				<Suspense fallback={null}>
					<Group>
						<Circle radius={source} />
						{next && <Circle radius={source} />}
					</Group>
					{next && <Loaded radius={promise} />}
				</Suspense>
			</Stage>
		);
		const view = render(tree(false));
		const [group] = ref.current?.root.children ?? [];
		await act(async () => view.rerender(tree(true)));
		expect(group?.disposed).toBe(false);
		expect(subscribers()).toBe(1);

		await act(async () => {
			resolve(2);
			await promise;
		});
		expect(ref.current?.root.children[0]).toBe(group);
		expect(subscribers()).toBe(2);
	});

	it("keeps the nodes of a transition that an urgent update interrupts", async () => {
		const { source, subscribers } = countedTrack(1);
		const { promise, resolve } = Promise.withResolvers<number>();
		const ref = createRef<Scene>();
		let show: (next: boolean) => void = () => {};
		let grow: (radius: number) => void = () => {};
		function Content(): ReactNode {
			const [next, setNext] = useState(false);
			const [radius, setRadius] = useState(1);
			show = setNext;
			grow = setRadius;
			return (
				<>
					<Circle radius={radius} />
					{next && <Circle radius={source} />}
					{next && <Loaded radius={promise} />}
				</>
			);
		}
		render(
			<Stage ref={ref}>
				<Suspense fallback={null}>
					<Content />
				</Suspense>
			</Stage>,
		);
		await act(async () => startTransition(() => show(true)));
		await act(async () => grow(3));
		expect(ref.current?.root.children).toHaveLength(1);

		await act(async () => {
			resolve(2);
			await promise;
		});
		expect(ref.current?.root.children.map((node) => node.disposed)).toEqual([
			false,
			false,
			false,
		]);
		expect(subscribers()).toBe(1);
	});
});
