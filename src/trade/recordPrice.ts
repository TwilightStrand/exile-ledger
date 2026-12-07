import type { Bookmark } from "../core/model";
import {
	cheapestPoint,
	type PricePoint,
	searchKey,
} from "../core/priceHistory";
import type { Rates } from "../core/pricing";
import type { CaptureState } from "./captureFeed";

/** One per search shown, so a page records each search once. */
export function priceRecordKey(capture: CaptureState): string | null {
	const search = capture.search;
	return search
		? `${search.game}:${search.realm ?? ""}:${search.league}:${search.search.searchId}`
		: null;
}

export interface PriceRecord {
	/** `priceRecordKey` of the search. */
	key: string;
	/** Every bookmark of this search; the same search may be saved twice. */
	bookmarkIds: string[];
	point: PricePoint;
}

/**
 * The point to record for a bookmarked, price-sorted search, or null. Live
 * searches are left out: new listings arrive one by one and never sorted.
 * Bookmarks are matched by query, since opening one through `?q=` gives a new
 * search id; one imported without a query can only match by id.
 */
export function priceRecordFor(
	capture: CaptureState,
	bookmarks: readonly Bookmark[],
	live: boolean,
	ratesFor: (game: Bookmark["game"], league: string) => Rates | null,
	now: number,
): PriceRecord | null {
	const { search, results } = capture;
	const recordKey = priceRecordKey(capture);
	if (!search || recordKey === null || live) return null;
	const key = searchKey(search.search.query);
	const bookmarkIds = bookmarks
		.filter(
			(b) =>
				b.game === search.game &&
				(b.query
					? searchKey(b.query) === key
					: b.searchId === search.search.searchId),
		)
		.map((b) => b.id);
	if (bookmarkIds.length === 0) return null;
	const point = cheapestPoint(
		search.game,
		{ realm: search.realm, league: search.league },
		search.search.query,
		search.search.resultIds,
		results,
		ratesFor(search.game, search.league),
		now,
	);
	return point
		? {
				key: recordKey,
				bookmarkIds,
				point,
			}
		: null;
}
