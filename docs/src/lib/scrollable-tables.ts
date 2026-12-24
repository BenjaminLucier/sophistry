/**
 * Lets the keyboard scroll a table that is wider than the page. Not every browser focuses a
 * scrolling element by itself. A table that fits stays out of the tab order: the reference has
 * hundreds.
 */
export function watchTables(root: ParentNode) {
	const headings = [
		...root.querySelectorAll<HTMLElement>(".prose :is(h2, h3, h4)[id]"),
	];
	const observer = new ResizeObserver((entries) => {
		for (const { target } of entries) {
			if (target.scrollWidth <= target.clientWidth) {
				target.removeAttribute("tabindex");
				target.removeAttribute("aria-labelledby");
				continue;
			}
			target.setAttribute("tabindex", "0");
			const heading = headings.findLast(
				(h) =>
					h.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING,
			);
			if (heading) target.setAttribute("aria-labelledby", heading.id);
		}
	});
	for (const table of root.querySelectorAll(".prose table"))
		observer.observe(table);
}
