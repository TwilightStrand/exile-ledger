import "../../styles/tailwind.css";
import { render } from "preact";
import { browser } from "wxt/browser";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";
import { defineContentScript } from "wxt/utils/define-content-script";
import { storage } from "wxt/utils/storage";
import { modPartsOf, tabTitleOfQuery } from "../../core/describe";
import { hasFracturableFilters } from "../../core/fractured";
import { nameHistoryEntry, recordSearch } from "../../core/history";
import { messagesFor, resolveLocale } from "../../core/i18n";
import { PRICING_ACCESS_KEY } from "../../core/messages";
import { type PinnedItem, togglePin } from "../../core/pins";
import { recordPrice } from "../../core/priceHistory";
import {
	hasStatFilters,
	knowsEveryMod,
	type StatLabels,
	type StatLabelsByGame,
} from "../../core/searchNames";
import type { Settings } from "../../core/settings";
import { isTradePage, TRADE_MATCHES } from "../../core/sites";
import { createMemorySource } from "../../core/source";
import { type Game, parseTradeUrl } from "../../core/tradeUrl";
import {
	listingWatcherFrom,
	toggleListingWatch,
	type Watcher,
} from "../../core/watchers";
import { browserHistory } from "../../storage/historyStore";
import { browserLibrary } from "../../storage/libraryStore";
import { browserPriceHistory } from "../../storage/priceHistoryStore";
import { browserSettings } from "../../storage/settingsStore";
import { browserSyncStatus } from "../../storage/syncPorts";
import { browserUiState } from "../../storage/uiStateStore";
import {
	browserTradeAccess,
	browserWatchers,
} from "../../storage/watcherStore";
import { annotateAnoints } from "../../trade/anointOils";
import { type CaptureEvent, listenForCaptures } from "../../trade/capture";
import { createCaptureFeed } from "../../trade/captureFeed";
import {
	highlightMods,
	installPageStyles,
	setPageTheme,
	setSmallLogo,
} from "../../trade/enhanceResults";
import { scheduleEnhance } from "../../trade/enhanceScheduler";
import { annotatePrices } from "../../trade/equivalentPrices";
import { BACK_FORWARD_FLAG } from "../../trade/historyPatch";
import { installHotkeys, TRADE_ACTIONS } from "../../trade/hotkeys";
import { jumpToResult, syncPinButtons } from "../../trade/pinButtons";
import { createRatesClient } from "../../trade/ratesClient";
import { historyEntryFrom } from "../../trade/recordHistory";
import { priceRecordFor, priceRecordKey } from "../../trade/recordPrice";
import { applyReserve, createReserver } from "../../trade/reserve";
import { annotateResults } from "../../trade/resultHelpers";
import {
	createFilterLabelLoader,
	createStatLabelLoader,
} from "../../trade/statLabels";
import { installTildePrefix } from "../../trade/tildePrefix";
import { createTitleKeeper } from "../../trade/titleKeeper";
import { syncWatchButtons } from "../../trade/watchButtons";
import { browserLanguages, SettingsMessages } from "../../ui/i18n";
import { Panel } from "../../ui/Panel";

function domReady(doc: Document): Promise<void> {
	if (doc.readyState !== "loading") return Promise.resolve();
	return new Promise((resolve) =>
		doc.addEventListener("DOMContentLoaded", () => resolve(), { once: true }),
	);
}

