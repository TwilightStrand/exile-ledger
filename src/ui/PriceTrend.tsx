import { formatPrice, type PriceSummary } from "../core/priceHistory";
import type { Game } from "../core/tradeUrl";
import { useMessages } from "./i18n";

const ROW_WIDTH = 28;
const ROW_HEIGHT = 12;

export function Sparkline({
	values,
	width = ROW_WIDTH,
	height = ROW_HEIGHT,
}: {
	values: number[];
	width?: number;
	height?: number;
}) {
	const low = Math.min(...values);
	const span = Math.max(...values) - low;
	const step = width / (values.length - 1);
	// A flat line sits in the middle rather than on the bottom edge.
	const y = (value: number) =>
		span === 0
			? height / 2
			: height - 1 - ((value - low) / span) * (height - 2);
	const path = values
		.map((value, i) => `${(i * step).toFixed(1)},${y(value).toFixed(1)}`)
		.join(" ");
	return (
		<svg
			width={width}
			height={height}
			viewBox={`0 0 ${width} ${height}`}
			class="shrink-0 overflow-visible text-ledger-faint"
			aria-hidden="true"
		>
			<polyline
				points={path}
				fill="none"
				stroke="currentColor"
				stroke-width="1.25"
				stroke-linejoin="round"
				stroke-linecap="round"
			/>
		</svg>
	);
}

/**
 * The cheapest listing over the bookmark's visits: a line, the latest price
 * and which way it went. Visual only; the row's link carries the same in
 * words, since the row's hover buttons cover this part.
 */
export function PriceTrend({
	price,
	game,
}: {
	price: PriceSummary;
	game: Game;
}) {
	const t = useMessages();
	const change = price.change ?? 0;
	// Cheaper is the good direction for a buyer; the arrow carries it without colour.
	const tone =
		change < 0 ? "text-ledger-live" : change > 0 ? "text-ledger-warn" : "";
	return (
		<span
			class="flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-ledger-muted"
			aria-hidden="true"
			data-testid="price-trend"
		>
			{price.points.length > 1 && (
				<Sparkline values={price.points.map((p) => p.value)} />
			)}
			<span class={tone}>
				{change < 0 ? "↓" : change > 0 ? "↑" : ""}
				{formatPrice(price.latest.value, price.divine, game, t)}
			</span>
		</span>
	);
}
