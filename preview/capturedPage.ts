import { type ParsedTradeUrl, parseTradeUrl } from "../src/core/tradeUrl";

/**
 * The game and league of a saved trade page, read from its own "Search
 * Listed Items" tab, which links to /trade/search/<league> or
 * /trade2/search/poe2/<league>.
 */
export function capturedPage(doc: Document): ParsedTradeUrl | null {
	const href = doc.querySelector<HTMLAnchorElement>(".menu-search a")?.href;
	if (!href) return null;
	try {
		return parseTradeUrl(new URL(href));
	} catch {
		return null;
	}
}
