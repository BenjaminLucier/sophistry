/**
 * The outer-box fit of `axes`: how much of the box the numbers and labels
 * outside the plotting area take, so the plot area shrinks to leave them
 * room and nothing is drawn past the box. Internal — not in the barrel.
 */

/** How one axis, written into the box, reaches out of the plotting area. */
export interface AxisReach {
	/**
	 * Room the numbers take beside the line, perpendicular to it: the widest
	 * number's `width`, the line `height`, and the `gap` before them. All 0
	 * when the axis writes no numbers.
	 */
	numbers: { width: number; height: number; gap: number };
	/** Which way the numbers are written from the line, in scene directions. */
	direction: { x: number; y: number };
	/**
	 * Where the line lies across the plot, as a fraction of the other axis
	 * (0 at the low edge, 1 at the high edge).
	 */
	across: number;
	/** The end label's measured box, or null for none. */
	label: { width: number; height: number } | null;
}

/** What the plotting area gives up to numbers and labels, per side, in scene units. */
export interface Margins {
	left: number;
	right: number;
	top: number;
	bottom: number;
}

/** The plotting area never shrinks below this share of the box. */
const MIN_SHARE = 0.1;

/**
 * The margins the box must keep around the plotting area. An overhang
 * depends on the plot's size (a line in the middle of the plot has the
 * plot's half to write its numbers into), so the margins are settled by
 * iterating on the plot they leave; the overhangs only ever grow with the
 * margins, so it converges.
 *
 * @param width - The box's width.
 * @param height - The box's height.
 * @param x - The x axis's reach.
 * @param y - The y axis's reach.
 * @param labelGap - The gap between an axis end and its label.
 */
export function fitMargins(
	width: number,
	height: number,
	x: AxisReach,
	y: AxisReach,
	labelGap: number,
): Margins {
	let margins: Margins = { left: 0, right: 0, top: 0, bottom: 0 };
	for (let pass = 0; pass < 12; pass++) {
		const plotWidth = Math.max(
			width - margins.left - margins.right,
			width * MIN_SHARE,
		);
		const plotHeight = Math.max(
			height - margins.top - margins.bottom,
			height * MIN_SHARE,
		);
		const next = overhang(plotWidth, plotHeight, x, y, labelGap);
		const settled =
			Math.abs(next.left - margins.left) < 1e-9 &&
			Math.abs(next.right - margins.right) < 1e-9 &&
			Math.abs(next.top - margins.top) < 1e-9 &&
			Math.abs(next.bottom - margins.bottom) < 1e-9;
		margins = next;
		if (settled) break;
	}
	return margins;
}

/** How far numbers and labels reach past a plot of this size, per side. */
function overhang(
	plotWidth: number,
	plotHeight: number,
	x: AxisReach,
	y: AxisReach,
	labelGap: number,
): Margins {
	const m: Margins = { left: 0, right: 0, top: 0, bottom: 0 };
	// How far each axis line is from the plot's four edges.
	const lineToBottom = x.across * plotHeight;
	const lineToTop = (1 - x.across) * plotHeight;
	const lineToLeft = y.across * plotWidth;
	const lineToRight = (1 - y.across) * plotWidth;

	const xNumbers = x.numbers;
	if (xNumbers.width > 0) {
		const room = xNumbers.gap + xNumbers.height;
		if (x.direction.y < 0) m.bottom = Math.max(m.bottom, room - lineToBottom);
		else m.top = Math.max(m.top, room - lineToTop);
		// The numbers at the ends of the axis are centred on them.
		m.left = Math.max(m.left, xNumbers.width / 2);
		m.right = Math.max(m.right, xNumbers.width / 2);
	}
	const yNumbers = y.numbers;
	if (yNumbers.width > 0) {
		const room = yNumbers.gap + yNumbers.width;
		if (y.direction.x < 0) m.left = Math.max(m.left, room - lineToLeft);
		else m.right = Math.max(m.right, room - lineToRight);
		m.bottom = Math.max(m.bottom, yNumbers.height / 2);
		m.top = Math.max(m.top, yNumbers.height / 2);
	}
	if (x.label) {
		// Just past the far end of the x axis, centred on its line.
		m.right = Math.max(m.right, labelGap + x.label.width);
		m.bottom = Math.max(m.bottom, x.label.height / 2 - lineToBottom);
		m.top = Math.max(m.top, x.label.height / 2 - lineToTop);
	}
	if (y.label) {
		// Just past the top of the y axis, centred on its line.
		m.top = Math.max(m.top, labelGap + y.label.height);
		m.left = Math.max(m.left, y.label.width / 2 - lineToLeft);
		m.right = Math.max(m.right, y.label.width / 2 - lineToRight);
	}
	return m;
}
