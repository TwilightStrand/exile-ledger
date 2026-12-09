import { useEffect, useMemo, useState } from "preact/hooks";
import type { BuildItem } from "../../core/builds/buildItem";
import {
	type Draft,
	type DraftFilter,
	draftFor,
	queryFor,
} from "../../core/builds/draft";
import { buildStatIndex } from "../../core/builds/stats";
import { oilsForStat } from "../../core/items/anoint";
import type { TradeStatsReply } from "../../core/messages";
import type { Settings, SettingsSource } from "../../core/settings";
import type { Source } from "../../core/source";
import { buildTradeUrl } from "../../core/tradeUrl";
import { useMessages } from "../i18n";
import { ChevronLeft, Search } from "../icons";
import { BUTTON, PRIMARY_BUTTON } from "../settings/controls";
import { themeStyle } from "../theme";

/** What the page has given us so far; null until the build has loaded. */
export interface BuildState {
	items: BuildItem[];
	/** The league to search in; the editor lets the user change it. */
	league: string;
}

type StatsState = { status: "loading" } | TradeStatsReply;

/** Searches from build pages open on the PoE1 PC trade site, the only one the stat list is for. */
const TRADE_ORIGIN = "https://www.pathofexile.com";

const RARITY_CLASS: Record<string, string> = {
	Unique: "text-[#c87a3a]",
	Rare: "text-[#d9c45c]",
	Magic: "text-[#8a8aff]",
	Normal: "text-ledger-text",
};

function titleOf(item: BuildItem): string {
	return item.name || item.baseType || item.slot;
}

export function tradeUrlFor(
	item: BuildItem,
	draft: Draft,
	league: string,
): string {
	return buildTradeUrl(
		TRADE_ORIGIN,
		{
			game: "poe1",
			type: "search",
			realm: null,
			league,
			searchId: null,
			live: false,
		},
		{ query: queryFor(item, draft) },
	);
}

function Check({
	checked,
	disabled = false,
	label,
	onChange,
}: {
	checked: boolean;
	disabled?: boolean;
	label: string;
	onChange: (checked: boolean) => void;
}) {
	return (
		<input
			type="checkbox"
			class="size-4 shrink-0 accent-ledger-gold disabled:opacity-40"
			aria-label={label}
			checked={checked}
			disabled={disabled}
			onChange={(e) => onChange(e.currentTarget.checked)}
		/>
	);
}

function FilterRow({
	filter,
	showOils,
	onChange,
}: {
	filter: DraftFilter;
	showOils: boolean;
	onChange: (next: DraftFilter) => void;
}) {
	const messages = useMessages();
	const t = messages.builds;
	const searchable = filter.id !== null;
	const oils = showOils && filter.id ? oilsForStat(filter.id) : null;
	return (
		<li class="flex items-start gap-2 py-1">
			<Check
				label={filter.text}
				checked={filter.enabled}
				disabled={!searchable}
				onChange={(enabled) => onChange({ ...filter, enabled })}
			/>
			<div class="min-w-0 flex-1">
				<div
					class={`whitespace-pre-line ${searchable ? "" : "text-ledger-muted"}`}
				>
					{filter.kind !== "explicit" && (
						<span class="mr-1 text-[11px] text-ledger-muted uppercase">
							{t.kinds[filter.kind]}
						</span>
					)}
					{filter.text}
				</div>
				{!searchable && (
					<div class="text-[11px] text-ledger-muted">{t.noStat}</div>
				)}
				{oils && (
					<div class="text-[11px] text-ledger-muted">
						{messages.trade.anointOils(oils, [])}
					</div>
				)}
			</div>
			{searchable && filter.value !== null && (
				<input
					type="number"
					step="any"
					inputMode="decimal"
					aria-label={`${t.minimum}: ${filter.text}`}
					placeholder={t.minimum}
					class="w-16 shrink-0 rounded border border-ledger-border bg-ledger-bg px-1.5 py-0.5 text-right text-[12px] tabular-nums"
					value={filter.min ?? ""}
					onInput={(e) => {
						const raw = e.currentTarget.value.trim();
						const min = raw === "" ? null : Number(raw);
						onChange({
							...filter,
							min: min === null || Number.isFinite(min) ? min : filter.min,
						});
					}}
				/>
			)}
		</li>
	);
}

