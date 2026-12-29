/// <reference types="vite/client" />

import { type ComponentChildren, render } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { decodePobCode, parsePobBuild } from "../src/core/builds/pob";
import { compactStats } from "../src/core/builds/stats";
import {
	type FilterLabelsByGame,
	parseFilterLabels,
} from "../src/core/filterLabels";
import { createMemoryLibrary, emptyLibrary } from "../src/core/library";
import type { PriceHistory } from "../src/core/priceHistory";
import {
	parseStatLabels,
	type StatLabelsByGame,
} from "../src/core/searchNames";
import {
	createMemorySettings,
	DEFAULT_SETTINGS,
	type PanelSide,
} from "../src/core/settings";
import { createMemorySource } from "../src/core/source";
import { OFF_STATUS, type SyncStatus } from "../src/core/syncEngine";
import { DEFAULT_THEME, THEME_IDS, type ThemeId } from "../src/core/themes";
import { type Game, parseTradeUrl } from "../src/core/tradeUrl";
import type { Watcher } from "../src/core/watchers";
import { createCaptureFeed } from "../src/trade/captureFeed";
import { type BuildState, BuildTrade } from "../src/ui/builds/BuildTrade";
import { Panel, type Reserve, TABS, type TabId } from "../src/ui/Panel";
import { SettingsPage } from "../src/ui/settings/SettingsPage";
import { themeStyle } from "../src/ui/theme";
import pobbCode from "../tests/fixtures/builds/pobb-uAAxQhuzsKah.txt?raw";
import tradeStats from "../tests/fixtures/builds/stats-poe1.json";
import poe1Filters from "../tests/fixtures/trade/poe1-filters.json";
import poe2Filters from "../tests/fixtures/trade/poe2-filters.json";
import poe2Stats from "../tests/fixtures/trade/poe2-stats-sample.json";
import { capturedPage } from "./capturedPage";
import { fixturesFor } from "./enhance";
import { MOCK_NOW, mocksInLeague } from "./mocks";
import panelCss from "./preview.css?inline";
import { fillRows, loadTradeCss } from "./realRows";

// URL parameters pick the starting state, so each state is one link away:
// ?search=1&data=1&side=right&open=0&tab=history&game=poe1&theme=bone&sync=quota
const params = new URLSearchParams(location.search);
const onCapture = document.documentElement.hasAttribute("data-preview-capture");
if (!onCapture) {
	const style = document.createElement("style");
	style.textContent = panelCss;
	document.head.append(style);
}
const startCompact = params.get("compact") === "1";
const startTheme: ThemeId =
	THEME_IDS.find((id) => id === params.get("theme")) ?? DEFAULT_THEME;
const startSide: PanelSide = params.get("side") === "right" ? "right" : "left";
const startMode = params.get("mode") === "overlay" ? "overlay" : "push";
const startTab: TabId =
	TABS.find((t) => t === params.get("tab")) ?? "bookmarks";

const pageUrl = new URL(
	params.get("game") === "poe1" || params.get("search") === "empower"
		? "https://www.pathofexile.com/trade/search/Standard"
		: "https://www.pathofexile.com/trade2/search/poe2/Standard",
);
const pageInfo =
	(onCapture ? capturedPage(document) : null) ?? parseTradeUrl(pageUrl);
const page = () => pageInfo;
const pageGame: Game = pageInfo?.location.game ?? "poe2";
const pageLeague = pageInfo?.location.league ?? "Standard";
const pageRealm = pageInfo?.location.realm ?? null;
const SYNC_STATES = [
	"off",
	"on",
	"waiting",
	"quota",
	"newer",
	"error",
] as const satisfies readonly SyncStatus["state"][];
const startSync: SyncStatus = {
	...OFF_STATUS,
	state: SYNC_STATES.find((s) => s === params.get("sync")) ?? "off",
	error: params.get("sync") === "error" ? "Sync storage is unavailable." : null,
};

// ?search=empower shows a search the checks flag: an uncorrupted level 4 Empower.
const EMPOWER_SEARCH = {
	query: {
		query: {
			type: "Empower Support",
			filters: {
				misc_filters: {
					filters: { gem_level: { min: 4 }, corrupted: { option: "false" } },
				},
			},
		},
	},
	searchId: "empower",
	total: 0,
	resultIds: [],
};

// The trade site is not here, so a move to another game's site reloads the
// plain preview on that game instead.
const previewNavigate = (href: string) => {
	const root = new URL(href).pathname.split("/")[1];
	const game = root === "trade2" ? "poe2" : root === "trade" ? "poe1" : null;
	if (!game) return;
	const next = new URLSearchParams(location.search);
	next.set("game", game);
	location.assign(`/?${next}`);
};

const grantAccess = async () => true;

const { MOCK_HISTORY, MOCK_LIBRARY, MOCK_PRICES } = mocksInLeague(
	pageGame,
	pageLeague,
);
const PREVIEW_PRICES = createMemorySource<PriceHistory>(MOCK_PRICES);
const NO_PRICES = createMemorySource<PriceHistory>({});

