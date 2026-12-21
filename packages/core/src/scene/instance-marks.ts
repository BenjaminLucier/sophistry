/**
 * The spec an instances node publishes: its items' bank values, shared props
 * and space turned into one `MarksSpec`. Mark selection prefers `circle`/
 * `rect` (splatted), then `outline`, then per-item `paths`. Gradient fills,
 * per-item gradient strokes and `strokeAlong` are rejected.
 */

import type { PaintSpec } from "../spec/gradient.js";
import { isGradientSpec } from "../spec/gradient.js";
import type { MarksSpec } from "../spec/types.js";
import type { Theme } from "../themes/types.js";
import type { ChannelColumn, InstanceBank } from "./instance-bank.js";
import { type Placed, PlacementPass } from "./instance-placement.js";
import { REVEAL_KEY } from "./instance-roles.js";
import { restyle, type Styled } from "./instance-style.js";
import type { ShapeOptions, ShapeProps } from "./shape.js";
import type { PropsDescriptor, Space } from "./types.js";

export { isMoveProp, REVEAL_KEY, STYLE_KEYS } from "./instance-roles.js";

/**
 * Everything one build reads.
 *
 * @internal
 */
export interface InstanceLayerInput {
	/** The node's id (the spec's). */
	id: number;
	/** The item definition's name, for errors. */
	name: string;
	bank: InstanceBank;
	shape: ShapeOptions<ShapeProps>;
	descriptor: PropsDescriptor<ShapeProps>;
	/** The resolved shared props (bound values already pulled). */
	shared: Readonly<Record<string, unknown>>;
	theme: Theme;
	space: Space;
	/** Per slot, 1 for an item hidden by `promote`; null for none. */
	hidden: Uint8Array | null;
}

/**
 * What changed since the last build, as far as the node knows.
 *
 * @internal
 */
export interface LayerChanges {
	/** A placement input changed: a placement channel, the shared props, the space or the items. */
	placement: boolean;
	/**
	 * The only placement inputs that changed are move channels (props that
	 * invalidate `TRANSFORM` and not `GEOMETRY`), for the same items: discs
	 * and boxes keep their sizes, only their matrices are recomputed.
	 */
	moveOnly: boolean;
	/** A style input changed. */
	style: boolean;
	/** The `progress` channel changed (or the items did). */
	reveal: boolean;
}

/**
 * Builds an instances node's `MarksSpec`, keeping each pass's results until
 * its inputs change.
 *
 * @internal
 */
export class InstanceLayer {
	private placed: Placed | null = null;
	/** Whether `placed` was made for a partly revealed layer (outlines only). */
	private placedRevealing = false;
	private styled: Styled | null = null;
	/** Each item's reveal, null when every item is fully revealed. */
	private progresses: Float32Array | null = null;
	/** Whether `progresses` must be re-read before it is used. */
	private progressesStale = true;
	private spec: MarksSpec | null = null;
	private readonly placement = new PlacementPass();
	/** The props one item is evaluated with: the shared props, then its channels. */
	private scratch: Record<string, unknown> = {};
	private scratchShared: unknown = null;

	/** Drops every cached pass (the definition or channel set changed). */
	reset(): void {
		this.placed = null;
		this.styled = null;
		this.progresses = null;
		this.progressesStale = true;
		// The channel set changed: a former channel's value must not linger.
		this.scratchShared = null;
		this.spec = null;
		this.placement.reset();
	}