function Editor({
	item,
	draft,
	league,
	showOils,
	onDraft,
	onLeague,
	onBack,
	onSearch,
}: {
	item: BuildItem;
	draft: Draft;
	league: string;
	showOils: boolean;
	onDraft: (next: Draft) => void;
	onLeague: (league: string) => void;
	onBack: () => void;
	onSearch: () => void;
}) {
	const t = useMessages().builds;
	return (
		<div class="flex flex-col gap-3">
			<div class="flex items-center gap-2">
				<button
					type="button"
					class="rounded p-1 text-ledger-muted hover:text-ledger-gold-bright"
					aria-label={t.back}
					title={t.back}
					onClick={onBack}
				>
					<ChevronLeft class="size-4" />
				</button>
				<div class="min-w-0">
					<div class={`truncate font-semibold ${RARITY_CLASS[item.rarity]}`}>
						{titleOf(item)}
					</div>
					{item.name && item.baseType && (
						<div class="truncate text-[12px] text-ledger-muted">
							{item.baseType}
						</div>
					)}
				</div>
			</div>
			<ul class="flex flex-col">
				{item.rarity === "Unique" && item.name && (
					<li class="flex items-center gap-2 py-1">
						<Check
							label={t.itemName}
							checked={draft.useName}
							onChange={(useName) => onDraft({ ...draft, useName })}
						/>
						<span class="text-ledger-muted">{t.itemName}</span>
						<span class="truncate">{item.name}</span>
					</li>
				)}
				{item.baseType && (
					<li class="flex items-center gap-2 py-1">
						<Check
							label={t.baseType}
							checked={draft.useBase}
							onChange={(useBase) => onDraft({ ...draft, useBase })}
						/>
						<span class="text-ledger-muted">{t.baseType}</span>
						<span class="truncate">{item.baseType}</span>
					</li>
				)}
				{item.links > 1 && (
					<li class="flex items-center gap-2 py-1">
						<Check
							label={t.links}
							checked={draft.useLinks}
							onChange={(useLinks) => onDraft({ ...draft, useLinks })}
						/>
						<span class="text-ledger-muted">{t.links}</span>
						<span class="tabular-nums">{item.links}</span>
					</li>
				)}
			</ul>
			{draft.filters.length > 0 && (
				<ul class="flex flex-col border-ledger-border border-t pt-2">
					{draft.filters.map((filter, i) => (
						<FilterRow
							// Lines can repeat on one item, so position is the identity.
							key={i}
							filter={filter}
							showOils={showOils}
							onChange={(next) =>
								onDraft({
									...draft,
									filters: draft.filters.map((f, j) => (j === i ? next : f)),
								})
							}
						/>
					))}
				</ul>
			)}
			<label class="flex items-center gap-2 border-ledger-border border-t pt-3">
				<span class="text-ledger-muted">{t.league}</span>
				<input
					type="text"
					class="min-w-0 flex-1 rounded border border-ledger-border bg-ledger-bg px-2 py-1"
					value={league}
					onInput={(e) => onLeague(e.currentTarget.value)}
				/>
			</label>
			<button
				type="button"
				class={`${PRIMARY_BUTTON} justify-center`}
				disabled={league.trim() === ""}
				onClick={onSearch}
			>
				<Search class="size-4" />
				{t.search}
			</button>
		</div>
	);
}

