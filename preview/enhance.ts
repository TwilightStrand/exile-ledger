import { parseNamedOverview, parseOverview } from "../src/core/pricing";
import { DEFAULT_THEME } from "../src/core/themes";
import {
	parseFetchResponse,
	parseSearch,
	type ResultItem,
} from "../src/core/tradeApi";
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
import poe1Anointed from "../tests/fixtures/trade/poe1-fetch-anointed.json";
import poe1Fetch from "../tests/fixtures/trade/poe1-fetch-response.json";
import poe1SearchRequest from "../tests/fixtures/trade/poe1-search-request.json";
import poe1SearchResponse from "../tests/fixtures/trade/poe1-search-response.json";

export const fixtureItems: ResultItem[] = parseFetchResponse(poe1Fetch) ?? [];
export const anointedItems: ResultItem[] =
	parseFetchResponse(poe1Anointed) ?? [];

/**
 * Runs the result enhancers with every option on, over the PoE1 fixture
 * search, as the content script would after capturing the site's API calls.
 */
export function enhance(doc: Document, smallLogo = false): void {
	const search = parseSearch(poe1SearchRequest, poe1SearchResponse);
	if (!search) return;
	const capture: CaptureState = {
		search: {
			kind: "search",
			game: "poe1",
			realm: null,
			league: "Standard",
			search,
		},
		results: new Map([...fixtureItems, ...anointedItems].map((i) => [i.id, i])),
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
	const base = parseOverview(poe1Rates, "poe1", "Standard", 0);
	const rates = base && { ...base, oils: parseNamedOverview(poe1Oils) };
	annotatePrices(doc, capture, rates, true);
	annotateAnoints(doc, capture, rates, true);
}
