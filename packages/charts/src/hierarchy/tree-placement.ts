/**
 * Tree placement: fitting the depth axis to the box and placing every node's
 * dot, incoming link and label for radial and flat tree layouts.
 */

import type { Point } from "@sophistry/core/geometry";
import type { TreeLinkShape, TreeNode } from "../math/tree.js";
import { radialTreeLink, radialTreePoint, treeLink } from "../math/tree.js";
import type { AnyDatum } from "../props.js";
import type { Joined } from "./shared.js";
import { labelPad } from "./shared.js";

const LINK_SAMPLES = 24;

export interface DepthFit {
	start: number;
	span: number;
}

/** A node's name: where and how it is set. */
export interface NamePlace {
	x: number;
	y: number;
	align: "left" | "right";
	baseline: "middle" | "bottom";
	rotation: number;
}

/** One node's geometry in scene units. */
export interface Placed {
	x: number;
	y: number;
	link: Point[] | null;
	label: NamePlace | null;
}

export type Layout = readonly Joined<TreeNode<AnyDatum>>[];

/** What {@link depthFit} reads. */
export interface FitOptions {
	radius: number;
	fontSize: number;
	labels: boolean;
	radial: boolean;
	vertical: boolean;
	width: number;
	height: number;
	/** Extent of the depth axis, scene units. */
	depth: number;
	measure: (text: string) => number;
}

/** How one layout's depth axis fits the box, with room for its names. */
export function depthFit(
	all: readonly TreeNode<AnyDatum>[],
	options: FitOptions,
): DepthFit {
	const { radius: r, fontSize: size, labels } = options;
	if (options.radial) {
		const offset = r + labelPad(size);
		// The leaves' ring, with room for the longest leaf name past it.
		let room = 0;
		if (labels) {
			for (const n of all) {
				if (n.leaf && n.label)
					room = Math.max(room, offset + options.measure(n.label));
			}
		}
		return {
			start: 0,
			span: Math.max(
				0,
				Math.min(options.width, options.height) / 2 - Math.max(r, room),
			),
		};
	}
	const pad = labelPad(size);
	const offset = r + pad;
	const D = Math.max(0, options.depth);
	const root = all[0];
	// Room on the root side: the dot, and the root's own name.
	let start = r;
	if (labels && root && !root.leaf && root.label) {
		start = Math.max(
			start,
			options.vertical ? pad + size : offset + options.measure(root.label),
		);
	}
	// The depth span is as long as it can be with every dot and leaf name
	// inside the box.
	let span = D - start - r;
	for (const n of all) {
		if (!labels || !n.leaf || !n.label || n.y <= 0) continue;
		const room = D - start - offset - options.measure(n.label);
		span = Math.min(span, room / n.y);
	}
	return { start, span: Math.max(0, span) };
}

/** Every node's dot, incoming link and leaf label round a circle, in scene units. */
export function placeRadially(
	all: Layout,
	options: {
		span: number;
		offset: number;
		labels: boolean;
		center: Point;
		shape: TreeLinkShape;
	},
): Placed[] {
	const { span, offset, center } = options;
	const scaled = (n: { x: number; y: number }) => ({ x: n.x, y: n.y * span });
	return all.map((n) => {
		const at = radialTreePoint(n.x, n.y * span, center);
		const parent = all[n.parent];
		const link = parent
			? radialTreeLink(scaled(parent), scaled(n), options.shape, {
					samples: LINK_SAMPLES,
					center,
				})
			: null;
		let label: NamePlace | null = null;
		if (options.labels && n.label && n.leaf && n.depth > 0) {
			// Along the radius, outward; flipped on the left half to stay upright.
			const theta = Math.PI / 2 - n.x;
			const tip = radialTreePoint(n.x, n.y * span + offset, center);
			const left = Math.cos(theta) < -1e-9;
			label = {
				x: tip.x,
				y: tip.y,
				align: left ? "right" : "left",
				baseline: "middle",
				rotation: left ? theta + Math.PI : theta,
			};
		}
		return { x: at.x, y: at.y, link, label };
	});
}

/** Every node's dot, incoming link and label in a horizontal or vertical tree, in scene units. */
export function placeFlat(
	all: Layout,
	options: {
		fit: DepthFit;
		radius: number;
		fontSize: number;
		labels: boolean;
		vertical: boolean;
		left: number;
		top: number;
		shape: TreeLinkShape;
	},
): Placed[] {
	const { fit, vertical, left, top } = options;
	const pad = labelPad(options.fontSize);
	const offset = options.radius + pad;
	const { start, span } = fit;
	const toScene = (b: number, d: number): Point =>
		vertical
			? { x: left + b, y: top - start - d * span }
			: { x: left + start + d * span, y: top - b };
	return all.map((n) => {
		const at = toScene(n.x, n.y);
		const parent = all[n.parent];
		const link = parent
			? treeLink(parent, n, options.shape, { samples: LINK_SAMPLES }).map((p) =>
					toScene(p.x, p.y),
				)
			: null;
		let label: NamePlace | null = null;
		if (options.labels && n.label) {
			if (n.leaf) {
				label = vertical
					? {
							x: at.x,
							y: at.y - offset,
							align: "left",
							baseline: "middle",
							rotation: -Math.PI / 2,
						}
					: {
							x: at.x + offset,
							y: at.y,
							align: "left",
							baseline: "middle",
							rotation: 0,
						};
			} else {
				// In the corner between the incoming link and the outgoing ones.
				label = vertical
					? {
							x: at.x + offset,
							y: at.y + pad,
							align: "left",
							baseline: "bottom",
							rotation: 0,
						}
					: {
							x: at.x - offset,
							y: at.y + pad,
							align: "right",
							baseline: "bottom",
							rotation: 0,
						};
			}
		}
		return { x: at.x, y: at.y, link, label };
	});
}
