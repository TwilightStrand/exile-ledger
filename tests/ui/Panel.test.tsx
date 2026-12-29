import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type FilterLabelsByGame,
	parseFilterLabels,
} from "../../src/core/filterLabels";
import type { HistoryEntry } from "../../src/core/history";
import { en } from "../../src/core/i18n";
import {
	createMemoryLibrary,
	emptyLibrary,
	type LibrarySource,
	saveSearch,
} from "../../src/core/library";
import type { PinnedItem } from "../../src/core/pins";
import { type PriceHistory, searchKey } from "../../src/core/priceHistory";
import { QUERY_MAX_BYTES } from "../../src/core/query";
import type { StatLabelsByGame } from "../../src/core/searchNames";
import {
	createMemorySettings,
	parseSettings,
	type SettingsSource,
} from "../../src/core/settings";
import { createMemorySource, type Source } from "../../src/core/source";
import { OFF_STATUS, type SyncStatus } from "../../src/core/syncEngine";
import { THEMES } from "../../src/core/themes";
import { parseSearch } from "../../src/core/tradeApi";
import { parseTradeUrl } from "../../src/core/tradeUrl";
import { DEFAULT_UI_STATE, type UiState } from "../../src/core/uiState";
import type {
	ListingWatcher,
	SearchWatcher,
	Watcher,
} from "../../src/core/watchers";
import { createCaptureFeed } from "../../src/trade/captureFeed";
import { Panel, type PanelProps, type Reserve } from "../../src/ui/Panel";
import poe2Filters from "../fixtures/trade/poe2-filters.json";
import searchRequest from "../fixtures/trade/poe2-search-request.json";
import searchResponse from "../fixtures/trade/poe2-search-response.json";

const DEFAULT_FOLDER_NAME = en.bookmarks.defaultFolder;

const POE2_PAGE = "https://www.pathofexile.com/trade2/search/poe2/Dawn";

function pageAt(url: string) {
	return () => parseTradeUrl(new URL(url));
}

/** A captured search whose query is over the size cap. */
function oversizeFeed() {
	const feed = createCaptureFeed();
	const search = parseSearch(searchRequest, searchResponse);
	if (!search) throw new Error("fixture did not parse");
	feed.push({
		kind: "search",
		game: "poe2",
		realm: "poe2",
		league: "Standard",
		search: {
			...search,
			query: { query: { term: "x".repeat(QUERY_MAX_BYTES) } },
		},
	});
	return feed;
}

function capturedFeed() {
	const feed = createCaptureFeed();
	const search = parseSearch(searchRequest, searchResponse);
	if (!search) throw new Error("fixture did not parse");
	feed.push({
		kind: "search",
		game: "poe2",
		realm: "poe2",
		league: "Standard",
		search,
	});
	return feed;
}

let n = 0;
async function mount(overrides: Partial<PanelProps> = {}) {
	const root = document.createElement("div");
	document.body.append(root);
	const props: PanelProps = {
		feed: createCaptureFeed(),
		settings: createMemorySettings(),
		library: createMemoryLibrary(),
		page: pageAt(POE2_PAGE),
		navigate: () => {},
		now: () => 1000,
		newId: () => `id${++n}`,
		...overrides,
	};
	await act(async () => {
		render(<Panel {...props} />, root);
	});
	return root;
}

const sideOf = (root: HTMLElement) =>
	root.querySelector("aside")?.getAttribute("data-side");
const searchCard = (root: HTMLElement) =>
	root.querySelector("[data-testid=current-search]");
const button = (root: HTMLElement, label: string) =>
	[...root.querySelectorAll<HTMLButtonElement>("button")].find(
		(b) =>
			b.getAttribute("aria-label") === label || b.textContent?.trim() === label,
	);
const treeText = (root: HTMLElement) =>
	root.querySelector("[role=tabpanel]")?.textContent ?? "";

beforeEach(() => {
	document.body.innerHTML = "";
});

describe("Panel first paint", () => {
	it("paints the stored theme on the first render when settings are passed in", () => {
		const root = document.createElement("div");
		document.body.append(root);
		const settings = createMemorySettings({ theme: "bone" });
		render(
			<Panel
				feed={createCaptureFeed()}
				settings={settings}
				initialSettings={parseSettings({ theme: "bone" })}
				library={createMemoryLibrary()}
				page={pageAt(POE2_PAGE)}
			/>,
			root,
		);
		const aside = root.querySelector("aside");
		expect(aside?.style.getPropertyValue("--color-ledger-panel")).toBe(
			THEMES.bone.colors.panel,
		);
		render(null, root);
	});
});

describe("Panel header", () => {
	it("opens the settings page from the header", async () => {
		let opened = false;
		const root = await mount({
			onOpenSettings: () => {
				opened = true;
			},
		});
		const header = root.querySelector<HTMLElement>("header");
		if (!header) throw new Error("no header");
		await act(async () => button(header, "Open settings")?.click());
		expect(opened).toBe(true);
	});
});

describe("Panel density", () => {
	it("marks the panel compact so rows shrink, and follows the setting", async () => {
		const settings = createMemorySettings({ compact: true });
		const root = await mount({ settings });
		const aside = root.querySelector("aside");
		expect(aside?.getAttribute("data-density")).toBe("compact");
		await act(() => settings.save({ compact: false }));
		expect(aside?.hasAttribute("data-density")).toBe(false);
	});
});

describe("Panel side", () => {
	it("docks left when nothing is configured", async () => {
		expect(sideOf(await mount())).toBe("left");
	});

	it("uses the stored side and follows changes", async () => {
		const settings: SettingsSource = createMemorySettings({
			panelSide: "right",
		});
		const root = await mount({ settings });
		expect(sideOf(root)).toBe("right");
		await act(() => settings.save({ panelSide: "left" }));
		expect(sideOf(root)).toBe("left");
	});
});

describe("Panel theme", () => {
	const token = (root: HTMLElement, name: string) =>
		root
			.querySelector("aside")
			?.style.getPropertyValue(`--color-ledger-${name}`);

	it("applies the stored theme and follows changes without a reload", async () => {
		const settings = createMemorySettings({ theme: "azure" });
		const root = await mount({ settings });
		expect(token(root, "gold")).toBe(THEMES.azure.colors.gold);
		expect(root.querySelector("aside")?.style.colorScheme).toBe("dark");
		await act(() => settings.save({ theme: "bone" }));
		expect(token(root, "gold")).toBe(THEMES.bone.colors.gold);
		expect(token(root, "panel")).toBe(THEMES.bone.colors.panel);
		expect(root.querySelector("aside")?.style.colorScheme).toBe("light");
	});
});

describe("Panel current search", () => {
	it("works with no search captured", async () => {
		const root = await mount();
		expect(searchCard(root)?.textContent).toContain(
			"Run a search on the trade site",
		);
		expect(treeText(root)).toContain("No bookmarks yet");
	});

	it("shows a captured search", async () => {
		const root = await mount({ feed: capturedFeed() });
		expect(searchCard(root)?.textContent).toContain("Body Armour");
		expect(searchCard(root)?.textContent).toContain("10,000 results");
		expect(
			searchCard(root)?.querySelector("[aria-label='Search problems']"),
		).toBeNull();
	});

	it("warns about a search that cannot match", async () => {
		const feed = createCaptureFeed();
		feed.push({
			kind: "search",
			game: "poe1",
			realm: null,
			league: "Standard",
			search: {
				query: {
					query: {
						type: "Empower Support",
						filters: {
							misc_filters: {
								filters: {
									gem_level: { min: 4 },
									corrupted: { option: "false" },
								},
							},
						},
					},
				},
				searchId: "q1",
				total: 0,
				resultIds: [],
			},
		});
		const root = await mount({ feed });
		const problems = searchCard(root)?.querySelector(
			"[aria-label='Search problems']",
		);
		expect(problems?.textContent).toContain(
			"Empower gems only go above level 3",
		);
	});
});

