/**
 * A consumer of `draggable`, compiled under `exactOptionalPropertyTypes` by `exact-optional.test.ts`.
 * It must also compile without the flag, since the package typechecks every file in `src`.
 */

import { track } from "../../reactive/index.js";
import { circle } from "../../shapes/circle.js";
import { rect } from "../../shapes/rect.js";
import { trackPoint } from "../../tween/track.js";
import { draggable } from "../drag.js";
import { scalarParam } from "../param.js";

const position = trackPoint(1, 1);
const spread = circle.create({
	center: position,
	radius: 0.3,
	label: "handle",
	...draggable(position),
});

const withEvents = rect.create({
	center: position,
	width: 1,
	height: 1,
	label: "handle",
	...draggable(position, { pointerEvents: "fill", cursor: "move" }),
});

const level = track(0.5, { range: [0, 1], step: 0.1 });
const slider = circle.create({
	center: { x: 0, y: 0 },
	radius: 0.2,
	label: "level",
	...draggable(level, {
		param: scalarParam({ x: 0, y: 0 }, { x: 4, y: 0 }),
		disabled: false,
	}),
});

const updated = spread.update({ ...draggable(position, { cursor: null }) });

export { slider, updated, withEvents };
