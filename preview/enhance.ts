import { parseNamedOverview, parseOverview } from "../src/core/pricing";
import { DEFAULT_THEME } from "../src/core/themes";
import {
	parseFetchResponse,
	parseSearch,
	type ResultItem,
	type SearchCapture,
} from "../src/core/tradeApi";
import type { Game } from "../src/core/tradeUrl";
import { annotateAnoints } from "../src/trade/anointOils";
import type { CaptureState } from "../src/trade/captureFeed";
import {
	installPageStyles,
	setPageTheme,
	setSmallLogo,
} from "../src/trade/enhanceResults";
import { annotatePrices } from "../src/trade/equivalentPrices";
import { annotateResults } from "../src/trade/resultHelpers";
import poe1Rates from "../tests/fixtures/poe-ninja/poe1-currency-standard.json";
import poe1Oils from "../tests/fixtures/poe-ninja/poe1-oils-covens.json";
import poe2Rates from "../tests/fixtures/poe-ninja/poe2-currency-standard.json";
import poe1Anointed from "../tests/fixtures/trade/poe1-fetch-anointed.json";
import poe1Fetch from "../tests/fixtures/trade/poe1-fetch-response.json";
import poe1SearchRequest from "../tests/fixtures/trade/poe1-search-request.json";
import poe1SearchResponse from "../tests/fixtures/trade/poe1-search-response.json";
import poe2Fetch from "../tests/fixtures/trade/poe2-fetch-response.json";
import poe2RingsFetch from "../tests/fixtures/trade/poe2-rings-fetch.json";
import poe2SearchRequest from "../tests/fixtures/trade/poe2-search-request.json";
import poe2SearchResponse from "../tests/fixtures/trade/poe2-search-response.json";

export interface GameFixtures {
	search: SearchCapture | null;
	/** Items the result rows take in turn. */
	items: ResultItem[];
	/** Further items only some rows use, such as the anointed amulet. */
	extra: ResultItem[];
}

const FIXTURES: Record<Game, GameFixtures> = {
	poe1: {
		search: parseSearch(poe1SearchRequest, poe1SearchResponse),
		items: parseFetchResponse(poe1Fetch) ?? [],
		extra: parseFetchResponse(poe1Anointed) ?? [],
	},
	poe2: {
		search: parseSearch(poe2SearchRequest, poe2SearchResponse),
		items: [
			...(parseFetchResponse(poe2RingsFetch) ?? []),
			...(parseFetchResponse(poe2Fetch) ?? []),
		],
		extra: [],
	},
};

export const fixturesFor = (game: Game): GameFixtures => FIXTURES[game];

function ratesFor(game: Game, league: string) {
	if (game === "poe2") return parseOverview(poe2Rates, "poe2", league, 0);
	const base = parseOverview(poe1Rates, "poe1", league, 0);
	return base && { ...base, oils: parseNamedOverview(poe1Oils) };
}

/**
 * Runs the result enhancers with every option on, over the game's fixture
 * search, as the content script would after capturing the site's API calls.
 */
export function enhance(
	doc: Document,
	game: Game,
	league: string,
	smallLogo = false,
): void {
	const { search, items, extra } = fixturesFor(game);
	if (!search) return;
	const capture: CaptureState = {
		search: {
			kind: "search",
			game,
			realm: game === "poe2" ? "poe2" : null,
			league,
			search,
		},
		results: new Map([...items, ...extra].map((i) => [i.id, i])),
	};
	installPageStyles(doc);
	setPageTheme(doc, DEFAULT_THEME);
	setSmallLogo(doc, smallLogo);
	annotateResults(doc, capture, {
		listingTime: true,
		socketWarning: true,
		affixCount: true,
		itemTools: true,
	});
	const rates = ratesFor(game, league);
	annotatePrices(doc, capture, rates, true);
	annotateAnoints(doc, capture, rates, true);
}