describe("Panel bookmarks", () => {
	it("saves the current search and lists it", async () => {
		const library = createMemoryLibrary();
		const root = await mount({ feed: capturedFeed(), library });

		await act(async () => button(root, "Save search")?.click());

		const stored = await library.load();
		expect(stored.bookmarks).toHaveLength(1);
		expect(stored.bookmarks[0]).toMatchObject({
			name: "Body Armour",
			game: "poe2",
			league: "Standard",
			searchId: searchResponse.id,
		});
		expect(treeText(root)).toContain(DEFAULT_FOLDER_NAME);
		expect(treeText(root)).toContain("Body Armour");
		expect(searchCard(root)?.textContent).toContain("Saved to bookmarks");
		expect(button(root, "Save search")).toBeUndefined();
	});

	it("saves next to the bookmark last opened", async () => {
		const opened = saveSearch(
			{
				...emptyLibrary(),
				folders: [
					{
						id: "sceptre",
						parentId: null,
						name: "Sceptre",
						game: "poe2",
						order: 0,
						archived: false,
						updatedAt: 0,
					},
				],
			},
			{
				game: "poe2",
				league: "Standard",
				name: "Rattling Sceptre",
				query: { query: { type: "Rattling Sceptre" } },
				searchId: "sceptre-search",
				live: false,
				folderId: "sceptre",
			},
			{ now: 1, newId: () => `lf${++n}` },
		);
		const library = createMemoryLibrary(opened.library);
		const uiState = createMemorySource<UiState>(DEFAULT_UI_STATE);
		const root = await mount({
			feed: capturedFeed(),
			library,
			uiState,
			navigate: () => {},
		});
		const link = [...root.querySelectorAll("a")].find((a) =>
			a.textContent?.startsWith("Rattling Sceptre"),
		);
		link?.addEventListener("click", (e) => e.preventDefault());
		await act(async () => link?.click());
		expect((await uiState.load()).lastFolders).toEqual({ poe2: "sceptre" });

		await act(async () => button(root, "Save search")?.click());

		const saved = (await library.load()).bookmarks.find(
			(b) => b.searchId === searchResponse.id,
		);
		expect(saved?.folderId).toBe("sceptre");
	});

	it("links to the query in the open page's league", async () => {
		const library = createMemoryLibrary();
		const root = await mount({ feed: capturedFeed(), library });
		await act(async () => button(root, "Save search")?.click());

		const href = root.querySelector("nav a")?.getAttribute("href") ?? "";
		const url = new URL(href);
		expect(url.pathname).toBe("/trade2/search/poe2/Dawn");
		expect(JSON.parse(url.searchParams.get("q") ?? "")).toEqual(searchRequest);
	});

	it("shows only the open game's bookmarks", async () => {
		const { library } = saveSearch(
			emptyLibrary(),
			{
				game: "poe1",
				league: "Standard",
				name: "Tabula Rasa",
				query: { query: { name: "Tabula Rasa" } },
				searchId: null,
				live: false,
			},
			{ now: 1, newId: () => `p${++n}` },
		);
		const source: LibrarySource = createMemoryLibrary(library);

		const onPoe2 = await mount({ library: source });
		expect(treeText(onPoe2)).not.toContain("Tabula Rasa");

		const onPoe1 = await mount({
			library: source,
			page: pageAt("https://www.pathofexile.com/trade/search/Standard"),
		});
		expect(treeText(onPoe1)).toContain("Tabula Rasa");
	});

	it("renames a bookmark", async () => {
		const library = createMemoryLibrary();
		const root = await mount({ feed: capturedFeed(), library });
		await act(async () => button(root, "Save search")?.click());

		await act(async () => button(root, "Rename Body Armour")?.click());
		const input = root.querySelector<HTMLInputElement>(
			"input[aria-label='Bookmark name']",
		);
		if (!input) throw new Error("no rename field");
		expect(document.activeElement).toBe(input);
		input.value = "Chest upgrades";
		await act(async () => {
			input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
		});

		expect((await library.load()).bookmarks[0]?.name).toBe("Chest upgrades");
		expect(treeText(root)).toContain("Chest upgrades");
	});

	it("collapses a folder and keeps its rows out of the tab order", async () => {
		const library = createMemoryLibrary();
		const root = await mount({ feed: capturedFeed(), library });
		await act(async () => button(root, "Save search")?.click());

		const folder = root.querySelector<HTMLButtonElement>(
			"nav button[aria-expanded]",
		);
		await act(async () => folder?.click());
		expect(folder?.getAttribute("aria-expanded")).toBe("false");
		expect(
			folder
				?.closest("li")
				?.querySelector(":scope > div.grid")
				?.hasAttribute("inert"),
		).toBe(true);
	});

	it("deletes a bookmark after confirming", async () => {
		const library = createMemoryLibrary();
		const root = await mount({ feed: capturedFeed(), library });
		await act(async () => button(root, "Save search")?.click());

		await act(async () => button(root, "Delete Body Armour")?.click());
		expect(treeText(root)).toContain("Delete “Body Armour”?");
		await act(async () => button(root, "Delete")?.click());

		const stored = await library.load();
		expect(stored.bookmarks).toEqual([]);
		expect(stored.tombstones).toHaveLength(1);
		expect(treeText(root)).not.toContain("Body Armour");
		expect(treeText(root)).toContain(DEFAULT_FOLDER_NAME);
	});
});

describe("Panel folders", () => {
	async function typeName(root: HTMLElement, label: string, name: string) {
		const input = root.querySelector<HTMLInputElement>(
			`input[aria-label='${label}']`,
		);
		if (!input) throw new Error(`no ${label} field`);
		input.value = name;
		await act(async () => {
			input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
		});
	}

	it("creates a folder and a subfolder", async () => {
		const library = createMemoryLibrary();
		const root = await mount({ library });

		await act(async () => button(root, "New folder")?.click());
		await typeName(root, "New folder name", "Gear");
		await act(async () => button(root, "New folder in Gear")?.click());
		await typeName(root, "New folder name", "Rings");

		const { folders } = await library.load();
		const gear = folders.find((f) => f.name === "Gear");
		expect(gear).toMatchObject({ parentId: null, game: "poe2" });
		expect(folders.find((f) => f.name === "Rings")?.parentId).toBe(gear?.id);
		expect(treeText(root)).toContain("Rings");
	});

	it("shows what a folder delete takes with it", async () => {
		const library = createMemoryLibrary();
		const root = await mount({ feed: capturedFeed(), library });
		await act(async () => button(root, "Save search")?.click());

		await act(async () =>
			button(root, `Delete ${DEFAULT_FOLDER_NAME}`)?.click(),
		);
		expect(treeText(root)).toContain(
			`Delete “${DEFAULT_FOLDER_NAME}” and its 1 bookmark?`,
		);
		await act(async () => button(root, "Delete")?.click());
		expect(await library.load()).toMatchObject({ folders: [], bookmarks: [] });
	});

	it("archives a folder and restores it", async () => {
		const library = createMemoryLibrary();
		const root = await mount({ feed: capturedFeed(), library });
		await act(async () => button(root, "Save search")?.click());

		await act(async () =>
			button(root, `Archive ${DEFAULT_FOLDER_NAME}`)?.click(),
		);
		expect(root.querySelector("nav")).toBeNull();
		await act(async () =>
			[...root.querySelectorAll("button")]
				.find((b) => b.textContent?.startsWith("Archived"))
				?.click(),
		);
		await act(async () =>
			button(root, `Restore ${DEFAULT_FOLDER_NAME}`)?.click(),
		);
		expect((await library.load()).folders[0]?.archived).toBe(false);
		expect(treeText(root)).toContain("Body Armour");
	});

	it("remembers collapsed folders in the UI state", async () => {
		const uiState = createMemorySource<UiState>({
			...DEFAULT_UI_STATE,
			collapsed: [],
			panelOpen: true,
		});
		const library = createMemoryLibrary();
		const root = await mount({ feed: capturedFeed(), library, uiState });
		await act(async () => button(root, "Save search")?.click());

		await act(async () =>
			root
				.querySelector<HTMLButtonElement>("nav button[aria-expanded]")
				?.click(),
		);
		const folderId = (await library.load()).folders[0]?.id;
		expect((await uiState.load()).collapsed).toEqual([folderId]);
	});
});

describe("Panel ordering and icons", () => {
	function twoBookmarks() {
		let lib = emptyLibrary();
		for (const name of ["First", "Second"]) {
			lib = saveSearch(
				lib,
				{
					game: "poe2",
					league: "Standard",
					name,
					query: { query: { term: name } },
					searchId: name,
					live: false,
				},
				{ now: 1, newId: () => `k${++n}` },
			).library;
		}
		return createMemoryLibrary(lib);
	}

	it("moves a bookmark down with Alt+ArrowDown", async () => {
		const library = twoBookmarks();
		const root = await mount({ library });
		const first = [...root.querySelectorAll("nav a")].find((a) =>
			a.textContent?.startsWith("First"),
		);
		await act(async () => {
			first?.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "ArrowDown",
					altKey: true,
					bubbles: true,
				}),
			);
		});
		const names = [...root.querySelectorAll("nav a")].map((a) => a.textContent);
		expect(names).toEqual(["Second", "First"]);
		const stored = (await library.load()).bookmarks.sort(
			(a, b) => a.order - b.order,
		);
		expect(stored.map((b) => b.name)).toEqual(["Second", "First"]);
	});

	it("sets a folder icon", async () => {
		const library = twoBookmarks();
		const root = await mount({ library });
		await act(async () =>
			button(root, `Change icon of ${DEFAULT_FOLDER_NAME}`)?.click(),
		);
		await act(async () => button(root, "Ring")?.click());
		expect((await library.load()).folders[0]?.icon).toBe("ring");
		expect(
			root.querySelector(`fieldset[aria-label="${en.bookmarks.folderIcon}"]`),
		).toBeNull();
	});
});

