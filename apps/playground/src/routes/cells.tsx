import { Title } from "@solidjs/meta";
import { DemoFrame } from "../components/demo-frame";
import { CellsDemo } from "../demos/cells";

export default function CellsPage() {
	return (
		<>
			<Title>Cells — sophistry playground</Title>
			<DemoFrame
				title="Cell grid"
				blurb="Pick outcomes of two dice by tap or by keys; beside them, sixty seeded rolls."
				demo={CellsDemo}
			/>
		</>
	);
}