export default defineContentScript({
	matches: TRADE_MATCHES,
	cssInjectionMode: "ui",
	// The page fires its first search while loading; the default (document_idle)
	// would start listening after those captures were already posted and lost.
	runAt: "document_start",
	async main(ctx) {
		if (!isTradePage(new URL(location.href))) return;

		const feed = createCaptureFeed();
		const statLabels = createStatLabelLoader(location.origin);
		const filterLabels = createFilterLabelLoader(location.origin);
		const loadSiteLabels = (game: Game, stats: boolean) => {
			filterLabels.load(game).catch(() => {});
			if (stats) statLabels.load(game).catch(() => {});
		};
		let labels: StatLabelsByGame = {};
		type SearchEvent = Extract<CaptureEvent, { kind: "search" }>;
		const labelsFor = (event: SearchEvent): Promise<StatLabels | null> =>
			hasStatFilters(event.search.query)
				? statLabels.load(event.game)
				: Promise.resolve(null);
		const messagesOf = (p: Settings) =>
			messagesFor(resolveLocale(p.language, browserLanguages()));
		const reserver = createReserver(document);
		ctx.onInvalidated(() => {
			reserver.stop();
			applyReserve(document, { side: "left", width: null, resizing: false });
		});
		ctx.onInvalidated(
			listenForCaptures(window, (event) => {
				feed.push(event);
				if (event.kind === "search") {
					recordIfEnabled(event);
				}
			}),
		);
		function recordIfEnabled(event: SearchEvent) {
			browserSettings.load().then(async (prefs) => {
				if (!prefs.historyEnabled) return;
				// Recorded at once, so leaving the page while the stat list loads
				// does not lose the search; the name is added when it comes.
				const entry = historyEntryFrom(event, Date.now(), crypto.randomUUID());
				await browserHistory.update((history) => recordSearch(history, entry));
				const found = prefs.modNames ? await labelsFor(event) : null;
				if (!found) return;
				const mods = modPartsOf(event.search.query, found);
				// A list that lags new stat ids is left out, so the panel names the
				// entry later from a newer one.
				if (!mods || !knowsEveryMod(event.search.query, found)) return;
				await browserHistory.update((history) =>
					nameHistoryEntry(history, entry.id, mods),
				);
			});
		}

		await domReady(document);
		installPageStyles(document);
		let prefs = await browserSettings.load();
		let t = messagesOf(prefs);
		setPageTheme(document, prefs.theme);
		const pins = createMemorySource<PinnedItem[]>([]);
		let pinned: PinnedItem[] = [];
		const togglePinned = (id: string) => {
			const item = feed.get().results.get(id);
			if (item) pins.update((current) => togglePin(current, item, Date.now()));
		};
		const rates = createRatesClient(() => enhancer.all());
		let library = await browserLibrary.load();
		const watchedOf = (list: Watcher[]) =>
			new Set(list.flatMap((w) => (w.kind === "listing" ? [w.itemId] : [])));
		let watched = watchedOf(await browserWatchers.load());
		const toggleWatch = (id: string) => {
			const capture = feed.get();
			const item = capture.results.get(id);
			const search = capture.search;
			if (!item || !search) return;
			const watcher = listingWatcherFrom(
				item,
				{
					origin: location.origin,
					game: search.game,
					realm: search.realm,
					league: search.league,
					searchId: search.search.searchId,
				},
				prefs.watchInterval,
				Date.now(),
				crypto.randomUUID(),
			);
			// A failed write puts the stored list back, so the button shows the
			// real state again; nothing else to undo.
			browserWatchers
				.update((current) => toggleListingWatch(current, watcher))
				.catch(() => {});
		};
		const title = createTitleKeeper(document);
		ctx.onInvalidated(() => title.stop());
		const updateTitle = () => {
			const search = feed.get().search;
			const page = parseTradeUrl(new URL(location.href));
			if (!prefs.tabTitles || !search) {
				title.set({ segment: null, live: false });
				return;
			}
			const bookmark = library.bookmarks.find(
				(b) => b.searchId === search.search.searchId,
			);
			title.set({
				segment:
					bookmark?.name ??
					t.trade.titleSegment(
						tabTitleOfQuery(
							search.search.query,
							t,
							prefs.modNames ? (labels[search.game] ?? null) : null,
						),
						search.league,
					),
				live: page?.location.live ?? false,
			});
		};
		const setBackForwardFlag = () => {
			document.documentElement.dataset[BACK_FORWARD_FLAG] = prefs.backForward
				? "on"
				: "off";
		};
		setBackForwardFlag();
		setSmallLogo(document, prefs.smallLogo);
		ctx.onInvalidated(
			installTildePrefix(document, (box) =>
				box === "item" ? prefs.tildePrefix : prefs.tildePrefixFilters,
			),
		);
		// Asks for the list without waiting; the title is set again when it comes.
		const loadLabels = () => {
			const search = feed.get().search;
			if (!search) return;
			const query = search.search.query;
			// The fractured toggles in the panel need the list too.
			if (
				(prefs.modNames && hasStatFilters(query)) ||
				hasFracturableFilters(query)
			)
				statLabels.load(search.game).catch(() => {});
		};
		ctx.onInvalidated(
			statLabels.source.watch((next) => {
				labels = next;
				updateTitle();
			}),
		);
		// The first search's list may have arrived before the watch above.
		labels = await statLabels.source.load();
		// The first search came before the feed subscription below, and with
		// history off nothing has asked for its list yet.
		loadLabels();
		updateTitle();
		ctx.onInvalidated(
			browserLibrary.watch((next) => {
				library = next;
				updateTitle();
			}),
		);
		// If the site does not re-run the search Back returned to, load that URL so it does.
		const onPopState = () => {
			if (!prefs.backForward) return;
			const target = parseTradeUrl(new URL(location.href))?.location.searchId;
			if (!target) return;
			setTimeout(() => {
				const shown = feed.get().search?.search.searchId;
				if (shown !== target && location.href.includes(target))
					location.reload();
			}, 1500);
		};
		window.addEventListener("popstate", onPopState);
		ctx.onInvalidated(() => window.removeEventListener("popstate", onPopState));
		// Once per search and page: the first price-sorted listing of a
		// bookmarked search, kept for the bookmark's price line.
		const priced = new Set<string>();
		const recordCheapest = () => {
			// Hashing every bookmark's query on each results pass adds up on a
			// large library, so a search already recorded stops here.
			const recordKey = priceRecordKey(feed.get());
			if (recordKey === null || priced.has(recordKey)) return;
			const record = priceRecordFor(
				feed.get(),
				library.bookmarks,
				parseTradeUrl(new URL(location.href))?.location.live ?? false,
				(game, league) =>
					prefs.equivalentPricing ? rates.get(game, league) : null,
				Date.now(),
			);
			// Without a point yet (rates on the way, first listing not fetched)
			// the next results pass tries again.
			if (!record) return;
			priced.add(record.key);
			const keep = new Set(library.bookmarks.map((b) => b.id));
			browserPriceHistory
				.update((history) =>
					record.bookmarkIds.reduce(
						(next, id) => recordPrice(next, id, record.point, keep),
						history,
					),
				)
				.catch(() => {});
		};
		const enhance = (rows: HTMLElement[]) => {
			const capture = feed.get();
			const search = capture.search;
			const priceRates =
				search && prefs.equivalentPricing
					? rates.get(search.game, search.league)
					: null;
			updateTitle();
			recordCheapest();
			highlightMods(rows, capture, prefs.highlightMods);
			annotateResults(rows, capture, prefs, t);
			syncWatchButtons(rows, watched, toggleWatch, t);
			syncPinButtons(rows, pinned, togglePinned, t);
			annotatePrices(rows, capture, priceRates, prefs.equivalentPricing, t);
			annotateAnoints(rows, capture, priceRates, prefs.anointOils, t);
		};
		const enhancer = scheduleEnhance(document, enhance);
		ctx.onInvalidated(() => enhancer.stop());
		ctx.onInvalidated(
			browserSettings.watch((next) => {
				// Turning pricing on after a denied or missing permission should retry.
				if (next.equivalentPricing && !prefs.equivalentPricing) rates.reset();
				prefs = next;
				t = messagesOf(prefs);
				loadLabels();
				setBackForwardFlag();
				setSmallLogo(document, prefs.smallLogo);
				setPageTheme(document, prefs.theme);
				updateTitle();
				enhancer.all();
			}),
		);
		ctx.onInvalidated(
			storage.defineItem<unknown>(`local:${PRICING_ACCESS_KEY}`).watch(() => {
				rates.reset();
				enhancer.all();
			}),
		);
		ctx.onInvalidated(
			browserWatchers.watch((next) => {
				// The background rewrites watchers after every check; only a change
				// in which listings are watched shows on the page.
				const nextWatched = watchedOf(next);
				const same =
					nextWatched.size === watched.size &&
					[...nextWatched].every((id) => watched.has(id));
				watched = nextWatched;
				if (!same) enhancer.all();
			}),
		);
		ctx.onInvalidated(
			feed.subscribe((_, event) => {
				if (event.kind === "search") {
					loadLabels();
					// Titles matter most in background tabs, where frames do not run.
					updateTitle();
					enhancer.all();
				} else {
					enhancer.items(event.items.map((item) => item.id));
				}
			}),
		);
		ctx.onInvalidated(
			pins.watch((next) => {
				pinned = next;
				enhancer.all();
			}),
		);
		enhancer.all();

		const ui = await createShadowRootUi(ctx, {
			name: "exile-ledger",
			position: "overlay",
			anchor: "body",
			onMount(container) {
				render(
					<SettingsMessages settings={browserSettings} initial={prefs.language}>
						<Panel
							feed={feed}
							settings={browserSettings}
							initialSettings={prefs}
							library={browserLibrary}
							uiState={browserUiState}
							history={browserHistory}
							priceHistory={browserPriceHistory}
							statLabels={statLabels.source}
							filterLabels={filterLabels.source}
							loadLabels={loadSiteLabels}
							syncStatus={browserSyncStatus}
							pins={pins}
							watchers={browserWatchers}
							tradeAccess={browserTradeAccess}
							onOpenSettings={() => {
								// After the extension reloads, an open tab's runtime throws
								// right away instead of rejecting; nothing can be opened then.
								try {
									browser.runtime
										.sendMessage({ type: "exile-ledger:open-settings" })
										.catch(() => {});
								} catch {}
							}}
							onJumpToPin={(id) => jumpToResult(document, id)}
							onReserve={reserver.apply}
							page={() => parseTradeUrl(new URL(location.href))}
						/>
					</SettingsMessages>,
					container,
				);
				return container;
			},
			onRemove(container) {
				if (container) render(null, container);
			},
		});
		ui.mount();
		ctx.onInvalidated(
			installHotkeys(document, {
				hotkeys: () => prefs.hotkeys,
				isOurs: (node) =>
					node instanceof Node && node.getRootNode() === ui.shadow,
				run: (action) => {
					if (action === "togglePanel")
						browserUiState.update((state) => ({
							...state,
							panelOpen: !state.panelOpen,
						}));
					else TRADE_ACTIONS[action](document);
				},
			}),
		);
	},
});