describe("Panel history", () => {
	const tabButton = (root: HTMLElement, name: string) =>
		[...root.querySelectorAll<HTMLButtonElement>("[role=tab]")].find((t) =>
			t.textContent?.startsWith(name),
		);

	function historySource() {
		const entry = (
			id: string,
			game: HistoryEntry["game"],
			term: string,
			at: number,
		): HistoryEntry => ({
			id,
			game,
			league: "Standard",
			query: { query: { term } },
			searchId: `s-${id}`,
			total: 42,
			at,
		});
		return createMemorySource<HistoryEntry[]>([
			entry("a", "poe2", "Hatungo Garb", 900),
			entry("b", "poe1", "Tabula Rasa", 950),
		]);
	}

	it("lists the open game's searches and saves one as a bookmark", async () => {
		const library = createMemoryLibrary();
		const root = await mount({ library, history: historySource() });
		await act(async () => tabButton(root, "History")?.click());

		expect(treeText(root)).toContain("Hatungo Garb");
		expect(treeText(root)).toContain("42 results");
		expect(treeText(root)).not.toContain("Tabula Rasa");

		await act(async () =>
			button(root, "Save Hatungo Garb as bookmark")?.click(),
		);
		expect((await library.load()).bookmarks.map((b) => b.searchId)).toEqual([
			"s-a",
		]);
		expect(button(root, "Save Hatungo Garb as bookmark")).toBeUndefined();
	});

	it("clears only the open game's history", async () => {
		const history = historySource();
		const root = await mount({ history });
		await act(async () => tabButton(root, "History")?.click());
		await act(async () => button(root, "Clear history")?.click());
		expect((await history.load()).map((h) => h.game)).toEqual(["poe1"]);
		expect(treeText(root)).toContain("No history yet");
	});
});

describe("Panel layout and sharing", () => {
	it("copies a folder's share string", async () => {
		const copies: string[] = [];
		const root = await mount({
			feed: capturedFeed(),
			copyText: async (text) => {
				copies.push(text);
			},
		});
		await act(async () => button(root, "Save search")?.click());
		await act(async () =>
			button(root, `Copy share string for ${DEFAULT_FOLDER_NAME}`)?.click(),
		);
		expect(copies[0]).toMatch(/^EL1:/);
	});

	it("reserves page space only in push mode while open", async () => {
		const reserves: Reserve[] = [];
		const settings = createMemorySettings({
			panelMode: "push",
			panelWidth: 25,
		});
		const root = await mount({ settings, onReserve: (r) => reserves.push(r) });
		expect(reserves.at(-1)).toEqual({
			side: "left",
			width: "clamp(260px, 25vw, 640px)",
			resizing: false,
		});
		await act(async () => button(root, "Collapse Exile Ledger")?.click());
		expect(reserves.at(-1)).toEqual({
			side: "left",
			width: null,
			resizing: false,
		});
	});

	it("resizes from the keyboard and remembers the open state", async () => {
		const settings = createMemorySettings();
		const uiState = createMemorySource<UiState>({
			...DEFAULT_UI_STATE,
			collapsed: [],
			panelOpen: true,
		});
		const root = await mount({ settings, uiState });
		const handle = root.querySelector("[role=separator]");
		const saves = vi.spyOn(settings, "save");
		for (let i = 0; i < 3; i++) {
			await act(async () => {
				handle?.dispatchEvent(
					new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
				);
			});
		}
		expect(handle?.getAttribute("aria-valuenow")).toBe("23");
		await vi.waitFor(async () =>
			expect((await settings.load()).panelWidth).toBe(23),
		);
		expect(saves).toHaveBeenCalledTimes(1);
		await act(async () => button(root, "Collapse Exile Ledger")?.click());
		expect((await uiState.load()).panelOpen).toBe(false);
	});

	it("sizes and resizes in pixels when the unit is px", async () => {
		const reserves: Reserve[] = [];
		const settings = createMemorySettings({
			panelMode: "push",
			panelWidthUnit: "px",
			panelWidthPx: 400,
		});
		const root = await mount({ settings, onReserve: (r) => reserves.push(r) });
		expect(reserves.at(-1)).toEqual({
			side: "left",
			width: "400px",
			resizing: false,
		});
		const handle = root.querySelector("[role=separator]");
		expect(handle?.getAttribute("aria-valuetext")).toBe("400 px");
		await act(async () => {
			handle?.dispatchEvent(
				new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
			);
		});
		expect(handle?.getAttribute("aria-valuenow")).toBe("420");
		await vi.waitFor(async () =>
			expect((await settings.load()).panelWidthPx).toBe(420),
		);
		expect((await settings.load()).panelWidth).toBe(20);
	});
});

describe("Panel pins", () => {
	it("lists pins, jumps to them and unpins", async () => {
		const pins = createMemorySource<PinnedItem[]>([
			{
				id: "r1",
				name: "Viper Wrap",
				baseType: "Hatungo Garb",
				price: { amount: 2, currency: "divine" },
				pinnedAt: 1,
			},
		]);
		const jumps: string[] = [];
		const root = await mount({
			pins,
			onJumpToPin: (id) => {
				jumps.push(id);
				return false;
			},
		});
		const pinnedTab = [
			...root.querySelectorAll<HTMLButtonElement>("[role=tab]"),
		].find((t) => t.textContent?.startsWith("Pinned"));
		expect(pinnedTab?.textContent).toBe("Pinned1");
		await act(async () => pinnedTab?.click());

		await act(async () =>
			button(root, "Viper Wrap Hatungo Garb2 divine")?.click(),
		);
		expect(jumps).toEqual(["r1"]);
		expect(treeText(root)).toContain("Not on this page any more");

		await act(async () => button(root, "Unpin Viper Wrap")?.click());
		expect(await pins.load()).toEqual([]);
	});
});

describe("Panel tabs and collapse", () => {
	const tab = (root: HTMLElement, name: string) =>
		[...root.querySelectorAll<HTMLButtonElement>("[role=tab]")].find((t) =>
			t.textContent?.startsWith(name),
		);

	it("switches to history", async () => {
		const root = await mount();
		expect(tab(root, "Bookmarks")?.getAttribute("aria-selected")).toBe("true");
		await act(async () => tab(root, "History")?.click());
		expect(treeText(root)).toContain("No history yet");
	});

	it("collapses to an edge tab and expands again", async () => {
		const root = await mount();
		await act(async () => button(root, "Collapse Exile Ledger")?.click());
		expect(root.querySelector("#exile-ledger-panel")).toBeNull();
		await act(async () => button(root, "Expand Exile Ledger")?.click());
		expect(root.querySelector("#exile-ledger-panel")).not.toBeNull();
	});
});

describe("bookmark extras", () => {
	const savedBookmark = (league = "Standard") =>
		saveSearch(
			emptyLibrary(),
			{
				game: "poe2",
				league,
				name: "Old search",
				query: { query: { term: "old" } },
				searchId: "old-id",
				live: false,
			},
			{ now: 1, newId: () => `b${++n}` },
		).library;

	it("marks a bookmark done and back", async () => {
		const library = createMemoryLibrary(savedBookmark());
		const root = await mount({ library });
		await act(async () => button(root, "Mark Old search done")?.click());
		expect((await library.load()).bookmarks[0]?.done).toBe(true);
		expect(root.querySelector("nav a .line-through")).not.toBeNull();
		await act(async () => button(root, "Mark Old search not done")?.click());
		expect((await library.load()).bookmarks[0]?.done).toBe(false);
	});

	it("overwrites only after confirming, and only with a search open", async () => {
		const without = await mount({
			library: createMemoryLibrary(savedBookmark()),
		});
		expect(
			button(without, "Replace Old search with the current search"),
		).toBeUndefined();

		const library = createMemoryLibrary(savedBookmark());
		const root = await mount({ feed: capturedFeed(), library });
		await act(async () =>
			button(root, "Replace Old search with the current search")?.click(),
		);
		expect((await library.load()).bookmarks[0]?.searchId).toBe("old-id");
		await act(async () => button(root, "Replace")?.click());
		const after = (await library.load()).bookmarks[0];
		expect(after?.name).toBe("Old search");
		expect(after?.query).toEqual(searchRequest);
		expect(after?.searchId).not.toBe("old-id");
	});

	it("moves a folder to another league and says how many moved", async () => {
		const library = createMemoryLibrary(savedBookmark());
		const root = await mount({ library });
		await act(async () =>
			button(root, `More for ${DEFAULT_FOLDER_NAME}`)?.click(),
		);
		await act(async () => button(root, "Change league")?.click());
		const input = root.querySelector<HTMLInputElement>(
			"input[aria-label='League']",
		);
		if (!input) throw new Error("no league field");
		input.value = "Dawn";
		await act(async () => {
			input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
		});
		expect((await library.load()).bookmarks[0]?.league).toBe("Dawn");
		expect(root.querySelector("[role=status]")?.textContent).toBe(
			"Moved 1 bookmark to Dawn.",
		);
	});

	it("marks a whole folder done", async () => {
		const library = createMemoryLibrary(savedBookmark());
		const root = await mount({ library });
		await act(async () =>
			button(root, `More for ${DEFAULT_FOLDER_NAME}`)?.click(),
		);
		await act(async () => button(root, "Mark all done")?.click());
		expect((await library.load()).bookmarks.every((b) => b.done)).toBe(true);
	});
});

