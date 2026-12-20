/**
 * The React context carrying the enclosing scene, and the context bridge that
 * carries the user's contexts across the renderer boundary. The bridge is
 * `its-fine`'s `useContextBridge`; `<Stage>` renders its own `FiberProvider`,
 * so apps need no wrapper.
 */

import type { Clock, Scene } from "@sophistry/core";
import type { ContextBridge } from "its-fine";
import { createContext, createElement, type ReactNode } from "react";

/**
 * The scene of the enclosing `<Stage>`, or null outside one.
 *
 * @internal
 */
export const SceneContext = createContext<Scene | null>(null);
SceneContext.displayName = "SophistryScene";

/**
 * Wraps `children` in the bridged contexts (`Bridge`, from `its-fine`'s
 * `useContextBridge`) and, innermost so it wins over an outer stage's, the
 * scene context.
 *
 * @internal
 */
export function bridge(
	Bridge: ContextBridge,
	scene: Scene,
	children: ReactNode,
): ReactNode {
	return createElement(
		Bridge,
		null,
		createElement(SceneContext, { value: scene }, children),
	);
}

/**
 * The clock a {@link ClockProvider} provides, or null: what `<Stage>`,
 * `usePlayer` and `useClock` use when no `clock` is given.
 *
 * @internal
 */
export const ClockContext = createContext<Clock | null>(null);
ClockContext.displayName = "SophistryClock";

/**
 * Props for {@link ClockProvider}.
 *
 * @category Tracks & clocks
 */
export interface ClockProviderProps {
	/** The clock everything below runs on (`createClock()`). */
	clock: Clock;
	children?: ReactNode;
}

/**
 * Makes `clock` the default clock below it for a `<Stage>` without a `clock`
 * prop, `usePlayer()` and `useClock()`. A stage's own `clock` prop still wins.
 * Give a whole example or widget one clock to pause, speed up or advance by
 * hand.
 *
 * @param props - See {@link ClockProviderProps}.
 * @returns The provider element.
 * @category Tracks & clocks
 */
export function ClockProvider(props: ClockProviderProps): ReactNode {
	return createElement(ClockContext, { value: props.clock }, props.children);
}
