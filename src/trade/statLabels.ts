import {
	type FilterLabels,
	filterListPath,
	parseFilterLabels,
} from "../core/filterLabels";
import {
	parseStatLabels,
	type StatLabels,
	statListPath,
} from "../core/searchNames";
import type { Source } from "../core/source";
import { createMemorySource } from "../core/source";
import type { Game } from "../core/tradeUrl";

/** How long a failed list stays failed before a search asks again. */
export const RETRY_AFTER_MS = 60_000;

export interface ListLoader<T> {
	/** Lists per game, filled in as each arrives. */
	source: Source<Partial<Record<Game, T>>>;
	/** Fetches a game's list once per page; null when it could not be read. */
	load(game: Game): Promise<T | null>;
}

export type StatLabelLoader = ListLoader<StatLabels>;
export type FilterLabelLoader = ListLoader<FilterLabels>;

function createListLoader<T>(
	origin: string,
	pathOf: (game: Game) => string,
	parse: (raw: unknown) => T | null,
	fetchList: (url: string) => Promise<Response>,
): ListLoader<T> {
	const source = createMemorySource<Partial<Record<Game, T>>>({});
	const loads = new Map<Game, Promise<T | null>>();
	function load(game: Game): Promise<T | null> {
		const known = loads.get(game);
		if (known) return known;
		const loading = fetchList(origin + pathOf(game))
			.then((response) => (response.ok ? response.json() : null))
			.then(parse)
			.catch(() => null)
			.then((list) => {
				if (list) source.update((all) => ({ ...all, [game]: list }));
				// Kept failed for a while, so a host without the list is not asked
				// again on every search and settings change.
				else setTimeout(() => loads.delete(game), RETRY_AFTER_MS);
				return list;
			});
		loads.set(game, loading);
		return loading;
	}
	return { source, load };
}

/**
 * The stat list is about 2 MB, so it is held in memory for the page and not
 * stored; the site serves it from its CDN cache, so a reload costs little.
 */
export function createStatLabelLoader(
	origin: string,
	fetchList: (url: string) => Promise<Response> = (url) => fetch(url),
): StatLabelLoader {
	return createListLoader(origin, statListPath, parseStatLabels, fetchList);
}

/** The filter list names the site's filter groups and options, in the site's language. */
export function createFilterLabelLoader(
	origin: string,
	fetchList: (url: string) => Promise<Response> = (url) => fetch(url),
): FilterLabelLoader {
	return createListLoader(origin, filterListPath, parseFilterLabels, fetchList);
}