describe("watchers tab", () => {
	const listing: ListingWatcher = {
		kind: "listing",
		id: "w1",
		origin: "https://www.pathofexile.com",
		game: "poe2",
		realm: "poe2",
		league: "Dawn",
		intervalMin: 5,
		createdAt: 0,
		lastCheckedAt: 400,
		failures: 0,
		retryAt: null,
		searchId: "s1",
		itemId: "i1",
		name: "Viper Wrap Hatungo Garb",
		seller: "Seller#0000",
		price: { amount: 8, currency: "exalted" },
		previousPrice: { amount: 10, currency: "exalted" },
		status: "listed",
		changedAt: 400,
	};
	const search: SearchWatcher = {
		...listing,
		kind: "search",
		id: "w2",
		bookmarkId: null,
		name: "Life rings",
		query: { query: { term: "ring" } },
		seenIds: ["a", "b"],
		newIds: ["c"],
		total: 40,
	};
	const tab = (root: HTMLElement) =>
		root.querySelector<HTMLButtonElement>("#exile-ledger-tab-watchers");

	it("lists watched listings with their price change", async () => {
		const root = await mount({
			watchers: createMemorySource<Watcher[]>([listing]),
		});
		await act(async () => tab(root)?.click());
		expect(treeText(root)).toContain("Viper Wrap Hatungo Garb");
		expect(treeText(root)).toContain("10 exalted → 8 exalted");
		expect(root.querySelector("[role=alert]")).toBeNull();
	});

	it("asks for access when the background may not check", async () => {
		let opened = false;
		const root = await mount({
			watchers: createMemorySource<Watcher[]>([listing]),
			tradeAccess: createMemorySource(false),
			onOpenSettings: () => {
				opened = true;
			},
		});
		await act(async () => tab(root)?.click());
		const panel = root.querySelector<HTMLElement>("[role=tabpanel]");
		if (!panel) throw new Error("no tab panel");
		await act(async () => button(panel, "Open settings")?.click());
		expect(opened).toBe(true);
	});

	it("opens a search watcher and marks its new results seen", async () => {
		const watchers = createMemorySource<Watcher[]>([search, listing]);
		const visited: string[] = [];
		const root = await mount({
			watchers,
			navigate: (href) => visited.push(href),
		});
		await act(async () => tab(root)?.click());
		expect(treeText(root)).toContain("1 new");
		const open = [...root.querySelectorAll("button")].find((b) =>
			b.textContent?.includes("Life rings"),
		);
		await act(async () => open?.click());
		const [stored] = await watchers.load();
		expect(stored?.kind === "search" && stored.newIds).toEqual([]);
		expect(visited[0]).toMatch(
			/^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/Dawn\?q=/,
		);
	});

	it("stops watching", async () => {
		const watchers = createMemorySource<Watcher[]>([listing]);
		const root = await mount({ watchers });
		await act(async () => tab(root)?.click());
		await act(async () =>
			button(root, "Stop watching Viper Wrap Hatungo Garb")?.click(),
		);
		expect(await watchers.load()).toEqual([]);
	});
});

describe("search watchers from bookmarks", () => {
	it("watches a bookmark's search in the page's league and toggles off", async () => {
		const { library } = saveSearch(
			emptyLibrary(),
			{
				game: "poe2",
				league: "Standard",
				name: "Life rings",
				query: { query: { term: "ring" } },
				searchId: "r1",
				live: false,
			},
			{ now: 1, newId: () => `sw${++n}` },
		);
		const watchers = createMemorySource<Watcher[]>([]);
		const root = await mount({
			library: createMemoryLibrary(library),
			watchers,
		});
		await act(async () =>
			button(root, "Watch Life rings for new results")?.click(),
		);
		const [made] = await watchers.load();
		expect(made).toMatchObject({
			kind: "search",
			name: "Life rings",
			league: "Dawn",
			realm: "poe2",
			origin: "https://www.pathofexile.com",
			intervalMin: 5,
		});
		await act(async () =>
			button(root, "Stop watching Life rings for new results")?.click(),
		);
		expect(await watchers.load()).toEqual([]);
	});
});

describe("deleting watched bookmarks", () => {
	it("stops the search watchers of every bookmark in a deleted folder", async () => {
		const { library, bookmark } = saveSearch(
			emptyLibrary(),
			{
				game: "poe2",
				league: "Standard",
				name: "Life rings",
				query: { query: { term: "ring" } },
				searchId: "r1",
				live: false,
			},
			{ now: 1, newId: () => `del${++n}` },
		);
		const watchers = createMemorySource<Watcher[]>([]);
		const root = await mount({
			library: createMemoryLibrary(library),
			watchers,
		});
		await act(async () =>
			button(root, "Watch Life rings for new results")?.click(),
		);
		expect((await watchers.load())[0]).toMatchObject({
			bookmarkId: bookmark.id,
		});
		await act(async () =>
			button(root, `Delete ${DEFAULT_FOLDER_NAME}`)?.click(),
		);
		await act(async () => button(root, "Delete")?.click());
		expect(await watchers.load()).toEqual([]);
	});
});

describe("folder menu focus", () => {
	it("returns focus to the menu button after Enter or Escape in the league field", async () => {
		for (const key of ["Enter", "Escape"]) {
			document.body.innerHTML = "";
			const { library } = saveSearch(
				emptyLibrary(),
				{
					game: "poe2",
					league: "Standard",
					name: "Rings",
					query: { query: { term: "ring" } },
					searchId: "r",
					live: false,
				},
				{ now: 1, newId: () => `fm${++n}` },
			);
			const root = await mount({ library: createMemoryLibrary(library) });
			const more = button(root, `More for ${DEFAULT_FOLDER_NAME}`);
			await act(async () => more?.click());
			await act(async () => button(root, "Change league")?.click());
			const input = root.querySelector<HTMLInputElement>(
				"input[aria-label='League']",
			);
			if (!input) throw new Error("no league field");
			await act(async () => {
				input.dispatchEvent(new KeyboardEvent("keydown", { key }));
			});
			expect(document.activeElement, key).toBe(more);
		}
	});
});

describe("league field blur", () => {
	it("cancels instead of moving the folder", async () => {
		const { library } = saveSearch(
			emptyLibrary(),
			{
				game: "poe2",
				league: "Standard",
				name: "Rings",
				query: { query: { term: "ring" } },
				searchId: "r",
				live: false,
			},
			{ now: 1, newId: () => `lb${++n}` },
		);
		const source = createMemoryLibrary(library);
		const root = await mount({ library: source });
		await act(async () =>
			button(root, `More for ${DEFAULT_FOLDER_NAME}`)?.click(),
		);
		await act(async () => button(root, "Change league")?.click());
		const input = root.querySelector<HTMLInputElement>(
			"input[aria-label='League']",
		);
		if (!input) throw new Error("no league field");
		input.value = "Daw";
		await act(async () => {
			input.dispatchEvent(new FocusEvent("blur"));
		});
		expect((await source.load()).bookmarks[0]?.league).toBe("Standard");
	});
});