const poe2StatLabels = parseStatLabels(poe2Stats);
const PREVIEW_LABELS = createMemorySource<StatLabelsByGame>(
	poe2StatLabels ? { poe2: poe2StatLabels } : {},
);

const previewFilters = (raw: unknown, game: Game): FilterLabelsByGame => {
	const labels = parseFilterLabels(raw);
	return labels ? { [game]: labels } : {};
};
const PREVIEW_FILTERS = createMemorySource<FilterLabelsByGame>({
	...previewFilters(poe1Filters, "poe1"),
	...previewFilters(poe2Filters, "poe2"),
});

function feedFor(withSearch: boolean) {
	const feed = createCaptureFeed();
	if (withSearch && params.get("search") === "empower") {
		feed.push({
			kind: "search",
			game: "poe1",
			realm: null,
			league: pageLeague,
			search: EMPOWER_SEARCH,
		});
		return feed;
	}
	const { search, items } = fixturesFor(pageGame);
	if (withSearch && search) {
		feed.push({
			kind: "search",
			game: pageGame,
			realm: pageRealm,
			league: pageLeague,
			search,
		});
		feed.push({
			kind: "results",
			game: pageGame,
			queryId: search.searchId,
			items,
		});
	}
	return feed;
}

/** Mounts children in a shadow root with the panel CSS, as the content script does. */
function ShadowHost({ children }: { children: ComponentChildren }) {
	const host = useRef<HTMLDivElement>(null);
	const [root, setRoot] = useState<HTMLElement | null>(null);
	useEffect(() => {
		const el = host.current;
		if (!el || el.shadowRoot) return;
		const shadow = el.attachShadow({ mode: "open" });
		const style = document.createElement("style");
		style.textContent = panelCss;
		const mount = document.createElement("div");
		shadow.append(style, mount);
		setRoot(mount);
	}, []);
	// A portal keeps the panel in this tree; a second render() root updated from
	// an effect trips Preact's hook bookkeeping when the two trees talk.
	return <div ref={host}>{root && createPortal(children, root)}</div>;
}

