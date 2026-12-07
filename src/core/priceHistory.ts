import * as v from "valibot";
import { en, type Messages } from "./i18n/en";
import { DISPLAY_CURRENCIES, formatEquivalent, type Rates } from "./pricing";
import type { TradeQuery } from "./query";
import type { ResultItem } from "./tradeApi";
import type { Game } from "./tradeUrl";

/** Enough for a trend at a glance; the store is local, so the cap is about clutter. */
export const PRICE_POINTS = 30;

/** Visits closer together than this count as one, so reloads do not crowd the line. */
export const SAME_VISIT_MS = 10 * 60_000;

const PricePointSchema = v.object({
	at: v.number(),
	/** The cheapest listing, in the game's base currency (chaos or exalted). */
	value: v.number(),
	/** Base currency per divine at the time, to show dear items in divines. */
	divine: v.nullable(v.number()),
	/** Prices from different realms and leagues are different markets. */
	realm: v.nullable(v.string()),
	league: v.string(),
	/** `searchKey` of the query priced, so an overwritten bookmark starts a new line. */
	key: v.string(),
});
export type PricePoint = v.InferOutput<typeof PricePointSchema>;

/** Cheapest-listing points per bookmark id, oldest first. */
export type PriceHistory = Record<string, PricePoint[]>;

export function parsePriceHistory(raw: unknown): PriceHistory {
	const parsed = v.safeParse(v.record(v.string(), v.array(v.unknown())), raw);
	if (!parsed.success) return {};
	const history: PriceHistory = {};
	for (const [id, points] of Object.entries(parsed.output)) {
		const kept = points.flatMap((point) => {
			const one = v.safeParse(PricePointSchema, point);
			return one.success ? [one.output] : [];
		});
		if (kept.length > 0) history[id] = kept;
	}
	return history;
}

function canonical(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
	if (value !== null && typeof value === "object")
		return `{${Object.entries(value)
			.filter(([, inner]) => inner !== undefined)
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
			.map(([k, inner]) => `${JSON.stringify(k)}:${canonical(inner)}`)
			.join(",")}}`;
	return JSON.stringify(value);
}

// Stored queries are replaced, never changed in place, so a key per object
// stays right; the panel and every results pass hash the whole library.
const searchKeys = new WeakMap<TradeQuery, string>();

/**
 * The same query whatever its key order, as a short hash. Bookmarks open
 * through `?q=`, so the site makes a new search id each time and in each
 * league; the query is what stays the same.
 */
export function searchKey(query: TradeQuery): string {
	const known = searchKeys.get(query);
	if (known !== undefined) return known;
	let hash = 0x811c9dc5;
	for (const char of canonical(query)) {
		hash ^= char.codePointAt(0) ?? 0;
		hash = Math.imul(hash, 0x01000193) >>> 0;
	}
	const key = hash.toString(36);
	searchKeys.set(query, key);
	return key;
}

/** Only a price-sorted search lists its cheapest item first. */
function sortedByPrice(query: TradeQuery): boolean {
	const sort = query.sort;
	if (sort === undefined) return true;
	const keys = Object.keys(sort);
	return keys.length === 1 && sort.price === "asc";
}

export interface Market {
	realm: string | null;
	league: string;
}

const sameMarket = (a: Market, b: Market) =>
	a.realm === b.realm && a.league === b.league;

/**
 * The cheapest fetched listing in the base currency, or null when it cannot
 * be known: the search is not sorted by price, no listing has been fetched or
 * the first has no price, or it is in another currency and there are no
 * rates to convert it.
 */