describe("Panel failed library writes", () => {
	function failingLibrary(message: string): LibrarySource {
		const library = createMemoryLibrary();
		return { ...library, update: () => Promise.reject(new Error(message)) };
	}

	it("says a change was not saved, and can be dismissed", async () => {
		const root = await mount({
			feed: capturedFeed(),
			library: failingLibrary("QUOTA_BYTES quota exceeded"),
		});
		expect(root.querySelector("[role=alert]")).toBeNull();

		await act(async () => button(root, "Save search")?.click());

		expect(root.querySelector("[role=alert]")?.textContent).toContain(
			en.panel.saveFailed,
		);
		await act(async () => button(root, en.panel.dismiss)?.click());
		expect(root.querySelector("[role=alert]")).toBeNull();
		expect(document.activeElement?.getAttribute("role")).toBe("tab");
		expect(root.contains(document.activeElement)).toBe(true);
	});

	it("clears a failed-save notice once a later write works", async () => {
		const library = createMemoryLibrary();
		let fail = true;
		const flaky: LibrarySource = {
			...library,
			update: (change) =>
				fail ? Promise.reject(new Error("quota")) : library.update(change),
		};
		const root = await mount({ feed: capturedFeed(), library: flaky });
		await act(async () => button(root, "Save search")?.click());
		expect(root.querySelector("[role=alert]")).not.toBeNull();

		fail = false;
		await act(async () => button(root, "Save search")?.click());
		expect(root.querySelector("[role=alert]")).toBeNull();
		expect((await library.load()).bookmarks).toHaveLength(1);
	});

	it("keeps the reload notice after a later write works", async () => {
		const library = createMemoryLibrary();
		let fail = true;
		const flaky: LibrarySource = {
			...library,
			update: (change) =>
				fail
					? Promise.reject(new Error("Extension context invalidated."))
					: library.update(change),
		};
		const root = await mount({ feed: capturedFeed(), library: flaky });
		await act(async () => button(root, "Save search")?.click());
		fail = false;
		await act(async () => button(root, "Save search")?.click());
		expect(root.querySelector("[role=alert]")?.textContent).toContain(
			en.panel.reloadNeeded,
		);
	});

	it("refuses to save a search over the size cap, and says why", async () => {
		const library = createMemoryLibrary();
		const root = await mount({ feed: oversizeFeed(), library });

		await act(async () => button(root, "Save search")?.click());

		expect(root.querySelector("[role=alert]")?.textContent).toContain(
			en.panel.queryTooLarge,
		);
		expect((await library.load()).bookmarks).toHaveLength(0);
	});

	it("refuses to overwrite a bookmark with an over-size search, leaving its watcher alone", async () => {
		const { library: seeded } = saveSearch(
			emptyLibrary(),
			{
				game: "poe2",
				league: "Standard",
				name: "Old search",
				query: { query: { term: "old" } },
				searchId: "old-id",
				live: false,
			},
			{ now: 1, newId: () => `ov${++n}` },
		);
		const library = createMemoryLibrary(seeded);
		const watchers = createMemorySource<Watcher[]>([]);
		const root = await mount({ feed: oversizeFeed(), library, watchers });
		await act(async () =>
			button(root, "Watch Old search for new results")?.click(),
		);
		const watchedBefore = await watchers.load();
		expect(watchedBefore).toHaveLength(1);

		await act(async () =>
			button(root, "Replace Old search with the current search")?.click(),
		);
		await act(async () => button(root, "Replace")?.click());

		expect(root.querySelector("[role=alert]")?.textContent).toContain(
			en.panel.queryTooLarge,
		);
		expect(await library.load()).toEqual(seeded);
		expect(await watchers.load()).toEqual(watchedBefore);
	});

	it("refuses to save an over-size search from history", async () => {
		const library = createMemoryLibrary();
		const history = createMemorySource<HistoryEntry[]>([
			{
				id: "h",
				game: "poe2",
				league: "Standard",
				query: { query: { term: "x".repeat(QUERY_MAX_BYTES) } },
				searchId: "s-h",
				total: 1,
				at: 900,
			},
		]);
		const root = await mount({ library, history });
		await act(async () =>
			[...root.querySelectorAll<HTMLButtonElement>("[role=tab]")]
				.find((t) => t.textContent?.startsWith("History"))
				?.click(),
		);
		const save = [...root.querySelectorAll<HTMLButtonElement>("button")].find(
			(b) => b.getAttribute("aria-label")?.startsWith("Save ") ?? false,
		);
		expect(save).toBeDefined();
		await act(async () => save?.click());

		expect(root.querySelector("[role=alert]")?.textContent).toContain(
			en.panel.queryTooLarge,
		);
		expect((await library.load()).bookmarks).toHaveLength(0);
	});

	it("keeps the reload notice when a later save is refused as too large", async () => {
		const feed = capturedFeed();
		const root = await mount({
			feed,
			library: failingLibrary("Extension context invalidated."),
		});
		await act(async () => button(root, "Save search")?.click());
		expect(root.querySelector("[role=alert]")?.textContent).toContain(
			en.panel.reloadNeeded,
		);

		const search = parseSearch(searchRequest, searchResponse);
		if (!search) throw new Error("fixture did not parse");
		await act(async () =>
			feed.push({
				kind: "search",
				game: "poe2",
				realm: "poe2",
				league: "Standard",
				search: {
					...search,
					searchId: "bigger",
					query: { query: { term: "x".repeat(QUERY_MAX_BYTES) } },
				},
			}),
		);
		await act(async () => button(root, "Save search")?.click());

		expect(root.querySelector("[role=alert]")?.textContent).toContain(
			en.panel.reloadNeeded,
		);
	});

	it("shows a bookmark kept without its query, opening it by search id", async () => {
		const { library: seeded } = saveSearch(
			emptyLibrary(),
			{
				game: "poe2",
				league: "Dawn",
				name: "Query dropped",
				query: { query: {} },
				searchId: "Kept1",
				live: false,
			},
			{ now: 1, newId: () => `qd${++n}` },
		);
		const library = createMemoryLibrary({
			...seeded,
			bookmarks: seeded.bookmarks.map(({ query: _dropped, ...b }) => b),
		});
		const root = await mount({ library });
		const link = [...root.querySelectorAll<HTMLAnchorElement>("nav a")].find(
			(a) => a.textContent?.includes("Query dropped"),
		);
		expect(link?.href).toContain("/Kept1");
		expect(button(root, "Watch Query dropped for new results")).toBeUndefined();
	});

	it("asks for a reload when the extension was updated under an open tab", async () => {
		const root = await mount({
			feed: capturedFeed(),
			library: failingLibrary("Extension context invalidated."),
		});

		await act(async () => button(root, "Save search")?.click());

		expect(root.querySelector("[role=alert]")?.textContent).toContain(
			en.panel.reloadNeeded,
		);
	});
});

describe("Panel watcher writes that fail", () => {
	/** A source that rejects every write once `failing` is set, counting attempts. */
	function counting<T>(initial: T) {
		const inner = createMemorySource<T>(initial);
		const state = { failing: false, writes: 0 };
		const source: Source<T> = {
			load: () => inner.load(),
			watch: (onChange) => inner.watch(onChange),
			update: (change) => {
				state.writes++;
				return state.failing
					? Promise.reject(new Error("quota"))
					: inner.update(change);
			},
		};
		return { source, state };
	}

	function watchedBookmark() {
		const { library, bookmark } = saveSearch(
			emptyLibrary(),
			{
				game: "poe2",
				league: "Standard",
				name: "Life rings",
				query: { query: { term: "ring" } },
				searchId: "r1",
				live: false,
			},
			{ now: 1, newId: () => `fw${++n}` },
		);
		const watcher: SearchWatcher = {
			kind: "search",
			id: "sw1",
			origin: "https://www.pathofexile.com",
			game: "poe2",
			realm: "poe2",
			league: "Dawn",
			intervalMin: 5,
			createdAt: 0,
			lastCheckedAt: 400,
			failures: 0,
			retryAt: null,
			bookmarkId: bookmark.id,
			name: "Life rings",
			query: { query: { term: "ring" } },
			seenIds: ["a"],
			newIds: ["b"],
			total: 2,
		};
		return { library, watcher };
	}

	let unhandled: unknown[] = [];
	const onUnhandled = (reason: unknown) => unhandled.push(reason);
	beforeEach(() => {
		unhandled = [];
		process.on("unhandledRejection", onUnhandled);
	});
	afterEach(() => {
		process.off("unhandledRejection", onUnhandled);
	});
	const settle = () =>
		act(async () => {
			await new Promise((r) => setTimeout(r, 10));
		});

	it("toggling a watch on a rejecting store tries once and leaves no unhandled rejection", async () => {
		const { library } = watchedBookmark();
		const watchers = counting<Watcher[]>([]);
		watchers.state.failing = true;
		const root = await mount({
			library: createMemoryLibrary(library),
			watchers: watchers.source,
		});
		await act(async () =>
			button(root, "Watch Life rings for new results")?.click(),
		);
		await settle();
		expect(watchers.state.writes).toBe(1);
		expect(unhandled).toEqual([]);
	});

	it("still opens a search watcher when marking it seen fails", async () => {
		const { watcher } = watchedBookmark();
		const watchers = counting<Watcher[]>([watcher]);
		watchers.state.failing = true;
		const visited: string[] = [];
		const root = await mount({
			watchers: watchers.source,
			navigate: (href) => visited.push(href),
		});
		await act(async () =>
			root
				.querySelector<HTMLButtonElement>("#exile-ledger-tab-watchers")
				?.click(),
		);
		const open = [...root.querySelectorAll("button")].find((b) =>
			b.textContent?.includes("Life rings"),
		);
		await act(async () => open?.click());
		await settle();
		expect(watchers.state.writes).toBe(1);
		expect(visited).toHaveLength(1);
		expect(unhandled).toEqual([]);
	});

	it("still tries to forget the watchers of a deleted bookmark or folder", async () => {
		for (const target of ["Life rings", DEFAULT_FOLDER_NAME]) {
			document.body.innerHTML = "";
			const { library, watcher } = watchedBookmark();
			const watchers = counting<Watcher[]>([watcher]);
			watchers.state.failing = true;
			const root = await mount({
				library: createMemoryLibrary(library),
				watchers: watchers.source,
			});
			await act(async () => button(root, `Delete ${target}`)?.click());
			await act(async () => button(root, "Delete")?.click());
			await settle();
			expect(watchers.state.writes).toBe(1);
		}
		expect(unhandled).toEqual([]);
	});

	it("an over-size overwrite writes neither the library nor the watchers", async () => {
		const { library, watcher } = watchedBookmark();
		const libraryWrites = counting(library);
		const watchers = counting<Watcher[]>([watcher]);
		const root = await mount({
			feed: oversizeFeed(),
			library: { ...createMemoryLibrary(library), ...libraryWrites.source },
			watchers: watchers.source,
		});
		await act(async () =>
			button(root, "Replace Life rings with the current search")?.click(),
		);
		await act(async () => button(root, "Replace")?.click());
		await settle();
		expect(root.querySelector("[role=alert]")?.textContent).toContain(
			en.panel.queryTooLarge,
		);
		expect(libraryWrites.state.writes).toBe(0);
		expect(watchers.state.writes).toBe(0);
	});
});

