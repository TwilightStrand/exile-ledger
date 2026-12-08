/// <reference types="vite/client" />
import { parseOverview } from "../src/core/pricing";
import { DEFAULT_THEME } from "../src/core/themes";
import { parseFetchResponse, parseSearch } from "../src/core/tradeApi";
import type { CaptureState } from "../src/trade/captureFeed";
import { installPageStyles, setPageTheme } from "../src/trade/enhanceResults";
import { annotatePrices } from "../src/trade/equivalentPrices";
import { annotateResults } from "../src/trade/resultHelpers";
import poe1Rates from "../tests/fixtures/poe-ninja/poe1-currency-standard.json";
import poe1Fetch from "../tests/fixtures/trade/poe1-fetch-response.json";
import poe1SearchRequest from "../tests/fixtures/trade/poe1-search-request.json";
import poe1SearchResponse from "../tests/fixtures/trade/poe1-search-response.json";
import rowHtml from "../tests/fixtures/trade-dom/poe1-result-row.html?raw";
import { TRADE_CSS } from "./tradeCss";

// A live row with the site's own CSS and our marks on it, so placement can be
// checked without the trade site, which blocks automated browsers.
for (const href of TRADE_CSS) {
	const link = document.createElement("link");
	link.rel = "stylesheet";
	link.href = href;
	document.head.append(link);
}

const items = parseFetchResponse(poe1Fetch) ?? [];
const search = parseSearch(poe1SearchRequest, poe1SearchResponse);
const [item] = items;
const host = document.getElementById("rows");
if (host && item && search) {
	// The fixture's own resultset wrapper is dropped for the page's scoped one.
	const row = rowHtml.slice(rowHtml.indexOf('<div class="row"'));
	host.innerHTML = row
		.replace(/<\/div>\s*$/, "")
		.replace(/data-id="[^"]+"/, `data-id="${item.id}"`);
	const capture: CaptureState = {
		search: {
			kind: "search",
			game: "poe1",
			realm: null,
			league: "Standard",
			search,
		},
		results: new Map(items.map((i) => [i.id, i])),
	};
	installPageStyles(document);
	setPageTheme(document, DEFAULT_THEME);
	annotateResults(document, capture, {
		listingTime: true,
		socketWarning: true,
		affixCount: true,
		itemTools: true,
	});
	annotatePrices(
		document,
		capture,
		parseOverview(poe1Rates, "poe1", "Standard", 0),
		true,
	);
}