/** The trade site's own row markup and CSS, with our buttons and marks on it. */
function RealTradePage() {
	const rows = useRef<HTMLDivElement>(null);
	useEffect(() => {
		document.documentElement.classList.add("poe-next");
		document.body.classList.add("modern", "trade", "en_US");
		loadTradeCss(document);
		if (rows.current) fillRows(rows.current, pageGame, pageLeague);
	}, []);
	return (
		<div class="container-fluid full">
			<div class="content">
				<div class="wrapper">
					<div id="trade">
						<div data-v-984b197d="" class="results">
							<div data-v-984b197d="" class="resultset" ref={rows} />
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}

function Controls({
	withSearch,
	setWithSearch,
	withData,
	setWithData,
	settings,
}: {
	withSearch: boolean;
	setWithSearch: (v: boolean) => void;
	withData: boolean;
	setWithData: (v: boolean) => void;
	settings: ReturnType<typeof createMemorySettings>;
}) {
	const [theme, setTheme] = useState<ThemeId>(startTheme);
	useEffect(() => settings.watch((s) => setTheme(s.theme)), [settings]);
	return (
		<div
			class="fixed right-4 bottom-4 z-[2147483001] flex flex-col gap-2 rounded-md border border-ledger-border bg-ledger-surface/95 p-3 text-[12px] text-ledger-text"
			style={themeStyle(theme)}
		>
			<p class="font-display text-ledger-gold">Preview</p>
			<label class="flex items-center justify-between gap-2">
				Theme
				<select
					class="rounded border border-ledger-border bg-ledger-bg px-1 py-0.5"
					value={theme}
					onChange={(e) => {
						const next = THEME_IDS.find((id) => id === e.currentTarget.value);
						if (next) settings.save({ theme: next });
					}}
				>
					{THEME_IDS.map((id) => (
						<option key={id} value={id}>
							{id}
						</option>
					))}
				</select>
			</label>
			<label class="flex items-center gap-1.5">
				<input
					type="checkbox"
					checked={withSearch}
					onChange={() => setWithSearch(!withSearch)}
				/>
				Captured search
			</label>
			<label class="flex items-center gap-1.5">
				<input
					type="checkbox"
					checked={withData}
					onChange={() => setWithData(!withData)}
				/>
				Bookmarks and history
			</label>
			<button
				type="button"
				class="rounded border border-ledger-border px-2 py-0.5"
				onClick={async () => {
					const { panelSide } = await settings.load();
					settings.save({ panelSide: panelSide === "left" ? "right" : "left" });
				}}
			>
				Switch side
			</button>
			<button
				type="button"
				class="rounded border border-ledger-border px-2 py-0.5"
				onClick={async () => {
					const { panelMode } = await settings.load();
					settings.save({
						panelMode: panelMode === "push" ? "overlay" : "push",
					});
				}}
			>
				Toggle push
			</button>
		</div>
	);
}

function Preview() {
	const settings = useMemo(
		() =>
			createMemorySettings({
				panelSide: startSide,
				panelMode: startMode,
				theme: startTheme,
				compact: startCompact,
			}),
		[],
	);
	const [withSearch, setWithSearch] = useState(
		params.get("search") === "1" || params.get("search") === "empower",
	);
	const [withData, setWithData] = useState(params.get("data") !== "0");
	const [reserve, setReserve] = useState<Reserve>({
		side: "left",
		width: null,
		resizing: false,
	});
	const feed = useMemo(() => feedFor(withSearch), [withSearch]);
	const history = useMemo(
		() => createMemorySource(withData ? MOCK_HISTORY : []),
		[withData],
	);
	const library = useMemo(
		() => createMemoryLibrary(withData ? MOCK_LIBRARY : emptyLibrary()),
		[withData],
	);
	const syncStatus = useMemo(() => createMemorySource(startSync), []);

	useEffect(() => {
		if (!onCapture) return;
		const body = document.body.style;
		body.transition = "margin 200ms";
		body.marginLeft = reserve.side === "left" ? (reserve.width ?? "0px") : "";
		body.marginRight = reserve.side === "right" ? (reserve.width ?? "0px") : "";
	}, [reserve]);

	const panel = (
		<>
			<ShadowHost>
				<Panel
					key={`${withSearch}-${withData}`}
					feed={feed}
					settings={settings}
					library={library}
					page={page}
					history={history}
					statLabels={PREVIEW_LABELS}
					filterLabels={PREVIEW_FILTERS}
					priceHistory={withData ? PREVIEW_PRICES : NO_PRICES}
					syncStatus={syncStatus}
					initiallyOpen={params.get("open") !== "0"}
					initialTab={startTab}
					now={MOCK_NOW}
					onReserve={setReserve}
					navigate={previewNavigate}
				/>
			</ShadowHost>
			{params.get("controls") !== "0" && (
				<ShadowHost>
					<Controls
						withSearch={withSearch}
						setWithSearch={setWithSearch}
						withData={withData}
						setWithData={setWithData}
						settings={settings}
					/>
				</ShadowHost>
			)}
		</>
	);
	if (onCapture) return panel;
	return (
		<div class="min-h-screen bg-[#000] font-sans text-ledger-text">
			<div
				class="transition-[margin] duration-200"
				style={{
					[reserve.side === "left" ? "marginLeft" : "marginRight"]:
						reserve.width ?? "0px",
				}}
			>
				<RealTradePage />
			</div>
			{panel}
		</div>
	);
}

function SettingsPreview() {
	const settings = useMemo(
		() => createMemorySettings({ theme: startTheme }),
		[],
	);
	const library = useMemo(() => createMemoryLibrary(MOCK_LIBRARY), []);
	const history = useMemo(() => createMemorySource(MOCK_HISTORY), []);
	return (
		<SettingsPage
			settings={settings}
			library={library}
			history={history}
			syncStatus={createMemorySource<SyncStatus>({
				...OFF_STATUS,
				state: "on",
				usedBytes: 23_500,
				lastSyncAt: Date.now() - 90_000,
			})}
			requestPricingAccess={grantAccess}
			hasPricingAccess={grantAccess}
			requestTradeAccess={async () => true}
			hasTradeAccess={async () => true}
			requestBuildAccess={async () => true}
			hasBuildAccess={async () => true}
			requestNotifications={async () => true}
			hasNotifications={async () => true}
			watchers={createMemorySource<Watcher[]>([])}
			version="0.1.0"
			download={(name, text) => console.info("download", name, text.length)}
		/>
	);
}

/** The build-site panel on a pobb.in fixture build: ?page=build */
function BuildPreview() {
	const settings = useMemo(
		() => createMemorySettings({ theme: startTheme, buildTrade: true }),
		[],
	);
	const build = useMemo(() => createMemorySource<BuildState | null>(null), []);
	useEffect(() => {
		decodePobCode(pobbCode).then((xml) => {
			build.update(() => ({
				items: xml ? parsePobBuild(xml) : [],
				league: "Standard",
			}));
		});
	}, [build]);
	return (
		<div class="min-h-screen bg-[#1b1b1b]">
			<BuildTrade
				build={build}
				stats={async () => ({
					status: "ok",
					entries: compactStats(tradeStats) ?? [],
				})}
				settings={settings}
				initialSettings={{
					...DEFAULT_SETTINGS,
					theme: startTheme,
					buildTrade: true,
				}}
				onOpenUrl={(url) => console.info("open", url)}
				onOpenSettings={() => {}}
			/>
		</div>
	);
}

const root = document.getElementById("app");
if (root)
	render(
		params.get("page") === "settings" ? (
			<SettingsPreview />
		) : params.get("page") === "build" ? (
			<BuildPreview />
		) : (
			<Preview />
		),
		root,
	);
