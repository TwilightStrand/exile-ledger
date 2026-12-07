import type { Bookmark } from "./model";
import {
	buildTradeUrl,
	type Game,
	type ParsedTradeUrl,
	type TradeLocation,
} from "./tradeUrl";

/** The parts of a bookmark or history entry needed to open it. */
export type OpenableSearch = Pick<
	Bookmark,
	"game" | "league" | "query" | "searchId" | "live" | "tradeType"
>;

function openTarget(
	bookmark: OpenableSearch,
	page: ParsedTradeUrl,
	leagues: Partial<Record<Game, string | undefined>>,
): TradeLocation {
	const { location } = page;
	// Another game's bookmark opens in the league last open for that game, so
	// an ended league in the bookmark does not win over a current one.
	const sameGame = location.game === bookmark.game;
	return {
		game: bookmark.game,
		type: bookmark.tradeType ?? "search",
		realm: sameGame ? location.realm : bookmark.game === "poe2" ? "poe2" : null,
		league: sameGame
			? location.league
			: (leagues[bookmark.game] ?? bookmark.league),
		searchId: bookmark.searchId ?? null,
		live: bookmark.live,
	};
}

/** The realm and league a bookmark's search runs in when opened from the page. */
export function bookmarkMarket(
	bookmark: OpenableSearch,
	page: ParsedTradeUrl,
	leagues: Partial<Record<Game, string | undefined>> = {},
): { realm: string | null; league: string } {
	const { realm, league } = openTarget(bookmark, page, leagues);
	// Mirrors bookmarkHref: only a search id without a query keeps its own league.
	const ownLeague =
		!bookmark.query &&
		!(bookmark.live && bookmark.searchId && league === bookmark.league);
	return { realm, league: ownLeague ? bookmark.league || league : league };
}

/**
 * Where a bookmark opens from the given page. The stored query goes through
 * `?q=` in the page's league, so bookmarks outlive a league change. Search IDs
 * only work in the league they were made in, so they are used for live
 * searches still in that league and for imports that have no query.
 */
export function bookmarkHref(
	bookmark: OpenableSearch,
	page: ParsedTradeUrl,
	leagues: Partial<Record<Game, string | undefined>> = {},
): string {
	const { origin } = page;
	const target = openTarget(bookmark, page, leagues);
	const { league } = target;

	const sameLeague = league === bookmark.league;
	if (bookmark.live && bookmark.searchId && sameLeague) {
		return buildTradeUrl(origin, target);
	}
	if (bookmark.query) {
		return buildTradeUrl(origin, target, { query: bookmark.query });
	}
	// Better Trading exports carry no league; their search IDs open in the page's.
	return buildTradeUrl(origin, {
		...target,
		league: bookmark.league || league,
		live: false,
	});
}

/** A search watcher's query on the site and league it watches, as a fresh search. */
export function searchWatcherHref(watcher: {
	origin: string;
	game: Bookmark["game"];
	realm: string | null;
	league: string;
	query: NonNullable<Bookmark["query"]>;
}): string {
	return buildTradeUrl(
		watcher.origin,
		{
			game: watcher.game,
			type: "search",
			realm: watcher.realm,
			league: watcher.league,
			searchId: null,
			live: false,
		},
		{ query: watcher.query },
	);
}
