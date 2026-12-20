/**
 * React binding test DOM plumbing; shared with the Solid binding test suite
 * so both harnesses patch the same globals the same way.
 */
export {
	type DomHarness,
	installDom,
	mountPoint,
} from "../../solidjs/src/test/dom.js";
