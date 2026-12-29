import { useEffect } from "preact/hooks";
import type { Messages } from "../core/i18n/en";
import { formatPrice, type PricePoint } from "../core/priceHistory";
import type { TradeQuery } from "../core/query";
import { type SummaryGroup, summarizeQuery } from "../core/searchSummary";
import type { Game } from "../core/tradeUrl";
import { useMessages } from "./i18n";
import { useSiteLabels } from "./labels";
import { Sparkline } from "./PriceTrend";
import { Chip, Eyebrow } from "./parts";
import type { BookmarkView } from "./viewModels";

const LINE_WIDTH = 112;
const LINE_HEIGHT = 32;

export function SearchName({
	title,
	parts,
}: {
	title: string;
	parts: BookmarkView["titleParts"];
}) {
	return (
		<p class="font-display text-[14px] leading-5 text-ledger-text [overflow-wrap:anywhere]">
			{parts ? (
				<>
					{parts.lead}
					<span class="text-ledger-muted">{parts.rest}</span>
				</>
			) : (
				title
			)}
		</p>
	);
}

function PriceSection({ bookmark }: { bookmark: BookmarkView }) {
	const t = useMessages();
	const price = bookmark.price;
	if (!price) {
		return (
			<p class="mt-1 text-ledger-muted" data-testid="no-price">
				{t.rowDetails.noPrice}
			</p>
		);
	}
	const show = (p: PricePoint) =>
		formatPrice(p.value, price.divine, bookmark.game, t);
	const change = price.change ?? 0;
	const tone =
		change < 0 ? "text-ledger-live" : change > 0 ? "text-ledger-warn" : "";
	const league = price.latest.league;
	return (
		<>
			<div class="mt-1 flex items-end justify-between gap-3">
				<span class={`text-[18px] leading-6 tabular-nums ${tone}`}>
					{change < 0 ? "↓" : change > 0 ? "↑" : ""}
					{show(price.latest)}
				</span>
				{price.points.length > 1 && (
					<Sparkline
						values={price.points.map((p) => p.value)}
						width={LINE_WIDTH}
						height={LINE_HEIGHT}
					/>
				)}
			</div>
			<dl class="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 tabular-nums">
				<dt class="text-ledger-muted">{t.rowDetails.low}</dt>
				<dd class="m-0">{show(price.low)}</dd>
				<dt class="text-ledger-muted">{t.rowDetails.high}</dt>
				<dd class="m-0">{show(price.high)}</dd>
			</dl>
			<p class="mt-1.5 text-[11px] text-ledger-muted">
				{t.rowDetails.tracked(t.time.date(price.since), price.points.length)}
				{league !== bookmark.league ? ` (${league})` : ""}
			</p>
		</>
	);
}

function groupTitle(group: SummaryGroup, t: Messages): string | null {
	if (group.kind === "filters") return group.title;
	const titles = t.rowDetails.statGroups;
	switch (group.type) {
		case "and":
			return titles.and;
		case "not":
			return titles.not;
		case "if":
			return titles.if;
		case "count":
			return titles.count(group.range);
		case "weight":
		case "weight2":
			return titles.weight(group.range);
		default:
			return group.type;
	}
}

function hasStats(query: TradeQuery): boolean {
	return (query.query.stats ?? []).some((group) => group.filters.length > 0);
}

export function FilterSection({
	query,
	game,
}: {
	query: TradeQuery;
	game: Game;
}) {
	const t = useMessages();
	const site = useSiteLabels();
	const { load } = site;
	useEffect(() => {
		load(game, hasStats(query));
	}, [load, game, query]);
	const groups = summarizeQuery(
		query,
		site.stats[game] ?? null,
		site.filters[game] ?? null,
	);
	if (groups.length === 0) return null;
	return (
		<section
			class="mt-3 border-t border-ledger-border pt-2.5"
			data-testid="search-filters"
		>
			<Eyebrow>{t.rowDetails.filters}</Eyebrow>
			{groups.map((group, i) => (
				<div
					key={i}
					class={`mt-1.5 ${group.off ? "line-through decoration-ledger-muted" : ""}`}
				>
					{(groupTitle(group, t) || group.off) && (
						<p class="text-[11px] text-ledger-muted">
							{groupTitle(group, t)}
							{group.off && ` (${t.rowDetails.off})`}
						</p>
					)}
					<ul class="m-0 list-none p-0">
						{group.lines.map((line, j) => (
							<li
								key={j}
								class={`flex items-baseline justify-between gap-3 ${line.off ? "text-ledger-muted line-through" : ""}`}
							>
								<span class="min-w-0 [overflow-wrap:anywhere]">
									{line.label}
									{line.kind && (
										<span class="text-ledger-muted">
											{" "}
											· {t.builds.kinds[line.kind]}
										</span>
									)}
									{line.off && ` (${t.rowDetails.off})`}
								</span>
								{line.value && (
									<span class="shrink-0 tabular-nums text-ledger-muted">
										{line.value}
									</span>
								)}
							</li>
						))}
					</ul>
				</div>
			))}
		</section>
	);
}

/** What a bookmark row's popover shows: the whole name, where it searches, and its price line. */
export function BookmarkDetails({
	bookmark,
	watched,
}: {
	bookmark: BookmarkView;
	watched: boolean;
}) {
	const t = useMessages();
	return (
		<>
			<SearchName title={bookmark.title} parts={bookmark.titleParts} />
			<div class="mt-2 flex flex-wrap gap-1.5">
				{bookmark.league && <Chip>{bookmark.league}</Chip>}
				{bookmark.live && <Chip>{t.common.liveSearch}</Chip>}
				{watched && <Chip>{t.rowDetails.watched}</Chip>}
				{bookmark.done && <Chip>{t.bookmarks.done}</Chip>}
			</div>
			<section class="mt-3 border-t border-ledger-border pt-2.5">
				<Eyebrow>{t.rowDetails.cheapest}</Eyebrow>
				<PriceSection bookmark={bookmark} />
			</section>
			{bookmark.query && (
				<FilterSection query={bookmark.query} game={bookmark.game} />
			)}
		</>
	);
}
