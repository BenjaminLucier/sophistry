/**
 * The control of `exact-optional.test.ts`: a prop bag that sets an optional prop to `undefined`,
 * which must fail under `exactOptionalPropertyTypes`, so a clean compile of the consumer means
 * something.
 */

import { circle } from "../../shapes/circle.js";
import type { PointerEvents } from "../types.js";

const pointerEvents = undefined as PointerEvents | undefined;

export const node = circle.create({ radius: 1, ...{ pointerEvents } });
