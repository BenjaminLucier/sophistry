import { describe, expect, it } from "vitest";
import { mount } from "../coords/test-scene.js";
import { lensArea } from "../geometry/circle.js";
import type { CurvePath, Point } from "../geometry/index.js";
import { curvePathToPolyline } from "../geometry/index.js";
import { group } from "../scene/group.js";
import type { SceneNode } from "../scene/types.js";
import { vennDiagram, vennRegion } from "./venn.js";

type Disc = { center: Point; radius: number };

function discsOf(diagram: SceneNode): Disc[] {
	const children = (diagram as unknown as { children: SceneNode[] }).children;
	return children
		.filter((c) => c.type === "Circle")
		.map((c) => {
			const node = c as unknown as { get(key: string): unknown };
			return {
				center: node.get("center") as Point,
				radius: node.get("radius") as number,
			};
		});
}

const areaOf = (d: Disc) => Math.PI * d.radius ** 2;
const gap = (a: Disc, b: Disc) =>
	Math.hypot(a.center.x - b.center.x, a.center.y - b.center.y);
const shared = (a: Disc, b: Disc) => lensArea(a.radius, b.radius, gap(a, b));

/** Shoelace area of a region's paths, flattened finely. */
function regionArea(node: SceneNode): number {
	const region = (node as unknown as { children: SceneNode[] })
		.children[0] as unknown as {
		get(key: string): unknown;
	};
	const paths = region.get("curvePoints") as CurvePath[];
	let twice = 0;
	for (const curve of paths) {
		const ring = curvePathToPolyline(curve, 1e-4);
		for (let i = 0; i < ring.length; i++) {
			const p = ring[i] as Point;
			const q = ring[(i + 1) % ring.length] as Point;
			twice += p.x * q.y - q.x * p.y;
		}
	}
	return twice / 2;
}

describe("vennDiagram", () => {
	const sets = [{ size: 10 }, { size: 6 }, { size: 4 }];

	it("draws areas proportional to the sizes and pairwise overlaps proportional to the targets", () => {
		const diagram = vennDiagram.create({
			sets,
			overlaps: { "A&B": 2, "B&C": 1, "C&A": 1.2 },
			width: 8,
			height: 6,
		});
		mount(diagram);
		const [a, b, c] = discsOf(diagram) as [Disc, Disc, Disc];
		const unit = areaOf(a) / 10;
		expect(areaOf(b) / unit).toBeCloseTo(6, 6);
		expect(areaOf(c) / unit).toBeCloseTo(4, 6);
		expect(shared(a, b) / unit).toBeCloseTo(2, 6);
		expect(shared(b, c) / unit).toBeCloseTo(1, 6);
		expect(shared(a, c) / unit).toBeCloseTo(1.2, 6);
	});

	it("fits the circles inside the given width and height, centred", () => {
		const diagram = vennDiagram.create({
			sets: [{ size: 4 }, { size: 4 }],
			overlaps: { "A&B": 1 },
			width: 6,
			height: 4,
			center: { x: 3, y: -1 },
		});
		mount(diagram);
		const discs = discsOf(diagram);
		const left = Math.min(...discs.map((d) => d.center.x - d.radius));
		const right = Math.max(...discs.map((d) => d.center.x + d.radius));
		const top = Math.max(...discs.map((d) => d.center.y + d.radius));
		const bottom = Math.min(...discs.map((d) => d.center.y - d.radius));
		expect(right - left).toBeLessThanOrEqual(6 + 1e-9);
		expect(top - bottom).toBeLessThanOrEqual(4 + 1e-9);
		expect((left + right) / 2).toBeCloseTo(3, 9);
		expect((top + bottom) / 2).toBeCloseTo(-1, 9);
		// One of the two limits binds.
		expect(Math.max(right - left - 6, top - bottom - 4)).toBeCloseTo(0, 9);
	});

	it("accepts custom names and rejects unknown or repeated ones", () => {
		const named = vennDiagram.create({
			sets: [
				{ size: 4, name: "rain" },
				{ size: 4, name: "wind" },
			],
			overlaps: { "wind&rain": 1 },
		});
		mount(named);
		const [a, b] = discsOf(named) as [Disc, Disc];
		expect(shared(a, b) / (areaOf(a) / 4)).toBeCloseTo(1, 6);
		expect(() =>
			mount(
				vennDiagram.create({
					sets: [{ size: 1 }, { size: 1 }],
					overlaps: { "A&Z": 1 },
				}),
			),
		).toThrow(/overlap "A&Z"/);
		expect(() =>
			mount(
				vennDiagram.create({
					sets: [
						{ size: 1, name: "x" },
						{ size: 1, name: "x" },
					],
				}),
			),
		).toThrow(/distinct/);
	});

	it("labels with text and with a node", () => {
		const formula = group.create({});
		const diagram = vennDiagram.create({
			sets: [
				{ size: 4, label: "Rain" },
				{ size: 4, label: formula },
			],
			overlaps: { "A&B": 1 },
		});
		const { texts } = mount(diagram);
		expect(texts().map((t) => t.text)).toEqual(["Rain"]);
		expect(
			(formula as unknown as { parentNode: SceneNode | null }).parentNode,
		).not.toBeNull();
	});

	it("follows its sizes when they change", () => {
		const diagram = vennDiagram.create({
			sets: [{ size: 4 }, { size: 4 }],
			overlaps: { "A&B": 1 },
		});
		const { commit } = mount(diagram);
		diagram.set("sets", [{ size: 4 }, { size: 1 }]);
		commit();
		const [a, b] = discsOf(diagram) as [Disc, Disc];
		expect(areaOf(a) / areaOf(b)).toBeCloseTo(4, 6);
	});

	it("draws one set and none", () => {
		const one = vennDiagram.create({ sets: [{ size: 3 }] });
		mount(one);
		expect(discsOf(one)).toHaveLength(1);
		const none = vennDiagram.create({ sets: [] });
		mount(none);
		expect(discsOf(none)).toHaveLength(0);
	});
});