describe("Panel game switch", () => {
	const POE1_PAGE = "https://www.pathofexile.com/trade/search/Covens";
	const gameRadio = (root: HTMLElement, game: string) =>
		root.querySelector<HTMLInputElement>(
			`input[name=exile-ledger-game][value=${game}]`,
		);
	function twoGames() {
		let lib = emptyLibrary();
		let k = 0;
		for (const [game, name] of [
			["poe1", "Tabula Rasa"],
			["poe2", "Hatungo Garb"],
		] as const) {
			lib = saveSearch(
				lib,
				{
					game,
					league: "Standard",
					name,
					query: { query: { term: name } },
					searchId: `s-${game}`,
					live: false,
				},
				{ now: 1, newId: () => `g${++k}` },
			).library;
		}
		return createMemoryLibrary(lib);
	}

	it("starts on the page's game and lists the other game when switched", async () => {
		const root = await mount({ library: twoGames() });
		expect(gameRadio(root, "poe2")?.checked).toBe(true);
		expect(treeText(root)).toContain("Hatungo Garb");
		expect(treeText(root)).not.toContain("Tabula Rasa");

		await act(async () => gameRadio(root, "poe1")?.click());
		expect(gameRadio(root, "poe1")?.checked).toBe(true);
		expect(treeText(root)).toContain("Tabula Rasa");
		expect(treeText(root)).not.toContain("Hatungo Garb");
	});

	it("follows the page again once it moves to another game", async () => {
		let url = POE2_PAGE;
		const root = await mount({
			library: twoGames(),
			page: () => parseTradeUrl(new URL(url)),
		});
		const rerender = async () => {
			for (const id of ["history", "bookmarks"])
				await act(async () =>
					root
						.querySelector<HTMLButtonElement>(`#exile-ledger-tab-${id}`)
						?.click(),
				);
		};
		await act(async () => gameRadio(root, "poe1")?.click());
		url = POE1_PAGE;
		await rerender();
		expect(gameRadio(root, "poe1")?.checked).toBe(true);
		// Back on PoE2, the pick made on the first PoE2 page is gone.
		url = POE2_PAGE;
		await rerender();
		expect(gameRadio(root, "poe2")?.checked).toBe(true);
		expect(treeText(root)).toContain("Hatungo Garb");
	});

	it("shows no game labels on the rows or the search card", async () => {
		const root = await mount({ library: twoGames(), feed: capturedFeed() });
		expect(treeText(root)).toContain("Hatungo Garb");
		expect(treeText(root)).not.toContain("PoE2");
		expect(searchCard(root)?.textContent).not.toContain("PoE2");
	});

	it("links the other game's bookmarks to the league last open for it", async () => {
		const uiState = createMemorySource<UiState>({
			...DEFAULT_UI_STATE,
			leagues: { poe1: "Covens" },
		});
		const root = await mount({ library: twoGames(), uiState });
		await act(async () => gameRadio(root, "poe1")?.click());
		const link = root.querySelector<HTMLAnchorElement>("nav a");
		expect(new URL(link?.href ?? "").pathname).toBe("/trade/search/Covens");
		// The open page's league is remembered for its own game.
		expect((await uiState.load()).leagues.poe2).toBe("Dawn");
	});

	it("opens the other game's trade site in the league last open there", async () => {
		const visited: string[] = [];
		const uiState = createMemorySource<UiState>({
			...DEFAULT_UI_STATE,
			leagues: { poe1: "Covens" },
		});
		const root = await mount({
			library: twoGames(),
			uiState,
			navigate: (href) => visited.push(href),
		});
		await act(async () => gameRadio(root, "poe1")?.click());
		expect(visited).toEqual([
			"https://www.pathofexile.com/trade/search/Covens",
		]);
		await act(async () => gameRadio(root, "poe2")?.click());
		expect(visited).toHaveLength(1);
	});

	it("shows the page's game again when Back restores the page after a switch", async () => {
		const root = await mount({ library: twoGames() });
		await act(async () => gameRadio(root, "poe1")?.click());
		expect(gameRadio(root, "poe1")?.checked).toBe(true);
		await act(async () => {
			window.dispatchEvent(
				Object.assign(new Event("pageshow"), { persisted: true }),
			);
		});
		expect(gameRadio(root, "poe2")?.checked).toBe(true);
	});

	it("only switches the lists off the trade site, where there is no page to move", async () => {
		const visited: string[] = [];
		const root = await mount({
			library: twoGames(),
			page: () => null,
			feed: capturedFeed(),
			navigate: (href) => visited.push(href),
		});
		await act(async () => gameRadio(root, "poe1")?.click());
		expect(visited).toEqual([]);
		expect(treeText(root)).toContain("Tabula Rasa");
	});

	it("shows the search's game again after saving it", async () => {
		const library = twoGames();
		const root = await mount({ library, feed: capturedFeed() });
		await act(async () => gameRadio(root, "poe1")?.click());
		await act(async () => button(root, "Save search")?.click());
		expect(gameRadio(root, "poe2")?.checked).toBe(true);
	});
});

describe("Panel sync notice", () => {
	const status = (
		state: SyncStatus["state"],
		error: string | null = null,
	): SyncStatus => ({ ...OFF_STATUS, state, error });
	const notice = (root: HTMLElement) =>
		root.querySelector<HTMLElement>("[role=alert]");

	it("says nothing while sync is off, waiting or working", async () => {
		for (const state of ["off", "waiting", "on"] as const) {
			document.body.innerHTML = "";
			const root = await mount({
				syncStatus: createMemorySource(status(state)),
			});
			expect(notice(root)).toBeNull();
		}
	});

	it("shows a stopped sync until dismissed, and a new problem again", async () => {
		const sync = createMemorySource(status("quota"));
		let opened = false;
		const root = await mount({
			syncStatus: sync,
			onOpenSettings: () => {
				opened = true;
			},
		});
		expect(notice(root)?.textContent).toContain(en.sync.quota);

		const syncNotice = notice(root);
		if (!syncNotice) throw new Error("no notice");
		await act(async () => button(syncNotice, "Open settings")?.click());
		expect(opened).toBe(true);

		await act(async () => button(root, "Dismiss")?.click());
		expect(notice(root)).toBeNull();

		await act(async () => {
			await sync.update(() => status("error", "QUOTA_BYTES_PER_ITEM"));
		});
		expect(notice(root)?.textContent).toContain("QUOTA_BYTES_PER_ITEM");
	});

	/** A source whose first read arrives after `ms`, as storage reads do. */
	function slow<T>(source: Source<T>, ms: number): Source<T> {
		return {
			...source,
			load: () =>
				new Promise<T>((resolve) =>
					setTimeout(() => resolve(source.load()), ms),
				),
		};
	}
	const wait = (ms: number) =>
		act(() => new Promise<void>((r) => setTimeout(r, ms)));

	it("keeps a stored dismissal when the UI state loads before sync", async () => {
		const uiState = createMemorySource<UiState>({
			...DEFAULT_UI_STATE,
			syncDismissed: "quota:",
		});
		const root = await mount({
			uiState: slow(uiState, 5),
			syncStatus: slow(createMemorySource(status("quota")), 20),
		});
		await wait(40);
		expect(notice(root)).toBeNull();
		expect((await uiState.load()).syncDismissed).toBe("quota:");
	});

	it("does not flash a dismissed notice when sync loads first", async () => {
		const uiState = createMemorySource<UiState>({
			...DEFAULT_UI_STATE,
			syncDismissed: "quota:",
		});
		const root = await mount({
			uiState: slow(uiState, 20),
			syncStatus: slow(createMemorySource(status("quota")), 5),
		});
		await wait(10);
		expect(notice(root)).toBeNull();
		await wait(30);
		expect(notice(root)).toBeNull();
	});

	it("keeps a dismissal across reopening, until sync works again", async () => {
		const sync = createMemorySource(status("quota"));
		const uiState = createMemorySource<UiState>(DEFAULT_UI_STATE);
		const root = await mount({ syncStatus: sync, uiState });
		await act(async () => button(root, "Dismiss")?.click());
		await act(async () => button(root, en.panel.collapse)?.click());
		await act(async () => button(root, en.panel.expand)?.click());
		expect(notice(root)).toBeNull();

		// A retry in between keeps it dismissed.
		await act(async () => {
			await sync.update(() => status("waiting"));
		});
		await act(async () => {
			await sync.update(() => status("quota"));
		});
		expect(notice(root)).toBeNull();

		// Working again, then the same problem: it shows.
		await act(async () => {
			await sync.update(() => status("on"));
		});
		await act(async () => {
			await sync.update(() => status("quota"));
		});
		expect(notice(root)?.textContent).toContain(en.sync.quota);
	});
});

