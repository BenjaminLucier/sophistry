import { fieldJitter } from "../field.js";
import type { Point } from "../path/types.js";
import type {
	GraphData,
	GraphLayout,
	GraphLayoutOptions,
	VertexId,
} from "./shared.js";
import { finish, prepare } from "./shared.js";

const DEFAULT_ITERATIONS = 300;
/**
 * Fruchterman–Reingold is O(n²) per step, and a graph big enough to matter is
 * usually pasted in rather than typed. Past this many pair-steps the iteration
 * count is cut instead: a looser layout, drawn this frame.
 */
const MAX_SPRING_WORK = 4_000_000;
/** Below this, two vertices count as coincident and get jittered apart. */
const COINCIDENT = 1e-9;

/**
 * Fruchterman-Reingold on the unit square, deterministic: vertices start on a
 * phyllotaxis spiral, repel by `k²/d` and attract along edges by `d²/k`, with a
 * linearly cooling step cap and positions clamped to the square. Coincident
 * vertices get a direction from `fieldJitter`.
 */
/**
 * Runs the anneal, optionally handing every intermediate state to `visit`. The
 * cooling schedule depends on the iteration count, so a trajectory must come
 * from one run, not several runs of rising length.
 */
function runSpring(
	prepared: ReturnType<typeof prepare>,
	options: GraphLayoutOptions,
	visit?: (raw: Point[], step: number, total: number) => void,
	/**
	 * Layout-space starting positions, indexed like `prepared.ids`. A `null`
	 * entry means "no opinion" and gets the spiral. Used by `springGrowth` to
	 * continue a previous run rather than start a new one.
	 */
	initial?: (Point | null)[],
): Point[] {
	const n = prepared.ids.length;
	const seed = options.seed ?? 0;
	const golden = Math.PI * (3 - Math.sqrt(5));
	const xs = new Float64Array(n);
	const ys = new Float64Array(n);
	for (let i = 0; i < n; i++) {
		const given = initial?.[i];
		if (given) {
			xs[i] = Math.max(-0.5, Math.min(0.5, given.x));
			ys[i] = Math.max(-0.5, Math.min(0.5, given.y));
			continue;
		}
		const radius = 0.5 * Math.sqrt((i + 0.5) / n);
		const angle = i * golden;
		xs[i] = radius * Math.cos(angle) + fieldJitter(i, seed + 1) * 1e-3;
		ys[i] = radius * Math.sin(angle) + fieldJitter(i, seed + 2) * 1e-3;
	}
	const snapshot = (): Point[] => {
		const out: Point[] = new Array(n);
		for (let i = 0; i < n; i++) out[i] = { x: xs[i], y: ys[i] };
		return out;
	};

	if (n === 1) {
		const only = [{ x: 0, y: 0 }];
		visit?.(only, 0, 0);
		return only;
	}

	const asked = Math.max(
		1,
		Math.round(options.iterations ?? DEFAULT_ITERATIONS),
	);
	const iterations = Math.max(
		1,
		Math.min(asked, Math.floor(MAX_SPRING_WORK / (n * n))),
	);
	// The ideal edge length on a unit square holding `n` vertices.
	const k = Math.sqrt(1 / n);
	const dx = new Float64Array(n);
	const dy = new Float64Array(n);

	// Step 0 is the phyllotaxis seed itself — the picture before any force has
	// been applied, which is half of what watching the algorithm is about.
	visit?.(snapshot(), 0, iterations);

	for (let step = 0; step < iterations; step++) {
		const temperature = 0.1 * (1 - step / iterations);
		dx.fill(0);
		dy.fill(0);

		for (let i = 0; i < n; i++) {
			for (let j = i + 1; j < n; j++) {
				let ex = xs[i] - xs[j];
				let ey = ys[i] - ys[j];
				let distance = Math.hypot(ex, ey);
				if (distance < COINCIDENT) {
					const salt = i * n + j;
					ex = fieldJitter(salt, seed + 3);
					ey = fieldJitter(salt, seed + 4);
					distance = Math.hypot(ex, ey) || 1;
					ex = (ex / distance) * COINCIDENT;
					ey = (ey / distance) * COINCIDENT;
					distance = COINCIDENT;
				}
				const push = (k * k) / (distance * distance);
				dx[i] += ex * push;
				dy[i] += ey * push;
				dx[j] -= ex * push;
				dy[j] -= ey * push;
			}
		}

		for (const link of prepared.links) {
			const ex = xs[link.u] - xs[link.v];
			const ey = ys[link.u] - ys[link.v];
			const distance = Math.hypot(ex, ey);
			if (distance < COINCIDENT) continue;
			const pull = (distance * link.weight) / k;
			dx[link.u] -= ex * pull;
			dy[link.u] -= ey * pull;
			dx[link.v] += ex * pull;
			dy[link.v] += ey * pull;
		}

		for (let i = 0; i < n; i++) {
			const length = Math.hypot(dx[i], dy[i]);
			if (length < COINCIDENT) continue;
			const move = Math.min(length, temperature) / length;
			xs[i] = Math.max(-0.5, Math.min(0.5, xs[i] + dx[i] * move));
			ys[i] = Math.max(-0.5, Math.min(0.5, ys[i] + dy[i] * move));
		}

		visit?.(snapshot(), step + 1, iterations);
	}

	return snapshot();
}

