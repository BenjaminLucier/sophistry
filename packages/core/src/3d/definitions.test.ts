import { describe, expect, it } from "vitest";
import * as root from "../index.js";

describe("3D definitions", () => {
	it("are exported from the root entry", () => {
		const names = Object.entries(root)
			.filter(
				([name, value]) =>
					(/3D$/.test(name) || name === "meshFaces") &&
					typeof value === "object" &&
					value !== null &&
					"create" in value,
			)
			.map(([name]) => name)
			.sort();
		expect(names).toEqual([
			"axes3D",
			"camera3D",
			"cone3D",
			"convexHull3D",
			"cube3D",
			"curve3D",
			"cylinder3D",
			"dodecahedron3D",
			"dot3D",
			"grid3D",
			"icosahedron3D",
			"label3D",
			"line3D",
			"meshFaces",
			"octahedron3D",
			"polygon3D",
			"polyhedron3D",
			"polyline3D",
			"prism3D",
			"rightAngle3D",
			"sphere3D",
			"surfaceGraph3D",
			"surfacePlot3D",
			"surfacePoint3D",
			"tangentPlane3D",
			"tetrahedron3D",
			"torus3D",
			"vector3D",
		]);
		expect(root.camera3D.container).toBe(true);
		expect(root.cube3D.name).toBe("Cube3D");
	});
});