describe("Panel mod names", () => {
	const jewelFeed = () => {
		const feed = createCaptureFeed();
		feed.push({
			kind: "search",
			game: "poe1",
			realm: null,
			league: "Standard",
			search: {
				query: {
					query: {
						type: "Cobalt Jewel",
						stats: [
							{
								type: "and",
								filters: [
									{ id: "explicit.stat_328541901", value: { min: 20 } },
								],
							},
						],
					},
				},
				searchId: "q1",
				total: 4,
				resultIds: [],
			},
		});
		return feed;
	};
	const statLabels = () =>
		createMemorySource<StatLabelsByGame>({
			poe1: new Map([["explicit.stat_328541901", "+# to Intelligence"]]),
		});
	const POE1_PAGE = "https://www.pathofexile.com/trade/search/Standard";

	it("names the current search and its bookmark by the searched mods", async () => {
		const library = createMemoryLibrary();
		const root = await mount({
			feed: jewelFeed(),
			statLabels: statLabels(),
			library,
			page: pageAt(POE1_PAGE),
		});
		expect(searchCard(root)?.querySelector("h2")?.textContent).toBe(
			"Cobalt Jewel: +20 to Intelligence",
		);
		await act(async () => {
			button(root, "Save search")?.click();
		});
		expect((await library.load()).bookmarks.map((b) => b.name)).toEqual([
			"Cobalt Jewel: +20 to Intelligence",
		]);
	});

	it("names by item only when the setting is off", async () => {
		const root = await mount({
			feed: jewelFeed(),
			statLabels: statLabels(),
			settings: createMemorySettings({ modNames: false }),
			page: pageAt(POE1_PAGE),
		});
		expect(searchCard(root)?.querySelector("h2")?.textContent).toBe(
			"Cobalt Jewel",
		);
	});

	it("names history from the mods it recorded, unless the setting is off", async () => {
		const recorded: HistoryEntry = {
			id: "h1",
			game: "poe1",
			league: "Standard",
			query: { query: { type: "Cobalt Jewel" } },
			searchId: "s1",
			total: 2,
			at: 900,
			mods: { variant: null, mods: ["+20 to Intelligence"], more: 0 },
		};
		const settings = createMemorySettings();
		const root = await mount({
			history: createMemorySource([recorded]),
			settings,
			page: pageAt(POE1_PAGE),
			initialTab: "history",
		});
		expect(treeText(root)).toContain("Cobalt Jewel: +20 to Intelligence");
		await act(async () => {
			await settings.save({ modNames: false });
		});
		expect(treeText(root)).not.toContain("+20 to Intelligence");
		expect(treeText(root)).toContain("Cobalt Jewel");
	});
});

describe("Panel fractured toggles", () => {
	it("links each fracturable mod to the same search with that mod fractured", async () => {
		const feed = createCaptureFeed();
		feed.push({
			kind: "search",
			game: "poe1",
			realm: null,
			league: "Standard",
			search: {
				query: {
					query: {
						stats: [
							{
								type: "and",
								filters: [
									{ id: "explicit.stat_3299347043", value: { min: 80 } },
								],
							},
						],
					},
				},
				searchId: "q1",
				total: 4,
				resultIds: [],
			},
		});
		const root = await mount({
			feed,
			page: pageAt("https://www.pathofexile.com/trade/search/Standard/q1"),
			statLabels: createMemorySource<StatLabelsByGame>({
				poe1: new Map([
					["explicit.stat_3299347043", "+# to maximum Life"],
					["fractured.stat_3299347043", "+# to maximum Life"],
				]),
			}),
		});
		const link = searchCard(root)?.querySelector<HTMLAnchorElement>(
			"[aria-label='Search +80 to maximum Life as fractured']",
		);
		expect(link?.hasAttribute("data-on")).toBe(false);
		expect(link?.title).toBe("Search +80 to maximum Life as fractured");
		const target = new URL(link?.href ?? "");
		expect(target.pathname).toBe("/trade/search/Standard");
		expect(JSON.parse(target.searchParams.get("q") ?? "")).toEqual({
			query: {
				stats: [
					{
						type: "and",
						filters: [{ id: "fractured.stat_3299347043", value: { min: 80 } }],
					},
				],
			},
		});
	});

	it("marks a fractured mod and links back to the plain search", async () => {
		const feed = createCaptureFeed();
		feed.push({
			kind: "search",
			game: "poe1",
			realm: null,
			league: "Standard",
			search: {
				query: {
					query: {
						stats: [
							{
								type: "and",
								filters: [
									{ id: "fractured.stat_3299347043", value: { min: 80 } },
								],
							},
						],
					},
				},
				searchId: "q1",
				total: 4,
				resultIds: [],
			},
		});
		const root = await mount({
			feed,
			page: pageAt("https://www.pathofexile.com/trade/search/Standard/q1"),
			statLabels: createMemorySource<StatLabelsByGame>({
				poe1: new Map([
					["explicit.stat_3299347043", "+# to maximum Life"],
					["fractured.stat_3299347043", "+# to maximum Life"],
				]),
			}),
		});
		const link = searchCard(root)?.querySelector<HTMLAnchorElement>(
			"[aria-label='Search +80 to maximum Life without requiring fractured']",
		);
		expect(link?.hasAttribute("data-on")).toBe(true);
		expect(link?.querySelector("svg")).not.toBeNull();
		const target = new URL(link?.href ?? "");
		expect(target.searchParams.get("q")).toContain("explicit.stat_3299347043");
	});

	it("shows no toggles before the stat list has loaded", async () => {
		const root = await mount({ feed: capturedFeed() });
		expect(
			searchCard(root)?.querySelector(
				"[aria-label='Mods with a fractured form']",
			),
		).toBeNull();
	});
});

describe("Panel price trend", () => {
	it("shows a bookmark's cheapest price line and its range", async () => {
		const { library, bookmark } = saveSearch(
			emptyLibrary(),
			{
				game: "poe2",
				league: "Standard",
				name: "Garb",
				query: { query: { term: "Garb" } },
				searchId: "garb",
				live: false,
			},
			{ now: 1, newId: () => `pt${++n}` },
		);
		const root = await mount({
			library: createMemoryLibrary(library),
			priceHistory: createMemorySource<PriceHistory>({
				[bookmark.id]: [
					{
						at: Date.UTC(2026, 10, 1),
						value: 300,
						divine: 100,
						realm: "poe2",
						league: "Dawn",
						key: searchKey({ query: { term: "Garb" } }),
					},
					{
						at: Date.UTC(2026, 10, 2),
						value: 80,
						divine: 100,
						realm: "poe2",
						league: "Dawn",
						key: searchKey({ query: { term: "Garb" } }),
					},
				],
			}),
		});
		const trend = root.querySelector("[data-testid=price-trend]");
		expect(trend?.querySelector("svg")).not.toBeNull();
		expect(trend?.textContent).toContain("↓80 ex");
		const link = trend?.closest("a");
		const words =
			"Cheapest 80 ex, was 3 div; low 80 ex, high 3 div since Nov 1 (Dawn)";
		expect(link?.querySelector(".sr-only")?.textContent).toBe(words);
	});

	it("shows nothing for a bookmark never priced", async () => {
		const { library } = saveSearch(
			emptyLibrary(),
			{
				game: "poe2",
				league: "Standard",
				name: "Garb",
				query: { query: { term: "Garb" } },
				searchId: "garb",
				live: false,
			},
			{ now: 1, newId: () => `pn${++n}` },
		);
		const root = await mount({ library: createMemoryLibrary(library) });
		expect(root.querySelector("[data-testid=price-trend]")).toBeNull();
	});
});

describe("Panel bookmark row", () => {
	it("shows the item in full tone and its mods muted, after an item icon", async () => {
		const { library } = saveSearch(
			emptyLibrary(),
			{
				game: "poe2",
				league: "Standard",
				name: "Ruby Ring: +120 to maximum Life",
				query: { query: { type: "Ruby Ring" } },
				searchId: "ring",
				live: false,
			},
			{ now: 1, newId: () => `br${++n}` },
		);
		const root = await mount({ library: createMemoryLibrary(library) });
		const link = [...root.querySelectorAll("a")].find((a) =>
			a.textContent?.startsWith("Ruby Ring"),
		);
		expect(link?.querySelector("svg")).not.toBeNull();
		expect(link?.querySelector(".text-ledger-muted")?.textContent).toBe(
			": +120 to maximum Life",
		);
	});
});

