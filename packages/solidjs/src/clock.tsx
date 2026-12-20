/**
 * `<ClockProvider>`: the clock `<Stage>`, `usePlayer` and `useClock` use when
 * none is given.
 */

import type { JSX } from "@solidjs/web";
import type { Clock } from "@sophistry/core";
import { ClockContext } from "./context.js";

/**
 * Props for {@link ClockProvider}.
 *
 * @category Tracks & clocks
 */
export interface ClockProviderProps {
	/** The clock everything below runs on (`createClock()`). Read once. */
	clock: Clock;
	children?: JSX.Element;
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
export function ClockProvider(props: ClockProviderProps): JSX.Element {
	return <ClockContext value={props.clock}>{props.children}</ClockContext>;
}
