/**
 * A number line revealed by a `Readable` progress, for the cross-binding
 * example tests: a composite whose children follow a value the test writes.
 * The React twin is `packages/react/src/examples/reveal.tsx`.
 */

import type { Readable, Scene } from "@sophistry/core";
import { NumberLine } from "../generated/core.gen.js";
import { Stage } from "../stage.js";

/** Props of {@link RevealExample}. */
export interface RevealExampleProps {
	/** How far the line is revealed, 0..1 (a test writes it). */
	progress: Readable<number>;
	/** Receives the scene (the stage's `ref`). */
	ref?: (scene: Scene) => void;
}

/** See the module comment. */
export function RevealExample(props: RevealExampleProps) {
	return (
		<Stage units={10} ref={props.ref}>
			<NumberLine
				range={[0, 10, 2]}
				length={8}
				center={{ x: 0, y: -1 }}
				progress={props.progress}
			/>
		</Stage>
	);
}
