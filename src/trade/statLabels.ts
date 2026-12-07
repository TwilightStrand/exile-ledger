import {
	parseStatLabels,
	type StatLabels,
	type StatLabelsByGame,
	statListPath,
} from "../core/searchNames";
import type { Source } from "../core/source";
import { createMemorySource } from "../core/source";
import type { Game } from "../core/tradeUrl";

/** How long a failed list stays failed before a search asks again. */
export const RETRY_AFTER_MS = 60_000;

export interface StatLabelLoader {
	/** Labels per game, filled in as each list arrives. */
	source: Source<StatLabelsByGame>;
	/** Fetches a game's list once per page; null when it could not be read. */
	load(game: Game): Promise<StatLabels | null>;
}

/**
 * The stat list is about 2 MB, so it is held in memory for the page and not
 * stored; the site serves it from its CDN cache, so a reload costs little.
 */
export function createStatLabelLoader(
	origin: string,
	fetchList: (url: string) => Promise<Response> = (url) => fetch(url),
): StatLabelLoader {
	const source = createMemorySource<StatLabelsByGame>({});
	const loads = new Map<Game, Promise<StatLabels | null>>();
	function load(game: Game): Promise<StatLabels | null> {
		const known = loads.get(game);
		if (known) return known;
		const loading = fetchList(origin + statListPath(game))
			.then((response) => (response.ok ? response.json() : null))
			.then(parseStatLabels)
			.catch(() => null)
			.then((labels) => {
				if (labels) source.update((all) => ({ ...all, [game]: labels }));
				// Kept failed for a while, so a host without the list is not asked
				// again on every search and settings change.
				else setTimeout(() => loads.delete(game), RETRY_AFTER_MS);
				return labels;
			});
		loads.set(game, loading);
		return loading;
	}
	return { source, load };
}