/**
 * Force-directed layout (Fruchterman-Reingold), Manim's `layout="spring"` and
 * the default for `<NetworkGraph>`. Deterministic for the same graph and options.
 *
 * @example
 * ```ts
 * import { createScene, networkGraph } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.querySelector("#figure")!, units: 8 });
 * scene.add(
 *   networkGraph.create({
 *     vertices: [1, 2, 3, 4],
 *     edges: [[1, 2], [2, 3], [3, 4], [4, 1]],
 *     layout: "spring",
 *   }),
 * );
 * ```
 *
 * @param graph - Vertices and edges.
 * @param options - Fit settings, plus `iterations` (default 300) and `seed`.
 * @returns A map from vertex id to position, in `graph.vertices` order.
 * @see {@link springTrajectory}
 * @category Graph layouts
 */
export const springLayout: GraphLayout = (graph, options = {}) => {
	const prepared = prepare(graph);
	if (prepared.ids.length === 0) return new Map();
	return finish(prepared.ids, runSpring(prepared, options), options);
};

/**
 * Every state the spring layout passes through, from seed to answer, for
 * animating the relaxation; the last entry equals `springLayout`'s result. All
 * frames share the final state's fit, so the layout visibly expands. `samples`
 * thins it to at most that many frames.
 *
 * @param graph - Vertices and edges.
 * @param options - As for {@link springLayout}, plus `samples`, the most frames to return.
 * @returns Position maps from the seed state to the final layout; empty for an empty graph.
 *
 * @category Graph layouts
 */
export function springTrajectory(
	graph: GraphData,
	options: GraphLayoutOptions & { samples?: number } = {},
): Map<VertexId, Point>[] {
	const prepared = prepare(graph);
	if (prepared.ids.length === 0) return [];

	const states: Point[][] = [];
	runSpring(prepared, options, (raw) => states.push(raw));
	if (states.length === 0) return [];

	const wanted = options.samples;
	const kept =
		wanted !== undefined && wanted >= 2 && wanted < states.length
			? Array.from(
					{ length: wanted },
					(_, i) =>
						states[Math.round((i * (states.length - 1)) / (wanted - 1))],
				)
			: states;

	// The shared transform: `finish` derives it from the points it is given, so
	// running the final state through it and reading back the mapping is how one
	// frame's fit is applied to all of them without duplicating that arithmetic.
	const last = states[states.length - 1];
	const fitted = finish(prepared.ids, last, options);
	const reference = transformBetween(prepared.ids, last, fitted);

	return kept.map((raw) => {
		const out = new Map<VertexId, Point>();
		for (let i = 0; i < prepared.ids.length; i++) {
			const point = raw[i] ?? { x: 0, y: 0 };
			const x = Number.isFinite(point.x) ? point.x : 0;
			const y = Number.isFinite(point.y) ? point.y : 0;
			out.set(prepared.ids[i], {
				x: reference.offsetX + x * reference.scaleX,
				y: reference.offsetY + y * reference.scaleY,
			});
		}
		return out;
	});
}

/**
 * The settled layout after each vertex arrives, for animating a graph growing.
 * Each step is warm-started from the previous one (a new vertex starts at the
 * centroid of its placed neighbours), so the arrangement drifts rather than
 * reshuffling, and all steps share the final fit.
 *
 * @param graph - Vertices and edges.
 * @param options - As for {@link springLayout}, plus `order`, the sequence vertices arrive in.
 * @returns One position map per arrival step; empty for an empty graph.
 *
 * @category Graph layouts
 */