export function cheapestPoint(
	game: Game,
	{ realm, league }: Market,
	query: TradeQuery,
	resultIds: readonly string[],
	results: ReadonlyMap<string, ResultItem>,
	rates: Rates | null,
	at: number,
): PricePoint | null {
	if (!sortedByPrice(query)) return null;
	// The first id may be a listing removed since the search; the site
	// leaves it out of the fetch, and the next one is still the cheapest.
	const first = resultIds.find((id) => results.has(id));
	const price = first === undefined ? null : results.get(first)?.price;
	if (!price || price.amount <= 0) return null;
	const [base] = DISPLAY_CURRENCIES[game];
	const baseValue = rates?.values[base];
	const divineValue = rates?.values.divine;
	const divine =
		baseValue !== undefined && divineValue !== undefined
			? divineValue / baseValue
			: null;
	const key = searchKey(query);
	if (price.currency === base)
		return { at, value: price.amount, divine, realm, league, key };
	const currencyValue = rates?.values[price.currency];
	if (baseValue === undefined || currencyValue === undefined) return null;
	return {
		at,
		value: (price.amount * currencyValue) / baseValue,
		divine,
		realm,
		league,
		key,
	};
}

/**
 * Adds a point, replacing the last one when it is the same visit of the same
 * search. The visit keeps its first time, so reopening a bookmark every few
 * minutes does not stretch one visit forever.
 */
export function recordPrice(
	history: PriceHistory,
	bookmarkId: string,
	point: PricePoint,
	keep: ReadonlySet<string>,
): PriceHistory {
	const next: PriceHistory = {};
	// Bookmarks deleted since are dropped here, so the store does not grow.
	for (const [id, points] of Object.entries(history))
		if (keep.has(id)) next[id] = points;
	const points = next[bookmarkId] ?? [];
	const last = points.at(-1);
	const sameVisit =
		last !== undefined &&
		last.key === point.key &&
		sameMarket(last, point) &&
		point.at - last.at < SAME_VISIT_MS;
	next[bookmarkId] = (
		sameVisit
			? [...points.slice(0, -1), { ...point, at: last.at }]
			: [...points, point]
	).slice(-PRICE_POINTS);
	return next;
}

export interface PriceSummary {
	points: PricePoint[];
	latest: PricePoint;
	previous: PricePoint | null;
	/** The latest value against the one before, as a fraction; null with one point. */
	change: number | null;
	low: PricePoint;
	high: PricePoint;
	since: number;
	/** The newest divine rate in the line, so every point is shown in the same units. */
	divine: number | null;
}

/**
 * The line for a bookmark: points of its current query (for a bookmark
 * without one, the latest point's) in the market it opens in, or without a
 * page to tell, the latest point's.
 */
export function summarize(
	all: readonly PricePoint[],
	key: string | null,
	market: Market | null,
): PriceSummary | null {
	const wanted = key ?? all.at(-1)?.key;
	const ofQuery = all.filter((p) => p.key === wanted);
	const where = market ?? ofQuery.at(-1);
	const points = where ? ofQuery.filter((p) => sameMarket(p, where)) : [];
	const latest = points.at(-1);
	const first = points[0];
	if (!latest || !first) return null;
	const previous = points.at(-2) ?? null;
	let low = first;
	let high = first;
	for (const p of points) {
		if (p.value < low.value) low = p;
		if (p.value > high.value) high = p;
	}
	return {
		points,
		latest,
		previous,
		change: previous ? (latest.value - previous.value) / previous.value : null,
		low,
		high,
		since: first.at,
		divine: points.findLast((p) => p.divine !== null)?.divine ?? null,
	};
}

/** In divines once a value is worth one, else in the base currency. */
export function formatPrice(
	value: number,
	divine: number | null,
	game: Game,
	t: Messages = en,
): string {
	if (divine !== null && value >= divine)
		return formatEquivalent({ currency: "divine", amount: value / divine }, t);
	return formatEquivalent(
		{ currency: DISPLAY_CURRENCIES[game][0], amount: value },
		t,
	);
}

/** The line in words, for the row's tooltip and screen readers. */
export function describePrice(
	price: PriceSummary,
	game: Game,
	t: Messages = en,
): string {
	const show = (p: PricePoint) => formatPrice(p.value, price.divine, game, t);
	return t.bookmarks.priceTrend(
		show(price.latest),
		price.previous ? show(price.previous) : null,
		show(price.low),
		show(price.high),
		t.time.date(price.since),
	);
}