export function BuildTrade({
	build,
	stats,
	settings,
	initialSettings,
	onOpenUrl,
	onOpenSettings,
}: {
	build: Source<BuildState | null>;
	/** Asks the background for the trade site's stat list. */
	stats: () => Promise<TradeStatsReply>;
	settings: SettingsSource;
	initialSettings: Settings;
	onOpenUrl: (url: string) => void;
	onOpenSettings: () => void;
}) {
	const t = useMessages().builds;
	const [prefs, setPrefs] = useState(initialSettings);
	const [state, setState] = useState<BuildState | null>(null);
	const [open, setOpen] = useState(false);
	const [statsState, setStatsState] = useState<StatsState | null>(null);
	const [selected, setSelected] = useState<number | null>(null);
	const [draft, setDraft] = useState<Draft | null>(null);
	const [league, setLeague] = useState("");

	useEffect(() => settings.watch(setPrefs), [settings]);
	useEffect(() => {
		build.load().then(setState);
		return build.watch((next) => {
			setState(next);
			// A new character or build replaces the list the selection pointed into.
			setSelected(null);
			setDraft(null);
		});
	}, [build]);
	useEffect(() => {
		if (state) setLeague(state.league);
	}, [state]);

	const loadStats = () => {
		setStatsState({ status: "loading" });
		stats().then(setStatsState, () => setStatsState({ status: "failed" }));
	};
	useEffect(() => {
		if (open && statsState === null) loadStats();
	});

	const index = useMemo(
		() =>
			statsState?.status === "ok" ? buildStatIndex(statsState.entries) : null,
		[statsState],
	);

	if (!state || state.items.length === 0 || !prefs.buildTrade) return null;

	const item = selected === null ? null : (state.items[selected] ?? null);

	return (
		<div
			style={themeStyle(prefs.theme)}
			class="fixed right-4 bottom-4 z-[2147483000] flex flex-col items-end gap-2 font-sans text-[13px] leading-5 text-ledger-text antialiased"
		>
			{open && (
				<section
					aria-label={t.title}
					class="flex max-h-[75vh] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-lg border border-ledger-border bg-ledger-panel shadow-2xl"
				>
					<header class="flex items-center justify-between border-ledger-border border-b bg-gradient-to-b from-ledger-header-from to-ledger-header-to px-3 py-2">
						<h2 class="font-semibold text-ledger-gold">{t.title}</h2>
						<button
							type="button"
							class="rounded px-1.5 text-ledger-muted hover:text-ledger-gold-bright"
							aria-label={t.close}
							title={t.close}
							onClick={() => setOpen(false)}
						>
							×
						</button>
					</header>
					<div class="overflow-y-auto p-3">
						{statsState?.status === "loading" && (
							<p class="text-ledger-muted">{t.loading}</p>
						)}
						{statsState?.status === "no-access" && (
							<div class="flex flex-col gap-2">
								<p>{t.noAccess}</p>
								<button type="button" class={BUTTON} onClick={onOpenSettings}>
									{t.openSettings}
								</button>
							</div>
						)}
						{statsState?.status === "failed" && (
							<div class="flex flex-col gap-2">
								<p>{t.failed}</p>
								<button type="button" class={BUTTON} onClick={loadStats}>
									{t.retry}
								</button>
							</div>
						)}
						{index && item && draft && (
							<Editor
								item={item}
								draft={draft}
								league={league}
								showOils={prefs.anointOils}
								onDraft={setDraft}
								onLeague={setLeague}
								onBack={() => {
									setSelected(null);
									setDraft(null);
								}}
								onSearch={() =>
									onOpenUrl(tradeUrlFor(item, draft, league.trim()))
								}
							/>
						)}
						{index && !item && (
							<ul class="flex flex-col">
								{state.items.map((entry, i) => (
									<li
										// Two identical rings are two entries, so position is the identity.
										key={i}
									>
										<button
											type="button"
											class="flex w-full flex-col rounded px-2 py-1.5 text-left hover:bg-ledger-raised"
											onClick={() => {
												setSelected(i);
												setDraft(draftFor(entry, index, prefs.buildMinPercent));
											}}
										>
											<span class={`truncate ${RARITY_CLASS[entry.rarity]}`}>
												{titleOf(entry)}
											</span>
											{entry.name && entry.baseType && (
												<span class="truncate text-[12px] text-ledger-muted">
													{entry.baseType}
												</span>
											)}
										</button>
									</li>
								))}
							</ul>
						)}
					</div>
				</section>
			)}
			<button
				type="button"
				class={`${PRIMARY_BUTTON} bg-ledger-panel shadow-lg`}
				aria-expanded={open}
				onClick={() => {
					// Reopening retries a list that failed or lacked access, so
					// granting access in settings works without a reload.
					if (
						!open &&
						(statsState?.status === "no-access" ||
							statsState?.status === "failed")
					)
						setStatsState(null);
					setOpen(!open);
				}}
			>
				<Search class="size-4" />
				{t.open}
			</button>
		</div>
	);
}
