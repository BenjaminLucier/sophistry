/**
 * A number line revealed by a `Readable` progress, in React. The Solid twin
 * is `packages/solidjs/src/examples/reveal.tsx`; the example tests check
 * both produce the same specs.
 */

import type { Readable, Scene } from "@sophistry/core";
import type { Ref } from "react";
import { NumberLine } from "../generated/core.gen.js";
import { Stage } from "../stage.js";

/** Props of {@link RevealExample}. */
export interface RevealExampleProps {
	/** How far the line is revealed, 0..1 (a test writes it). */
	progress: Readable<number>;
	/** Receives the scene (the stage's `ref`). */
	ref?: Ref<Scene>;
}

/** See the module comment. */
export function RevealExample({ progress, ref }: RevealExampleProps) {
	return (
		<Stage units={10} ref={ref}>
			<NumberLine
				range={[0, 10, 2]}
				length={8}
				center={{ x: 0, y: -1 }}
				progress={progress}
			/>
		</Stage>
	);
}
