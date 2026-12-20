/**
 * Binding test DOM plumbing: re-exported from core's richer scene test
 * harness so all three suites patch globals the same way.
 */
export {
	type DomHarness,
	installDom,
	mountPoint,
} from "../../../core/src/scene/test-dom.js";