describe("vennRegion", () => {
	const sets = [{ size: 10 }, { size: 6 }, { size: 4 }];
	const overlaps = { "A&B": 2, "B&C": 1, "A&C": 1.2 };

	function regionsOf(
		...specs: [string[], "intersection" | "union" | "difference" | "only"][]
	) {
		const nodes = specs.map(([of, op]) => vennRegion.create({ of, op }));
		const diagram = vennDiagram.create({ sets, overlaps, children: nodes });
		mount(diagram);
		return { diagram, nodes, unit: areaOf(discsOf(diagram)[0] as Disc) / 10 };
	}

	it("fills exactly the shared area of two sets", () => {
		const { nodes, unit } = regionsOf([["A", "B"], "intersection"]);
		expect(regionArea(nodes[0] as SceneNode) / unit).toBeCloseTo(2, 1);
	});

	it("has the area of each boolean operation", () => {
		const { nodes, unit } = regionsOf(
			[["A", "B"], "union"],
			[["A", "B"], "difference"],
			[["B", "A"], "difference"],
			[["A"], "only"],
			[["A", "B", "C"], "union"],
		);
		const areas = nodes.map((node) => regionArea(node as SceneNode) / unit);
		expect(areas[0]).toBeCloseTo(10 + 6 - 2, 1);
		expect(areas[1]).toBeCloseTo(10 - 2, 1);
		expect(areas[2]).toBeCloseTo(6 - 2, 1);
		// A only: A less what B and C take off it, the part both share counted once.
		expect(areas[3]).toBeGreaterThan(0);
		expect(areas[3]).toBeLessThan(10 - 2);
		expect(areas[4]).toBeGreaterThan(14);
	});

	it("moves with the diagram as sizes change", () => {
		const region = vennRegion.create({ of: ["A", "B"] });
		const diagram = vennDiagram.create({
			sets: [{ size: 4 }, { size: 4 }],
			overlaps: { "A&B": 1 },
			children: [region],
		});
		const { commit } = mount(diagram);
		const unit = () => areaOf(discsOf(diagram)[0] as Disc) / 4;
		expect(regionArea(region) / unit()).toBeCloseTo(1, 1);
		diagram.set("overlaps", { "A&B": 2 });
		commit();
		expect(regionArea(region) / unit()).toBeCloseTo(2, 1);
	});

	it("needs a diagram and a known set", () => {
		expect(() => mount(vennRegion.create({ of: ["A"] }))).toThrow(
			/inside a VennDiagram/,
		);
		expect(() =>
			mount(
				vennDiagram.create({
					sets: [{ size: 1 }],
					children: [vennRegion.create({ of: ["Q"] })],
				}),
			),
		).toThrow(/no set named "Q"/);
	});
});
