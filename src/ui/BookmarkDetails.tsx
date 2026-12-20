import { formatPrice, type PricePoint } from "../core/priceHistory";
import { useMessages } from "./i18n";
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
				<Chip>{bookmark.league}</Chip>
				{bookmark.live && <Chip>{t.common.liveSearch}</Chip>}
				{watched && <Chip>{t.rowDetails.watched}</Chip>}
				{bookmark.done && <Chip>{t.bookmarks.done}</Chip>}
			</div>
			<section class="mt-3 border-t border-ledger-border pt-2.5">
				<Eyebrow>{t.rowDetails.cheapest}</Eyebrow>
				<PriceSection bookmark={bookmark} />
			</section>
		</>
	);
}