export function springGrowth(
	graph: GraphData,
	options: GraphLayoutOptions & {
		/** Order vertices arrive in. Defaults to `graph.vertices` order. */
		order?: readonly VertexId[];
	} = {},
): Map<VertexId, Point>[] {
	const prepared = prepare(graph);
	if (prepared.ids.length === 0) return [];

	const order = options.order ?? prepared.ids;
	const arrival = order.filter((id) => prepared.index.has(id));
	for (const id of prepared.ids) if (!arrival.includes(id)) arrival.push(id);

	const asked = Math.max(
		1,
		Math.round(options.iterations ?? DEFAULT_ITERATIONS),
	);
	/** A continuation is already close; it needs a nudge, not a fresh anneal. */
	const settle = Math.max(12, Math.round(asked / 4));

	const placed = new Map<VertexId, Point>();
	const steps: { ids: VertexId[]; raw: Point[] }[] = [];

	for (let count = 1; count <= arrival.length; count++) {
		const vertices = arrival.slice(0, count);
		const present = new Set(vertices.map(String));
		const sub = prepare({
			vertices,
			edges: graph.edges.filter(
				(edge) =>
					present.has(String(edge.source)) && present.has(String(edge.target)),
			),
			directed: graph.directed,
		});

		const initial = sub.ids.map((id, index) => {
			const known = placed.get(id);
			if (known) return known;
			// The newcomer: sit it among the neighbours it already has.
			let sumX = 0;
			let sumY = 0;
			let found = 0;
			for (const link of sub.links) {
				const other =
					link.u === index ? link.v : link.v === index ? link.u : -1;
				if (other < 0) continue;
				const at = placed.get(sub.ids[other]);
				if (!at) continue;
				sumX += at.x;
				sumY += at.y;
				found++;
			}
			if (found === 0) return null;
			const nudge = 1e-2;
			return {
				x: sumX / found + fieldJitter(count, 11) * nudge,
				y: sumY / found + fieldJitter(count, 13) * nudge,
			};
		});

		const raw = runSpring(
			sub,
			{ ...options, iterations: count === 1 ? asked : settle },
			undefined,
			initial,
		);

		placed.clear();
		for (let i = 0; i < sub.ids.length; i++) placed.set(sub.ids[i], raw[i]);
		steps.push({ ids: sub.ids, raw });
	}

	const last = steps[steps.length - 1];
	const fitted = finish(last.ids, last.raw, options);
	const reference = transformBetween(last.ids, last.raw, fitted);

	return steps.map((step) => {
		const out = new Map<VertexId, Point>();
		for (let i = 0; i < step.ids.length; i++) {
			const point = step.raw[i] ?? { x: 0, y: 0 };
			const x = Number.isFinite(point.x) ? point.x : 0;
			const y = Number.isFinite(point.y) ? point.y : 0;
			out.set(step.ids[i], {
				x: reference.offsetX + x * reference.scaleX,
				y: reference.offsetY + y * reference.scaleY,
			});
		}
		return out;
	});
}

/**
 * Recovers the affine `finish` applied, by comparing what went in with what came
 * out. Two well-separated coordinates determine it; a degenerate axis (every
 * vertex on one line) has no scale to recover, so it falls back to 1 and the
 * offset still centres correctly.
 */
function transformBetween(
	ids: VertexId[],
	raw: Point[],
	fitted: Map<VertexId, Point>,
): { scaleX: number; scaleY: number; offsetX: number; offsetY: number } {
	let scaleX = 1;
	let scaleY = 1;
	const first = fitted.get(ids[0]) ?? { x: 0, y: 0 };
	const rawFirst = raw[0] ?? { x: 0, y: 0 };

	for (let i = 1; i < ids.length; i++) {
		const point = fitted.get(ids[i]);
		if (!point) continue;
		const spanRawX = (raw[i]?.x ?? 0) - rawFirst.x;
		const spanRawY = (raw[i]?.y ?? 0) - rawFirst.y;
		if (Math.abs(spanRawX) > COINCIDENT)
			scaleX = (point.x - first.x) / spanRawX;
		if (Math.abs(spanRawY) > COINCIDENT)
			scaleY = (point.y - first.y) / spanRawY;
	}

	return {
		scaleX,
		scaleY,
		offsetX: first.x - rawFirst.x * scaleX,
		offsetY: first.y - rawFirst.y * scaleY,
	};
}