	/**
	 * The spec for `input`, rerunning the placement pass when
	 * `changes.placement` (or the layer started or stopped revealing), the
	 * style pass when `changes.style` (or the pen scales changed) and the
	 * reveal pass when `changes.reveal`; the previous spec object while
	 * nothing did.
	 */
	build(input: InstanceLayerInput, changes: LayerChanges): MarksSpec | null {
		const { placement, moveOnly, reveal } = changes;
		let style = changes.style;
		const { shared, bank } = input;
		if (shared.visible === false || bank.size === 0) {
			this.spec = null;
			return null;
		}
		if (input.shared !== this.scratchShared) {
			this.scratch = { ...input.shared };
			this.scratchShared = input.shared;
		}
		let progresses = this.progresses;
		if (
			reveal ||
			this.progressesStale ||
			(progresses && progresses.length !== bank.size)
		) {
			progresses = revealsOf(bank, shared.progress as number | undefined);
			this.progresses = progresses;
			this.progressesStale = false;
		}
		// While any item is partly revealed, the layer is drawn from outlines:
		// discs and boxes have no arc length to trace.
		const revealing = progresses !== null;
		let placed = this.placed;
		if (
			placement ||
			!placed ||
			placed.centers.length !== bank.size * 2 ||
			revealing !== this.placedRevealing
		) {
			const next = this.placement.place(
				input,
				revealing,
				moveOnly && revealing === this.placedRevealing ? placed : null,
				this.load,
				this.scratch,
			);
			this.placedRevealing = revealing;
			if (!placed || !samePenScales(placed.penScales, next.penScales))
				style = true;
			placed = next;
			this.placed = next;
		}
		let styled = this.styled;
		const strokeGradient = isGradientSpec(shared.stroke as PaintSpec);
		if (style || !styled || (strokeGradient && placement)) {
			styled = restyle(input, placed, this.load);
			this.styled = styled;
		}
		const last = this.spec;
		const zIndex = (shared.zIndex as number | undefined) ?? 0;
		const clip = input.space.clip;
		if (
			last &&
			last.shape === placed.shape &&
			last.centers === placed.centers &&
			last.extents === placed.extents &&
			last.transforms === placed.transforms &&
			last.style === styled.style &&
			last.fills === styled.fills &&
			last.strokes === styled.strokes &&
			last.strokeWidths === styled.strokeWidths &&
			last.dashes === styled.dashes &&
			(last.dashOffsets ?? null) === styled.dashOffsets &&
			(last.progresses ?? null) === progresses &&
			last.alphas === styled.alphas &&
			last.zIndex === zIndex &&
			last.clip === clip &&
			last.count === bank.size
		)
			return last;
		const spec: MarksSpec = {
			kind: "marks",
			id: input.id,
			zIndex,
			shape: placed.shape,
			count: bank.size,
			centers: placed.centers,
			extents: placed.extents,
			fills: styled.fills,
			alphas: styled.alphas,
			style: styled.style,
			// The reveal is per item (`progresses`), never a layer fade.
			progress: 1,
			bounds: placed.bounds,
			clip,
			transforms: placed.transforms,
			strokes: styled.strokes,
			strokeWidths: styled.strokeWidths,
			dashes: styled.dashes,
		};
		// Only when present, so a layer without them keeps its exact spec.
		if (styled.dashOffsets) spec.dashOffsets = styled.dashOffsets;
		if (progresses) spec.progresses = progresses;
		this.spec = spec;
		return spec;
	}

	/** Writes item `slot`'s values of `channels` into the scratch props. */
	private readonly load = (
		bank: InstanceBank,
		slot: number,
		channels: readonly ChannelColumn[],
	): Record<string, unknown> => {
		const scratch = this.scratch;
		for (let c = 0; c < channels.length; c++) {
			const channel = channels[c] as ChannelColumn;
			scratch[channel.key] = bank.value(slot, channel);
		}
		return scratch;
	};
}

/**
 * Each item's reveal, clamped to 0..1: its `progress` channel, or the shared
 * `progress` for every item when there is no channel (a shared value means on
 * each item what it means on a single shape). Null when every item is fully
 * revealed.
 */
function revealsOf(
	bank: InstanceBank,
	shared: number | undefined,
): Float32Array | null {
	const count = bank.size;
	const channel = bank.channels.find((column) => column.key === REVEAL_KEY);
	if (channel?.kind !== "number") {
		// No value or NaN draws whole, as a shape's missing progress does.
		if (shared === undefined || !(shared < 1)) return null;
		return new Float32Array(count).fill(Math.max(0, shared));
	}
	const current = channel.current;
	let partial = false;
	for (let slot = 0; slot < count && !partial; slot++)
		if ((current[slot] as number) < 1) partial = true;
	if (!partial) return null;
	const progresses = new Float32Array(count);
	for (let slot = 0; slot < count; slot++) {
		const value = current[slot] as number;
		// NaN (no number given) draws whole, as a shape's missing progress does.
		progresses[slot] = value < 1 ? Math.max(0, value) : 1;
	}
	return progresses;
}

/** Whether two pen-scale arrays hold the same values. */
function samePenScales(a: Float64Array, b: Float64Array): boolean {
	if (a === b) return true;
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
}