describe("Panel bookmark details", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	const ringLibrary = () =>
		saveSearch(
			emptyLibrary(),
			{
				game: "poe2",
				league: "Standard",
				name: "Ruby Ring: +120 to maximum Life",
				query: { query: { type: "Ruby Ring" } },
				searchId: "ring",
				live: false,
			},
			{ now: 1, newId: () => `bd${++n}` },
		);
	const rowOf = (root: HTMLElement) =>
		[...root.querySelectorAll("a")].find((a) =>
			a.textContent?.startsWith("Ruby Ring"),
		);
	const hover = async (link: Element | undefined) => {
		const anchor = link?.parentElement?.parentElement;
		await act(async () => {
			anchor?.dispatchEvent(new Event("pointerenter"));
			vi.advanceTimersByTime(500);
		});
		return anchor;
	};

	it("opens beside the row after a short hover with the whole name and price", async () => {
		const { library, bookmark } = ringLibrary();
		const key = searchKey({ query: { type: "Ruby Ring" } });
		const point = (at: number, value: number) => ({
			at,
			value,
			divine: 100,
			realm: "poe2",
			league: "Dawn",
			key,
		});
		const root = await mount({
			library: createMemoryLibrary(library),
			priceHistory: createMemorySource<PriceHistory>({
				[bookmark.id]: [
					point(Date.UTC(2026, 10, 1), 30),
					point(Date.UTC(2026, 10, 2), 20),
				],
			}),
		});
		vi.useFakeTimers();
		const link = rowOf(root);
		expect(root.querySelector("[role=tooltip]")).toBeNull();
		await hover(link);
		const details = root.querySelector("[role=tooltip]");
		expect(details?.textContent).toContain("Ruby Ring: +120 to maximum Life");
		expect(details?.textContent).toContain("Cheapest listing");
		expect(details?.textContent).toContain("↓20 ex");
		expect(details?.textContent).toContain("Since Nov 1, 2 visits");
		expect(link?.getAttribute("aria-describedby")).toBe(details?.id);
		expect(link?.hasAttribute("title")).toBe(false);
	});

	it("says how to start tracking a bookmark never priced", async () => {
		const root = await mount({
			library: createMemoryLibrary(ringLibrary().library),
		});
		vi.useFakeTimers();
		await hover(rowOf(root));
		expect(
			root.querySelector("[role=tooltip] [data-testid=no-price]")?.textContent,
		).toContain("Open this bookmark sorted by price");
	});

	it("asks for the site's lists and lists the bookmark's filters in its words", async () => {
		const { library } = saveSearch(
			emptyLibrary(),
			{
				game: "poe2",
				league: "Standard",
				name: "Ruby Ring: +120 to maximum Life",
				query: {
					query: {
						type: "Ruby Ring",
						stats: [
							{
								type: "and",
								filters: [
									{ id: "explicit.stat_3299347043", value: { min: 120 } },
								],
							},
						],
						filters: {
							misc_filters: { filters: { corrupted: { option: "false" } } },
						},
					},
				},
				searchId: "ring",
				live: false,
			},
			{ now: 1, newId: () => `bf${++n}` },
		);
		const loadLabels = vi.fn();
		const filterLabels = parseFilterLabels(poe2Filters);
		const root = await mount({
			library: createMemoryLibrary(library),
			loadLabels,
			statLabels: createMemorySource<StatLabelsByGame>({
				poe2: new Map([["explicit.stat_3299347043", "+# to maximum Life"]]),
			}),
			filterLabels: createMemorySource<FilterLabelsByGame>(
				filterLabels ? { poe2: filterLabels } : {},
			),
		});
		vi.useFakeTimers();
		await hover(rowOf(root));
		expect(loadLabels).toHaveBeenCalledWith("poe2", true);
		const section = root.querySelector("[data-testid=search-filters]");
		expect(section?.textContent).toContain("All of");
		expect(section?.textContent).toContain("+# to maximum Life≥ 120");
		expect(section?.textContent).toContain("MiscellaneousCorruptedNo");
	});

	it("closes on Escape", async () => {
		const root = await mount({
			library: createMemoryLibrary(ringLibrary().library),
		});
		vi.useFakeTimers();
		const anchor = await hover(rowOf(root));
		await act(async () => {
			anchor?.dispatchEvent(
				new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
			);
		});
		expect(root.querySelector("[role=tooltip]")).toBeNull();
	});

	it("closes on Escape when the mouse opened it and focus is elsewhere on the page", async () => {
		const root = await mount({
			library: createMemoryLibrary(ringLibrary().library),
		});
		vi.useFakeTimers();
		await hover(rowOf(root));
		expect(root.querySelector("[role=tooltip]")).not.toBeNull();
		await act(async () => {
			document.body.dispatchEvent(
				new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
			);
		});
		expect(root.querySelector("[role=tooltip]")).toBeNull();
	});

	it("shows one card at a time", async () => {
		const first = ringLibrary().library;
		const { library } = saveSearch(
			first,
			{
				game: "poe2",
				league: "Standard",
				name: "Heavy Belt",
				query: { query: { type: "Heavy Belt" } },
				searchId: "belt",
				live: false,
			},
			{ now: 2, newId: () => `bo${++n}` },
		);
		const root = await mount({ library: createMemoryLibrary(library) });
		vi.useFakeTimers();
		await hover(rowOf(root));
		await hover(
			[...root.querySelectorAll("a")].find((a) =>
				a.textContent?.startsWith("Heavy Belt"),
			),
		);
		const cards = root.querySelectorAll("[role=tooltip]");
		expect(cards).toHaveLength(1);
		expect(cards[0]?.textContent).toContain("Heavy Belt");
	});

	it("remembers the folder of a bookmark opened in a new tab by middle click", async () => {
		const { library, bookmark } = ringLibrary();
		const uiState = createMemorySource<UiState>(DEFAULT_UI_STATE);
		const root = await mount({
			library: createMemoryLibrary(library),
			uiState,
		});
		await act(async () => {
			rowOf(root)?.dispatchEvent(
				new MouseEvent("auxclick", { button: 1, bubbles: true }),
			);
		});
		expect((await uiState.load()).lastFolders.poe2).toBe(bookmark.folderId);
	});

	it("stays while the pointer is on it when a click in its text takes focus off the row", async () => {
		const root = await mount({
			library: createMemoryLibrary(ringLibrary().library),
		});
		vi.useFakeTimers();
		const link = rowOf(root);
		const anchor = await hover(link);
		const blur = () =>
			act(async () => {
				link?.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
			});
		await blur();
		expect(root.querySelector("[role=tooltip]")).not.toBeNull();
		await act(async () => {
			anchor?.dispatchEvent(new Event("pointerleave"));
			vi.advanceTimersByTime(500);
		});
		expect(root.querySelector("[role=tooltip]")).toBeNull();
	});

	it("says in words that a mod is off and shows no chip for an import without a league", async () => {
		const { library } = saveSearch(
			emptyLibrary(),
			{
				game: "poe2",
				league: "",
				name: "Ruby Ring: life",
				query: {
					query: {
						stats: [
							{
								type: "and",
								filters: [{ id: "explicit.life", disabled: true }],
							},
						],
					},
				},
				searchId: "ring",
				live: false,
			},
			{ now: 1, newId: () => `bl${++n}` },
		);
		const root = await mount({ library: createMemoryLibrary(library) });
		vi.useFakeTimers();
		await hover(rowOf(root));
		const card = root.querySelector("[role=tooltip]");
		expect(card?.textContent).toContain("explicit.life (off)");
		expect(
			[...(card?.querySelectorAll("span") ?? [])].filter(
				(span) => span.textContent === "",
			),
		).toEqual([]);
	});

	it("stays when the page behind it scrolls, as the panel does not move", async () => {
		const root = await mount({
			library: createMemoryLibrary(ringLibrary().library),
		});
		vi.useFakeTimers();
		await hover(rowOf(root));
		await act(async () => {
			document.dispatchEvent(new Event("scroll"));
		});
		expect(root.querySelector("[role=tooltip]")).not.toBeNull();
	});

	it("closes when its bookmark is opened, so Back does not restore it open", async () => {
		const root = await mount({
			library: createMemoryLibrary(ringLibrary().library),
		});
		vi.useFakeTimers();
		await hover(rowOf(root));
		await act(async () => {
			rowOf(root)?.dispatchEvent(
				new MouseEvent("click", { bubbles: true, cancelable: true }),
			);
		});
		expect(root.querySelector("[role=tooltip]")).toBeNull();
	});

	const press = (key: string) =>
		act(async () => {
			window.dispatchEvent(new KeyboardEvent("keydown", { key }));
		});
	const leave = (anchor: Element | null | undefined) =>
		act(async () => {
			anchor?.dispatchEvent(new Event("pointerleave"));
			vi.advanceTimersByTime(500);
		});
	const mountAttached = async () => {
		const root = await mount({
			library: createMemoryLibrary(ringLibrary().library),
		});
		if (!root.isConnected) document.body.append(root);
		vi.useFakeTimers();
		return root;
	};

	it("opens on keyboard focus after Escape closed one the mouse had opened", async () => {
		const root = await mountAttached();
		const anchor = await hover(rowOf(root));
		await press("Escape");
		await leave(anchor);
		expect(root.querySelector("[role=tooltip]")).toBeNull();
		await act(async () => rowOf(root)?.focus());
		expect(root.querySelector("[role=tooltip]")).not.toBeNull();
	});

	it("stays while the row has keyboard focus when the pointer passes over it", async () => {
		const root = await mountAttached();
		await act(async () => rowOf(root)?.focus());
		expect(root.querySelector("[role=tooltip]")).not.toBeNull();
		await leave(await hover(rowOf(root)));
		expect(root.querySelector("[role=tooltip]")).not.toBeNull();
	});

	it("stays closed after Escape while focus moves within the row", async () => {
		const root = await mountAttached();
		await act(async () => rowOf(root)?.focus());
		await press("Escape");
		await act(async () =>
			rowOf(root)?.parentElement?.querySelector("button")?.focus(),
		);
		expect(root.querySelector("[role=tooltip]")).toBeNull();
	});
});
