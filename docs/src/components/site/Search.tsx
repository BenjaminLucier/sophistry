/**
 * Site search: a button in the top bar and a modal dialog. The index (`/search-index.json`, built
 * from the same text as the Markdown twins) loads on first open, so a page that never searches
 * never downloads it.
 */
import MiniSearch, { type SearchResult } from "minisearch";
import { createSignal, For, onSettled, Show } from "solid-js";
import { SEARCH_OPTIONS } from "../../lib/search-options";

interface Hit {
	id: string;
	title: string;
	section: string;
	summary: string;
}

let index: Promise<MiniSearch> | undefined;
function loadIndex(): Promise<MiniSearch> {
	index ??= fetch("/search-index.json")
		.then((r) => {
			if (!r.ok) throw new Error(`search index: HTTP ${r.status}`);
			return r.text();
		})
		.then((json) => MiniSearch.loadJSON(json, SEARCH_OPTIONS))
		.catch((error) => {
			index = undefined; // so that the next search tries again
			throw error;
		});
	return index;
}

export function Search() {
	let dialog: HTMLDialogElement | undefined;
	let input: HTMLInputElement | undefined;
	const [query, setQuery] = createSignal("");
	const [hits, setHits] = createSignal<Hit[]>([]);
	const [active, setActive] = createSignal(0);
	const [state, setState] = createSignal<"loading" | "ready" | "failed">(
		"loading",
	);
	const mac =
		typeof navigator !== "undefined" &&
		/Mac|iPhone|iPad/.test(navigator.platform);

	const open = () => {
		if (!dialog || dialog.open) return;
		dialog.showModal();
		input?.select();
		void run(query());
	};

	const run = async (q: string) => {
		setQuery(q);
		setActive(0);
		if (q.trim().length < 2) setHits([]);
		let search: MiniSearch;
		try {
			search = await loadIndex();
			setState("ready");
		} catch {
			setState("failed");
			return;
		}
		if (q !== query() || q.trim().length < 2) return;
		setHits(
			search
				.search(q)
				.slice(0, 12)
				.map((r: SearchResult) => r as unknown as Hit),
		);
	};

	const go = (hit: Hit | undefined) => {
		if (hit) location.assign(hit.id);
	};

	const move = (step: number) => {
		const n = hits().length;
		const next = (active() + step + n) % n;
		setActive(next);
		// Focus stays in the input, so the browser does not scroll to the option.
		dialog
			?.querySelector(`#search-hit-${next}`)
			?.scrollIntoView({ block: "nearest" });
	};

	const onKey = (e: KeyboardEvent) => {
		const n = hits().length;
		if (e.key === "ArrowDown" && n) {
			e.preventDefault();
			move(1);
		} else if (e.key === "ArrowUp" && n) {
			e.preventDefault();
			move(-1);
		} else if (e.key === "Enter") {
			e.preventDefault();
			go(hits()[active()]);
		}
	};

	onSettled(() => {
		const shortcut = (e: KeyboardEvent) => {
			const typing = (e.target as HTMLElement | null)?.closest(
				"input, textarea, [contenteditable]",
			);
			if (
				(e.key === "k" && (e.metaKey || e.ctrlKey)) ||
				(e.key === "/" && !typing)
			) {
				e.preventDefault();
				open();
			}
		};
		addEventListener("keydown", shortcut);
		return () => removeEventListener("keydown", shortcut);
	});

	return (
		<>
			<button
				type="button"
				class="search-open"
				onClick={open}
				aria-keyshortcuts="Meta+K Control+K /"
			>
				<svg viewBox="0 0 20 20" aria-hidden="true">
					<circle cx="8.5" cy="8.5" r="5.5" />
					<path d="m13 13 4.5 4.5" />
				</svg>
				<span>Search</span>
				<kbd>{mac ? "⌘K" : "Ctrl K"}</kbd>
			</button>
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: a click on the backdrop closes the dialog; Escape does the same from the keyboard. */}
			<dialog
				ref={dialog}
				class="search-dialog"
				aria-label="Search the docs"
				onClick={(e) => {
					if (e.target === dialog) dialog?.close();
				}}
			>
				<div class="search-panel">
					<input
						ref={input}
						type="search"
						role="combobox"
						aria-expanded={hits().length > 0 ? "true" : "false"}
						placeholder="Search tours, gallery, recipes and reference"
						aria-label="Search"
						aria-controls="search-results"
						aria-activedescendant={
							hits().length ? `search-hit-${active()}` : undefined
						}
						autocomplete="off"
						spellcheck={false}
						value={query()}
						onInput={(e) => void run(e.currentTarget.value)}
						onKeyDown={onKey}
					/>
					<div role="status">
						<Show when={state() === "failed"}>
							<p class="search-note">
								Search could not load. Check your connection and type again.
							</p>
						</Show>
						<Show
							when={
								state() === "ready" &&
								query().trim().length >= 2 &&
								hits().length === 0
							}
						>
							<p class="search-note">
								Nothing matches “{query()}”. Try a shorter or different word.
							</p>
						</Show>
					</div>
					<div id="search-results" role="listbox" aria-label="Results">
						<For each={hits()}>
							{(hit, i) => (
								<div
									id={`search-hit-${i()}`}
									role="option"
									tabindex={-1}
									aria-selected={active() === i() ? "true" : "false"}
									onMouseMove={(e) => {
										// Scrolling under a still pointer also sends this event.
										if (e.movementX || e.movementY) setActive(i());
									}}
								>
									<a href={hit.id}>
										<span class="search-section">{hit.section}</span>
										<span class="search-title">{hit.title}</span>
										<span class="search-summary">{hit.summary}</span>
									</a>
								</div>
							)}
						</For>
					</div>
				</div>
			</dialog>
		</>
	);
}
