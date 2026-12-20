/**
 * A drift guard for `interact/`'s `hasInteraction`: adding a field to
 * `InteractionProps` without adding it to the hand-maintained 21-way check
 * would make a scene silently ignore that prop. `sample` is typed
 * `Required<InteractionProps>`, so TypeScript refuses to compile this file
 * when the interface gains a field it does not supply.
 */

import { describe, expect, it } from "vitest";
import type { InteractionProps } from "./types.js";
import { hasInteraction } from "./types.js";

const noop = () => {};

/**
 * One concrete, non-`undefined` value per `InteractionProps` field. The
 * `Required<...>` annotation is the drift guard: if `InteractionProps` gains a
 * field (directly, or by adding one to `InteractionHandlers`, which it
 * extends) without this file being updated, this literal fails to typecheck.
 */
const sample: Required<InteractionProps> = {
	pointerEvents: "painted",
	hitArea: { minX: 0, minY: 0, maxX: 1, maxY: 1 },
	hitPadding: 0.5,
	cursor: "pointer",
	label: "a node",
	role: "button",
	pressed: false,
	focusable: true,
	disabled: true,
	onPointerDown: noop,
	onPointerMove: noop,
	onPointerUp: noop,
	onTap: noop,
	onDoubleTap: noop,
	onLongPress: noop,
	onContextMenu: noop,
	onWheel: noop,
	onEnter: noop,
	onLeave: noop,
	hover: noop,
	drag: { start: () => true, move: noop, end: noop },
	keyboard: { nudge: noop },
	drop: {},
	itemLabel: () => "",
	itemSelected: () => false,
	itemDisabled: () => false,
};

describe("hasInteraction drift guard", () => {
	it("has no undetected InteractionProps field", () => {
		// The `Required<InteractionProps>` type check above is the real guard;
		// this just asserts the runtime key list it produces is non-empty, so a
		// future refactor that hollows `sample` out to `{}` (still typechecking,
		// if every field somehow became optional-away) doesn't pass silently.
		expect(Object.keys(sample).length).toBeGreaterThan(0);
	});

	it("responds to every InteractionProps field individually", () => {
		for (const key of Object.keys(sample) as (keyof InteractionProps)[]) {
			const props = { [key]: sample[key] } as InteractionProps;
			expect(
				hasInteraction(props),
				`hasInteraction ignored "${key}" — update the chain in src/interact/types.ts`,
			).toBe(true);
		}
	});

	it("is false when nothing is set", () => {
		expect(hasInteraction({})).toBe(false);
	});
});
