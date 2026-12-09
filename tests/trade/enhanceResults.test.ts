import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { StatFilter } from "../../src/core/query";
import { THEMES } from "../../src/core/themes";
import { parseFetchResponse, parseSearch } from "../../src/core/tradeApi";
import {
	type CaptureState,
	createCaptureFeed,
} from "../../src/trade/captureFeed";
import {
	HIGHLIGHT_ATTR,
	highlightMods,
	installPageStyles,
	setPageTheme,
	setSmallLogo,
} from "../../src/trade/enhanceResults";
import anointed from "../fixtures/trade/poe1-fetch-anointed.json";
import fetchResponse from "../fixtures/trade/poe2-fetch-response.json";
import searchRequest from "../fixtures/trade/poe2-search-request.json";
import searchResponse from "../fixtures/trade/poe2-search-response.json";

function captured(disabled = false) {
	const feed = createCaptureFeed();
	const request = disabled
		? {
				...searchRequest,
				query: {
					...searchRequest.query,
					stats: searchRequest.query.stats.map((g) => ({
						...g,
						disabled: true,
					})),
				},
			}
		: searchRequest;
	const search = parseSearch(request, searchResponse);
	if (!search) throw new Error("fixture");
	feed.push({
		kind: "search",
		game: "poe2",
		realm: "poe2",
		league: "Standard",
		search,
	});
	feed.push({
		kind: "results",
		game: "poe2",
		queryId: search.searchId,
		items: parseFetchResponse(fetchResponse) ?? [],
	});
	return feed.get();
}

const marked = () =>
	[...document.querySelectorAll(`[${HIGHLIGHT_ATTR}]`)].map((el) =>
		el.textContent?.trim(),
	);

describe("highlightMods", () => {
	beforeEach(() => {
		document.body.innerHTML = readFileSync(
			join(process.cwd(), "tests/fixtures/trade-dom/poe2-results.html"),
			"utf8",
		);
		document.head.innerHTML = "";
	});

	it("marks only the lines whose stat the search filtered on", () => {
		expect(highlightMods(document, captured(), true)).toBe(1);
		expect(marked()).toEqual(["+207 to maximum Life"]);
	});

	it("leaves rows it has no captured data for alone", () => {
		highlightMods(document, captured(), true);
		expect(
			document.querySelector(`[data-id="unknown-row"] [${HIGHLIGHT_ATTR}]`),
		).toBeNull();
	});

	it("clears marks when turned off or when filters are disabled", () => {
		highlightMods(document, captured(), true);
		highlightMods(document, captured(), false);
		expect(marked()).toEqual([]);
		highlightMods(document, captured(true), true);
		expect(marked()).toEqual([]);
	});

	it("themes only our marks and follows a theme change", () => {
		setPageTheme(document, "blood");
		setPageTheme(document, "azure");
		const styles = document.querySelectorAll("#exile-ledger-page-theme");
		expect(styles).toHaveLength(1);
		const css = styles[0]?.textContent ?? "";
		expect(css).toContain(THEMES.azure.siteAccent);
		expect(css).not.toContain(THEMES.blood.siteAccent);
		expect(css.startsWith(":is([data-exile-ledger-match]")).toBe(true);
	});

	it("installs page styles once", () => {
		installPageStyles(document);
		installPageStyles(document);
		expect(document.querySelectorAll("#exile-ledger-page-styles")).toHaveLength(
			1,
		);
	});

	it("shrinks the site's logo only while the setting is on", () => {
		document.body.innerHTML =
			'<div class="wrapper"><div class="logo"><a href="/trade"><img alt=""></a></div></div>';
		installPageStyles(document);
		const link = document.querySelector<HTMLElement>(".logo a");
		if (!link) throw new Error("fixture");
		const rule = [...document.styleSheets]
			.flatMap((sheet) => [...sheet.cssRules])
			.find(
				(r): r is CSSStyleRule =>
					r instanceof CSSStyleRule && r.style.maxWidth === "118px",
			);
		if (!rule) throw new Error("no logo rule");
		setSmallLogo(document, false);
		expect(document.querySelector(rule.selectorText)).toBeNull();
		setSmallLogo(document, true);
		expect(document.querySelector(rule.selectorText)).toBe(link);
		setSmallLogo(document, false);
		expect(document.querySelector(rule.selectorText)).toBeNull();
	});
});

describe("highlightMods on the live PoE1 item card", () => {
	const searchFor = (filters: StatFilter[], type = "and"): CaptureState => ({
		search: {
			kind: "search",
			game: "poe1",
			realm: null,
			league: "Covens",
			search: {
				searchId: "abc",
				query: { query: { stats: [{ type, filters }] } },
				total: 1,
				resultIds: [],
			},
		},
		results: new Map(
			(parseFetchResponse(anointed) ?? []).map((item) => [item.id, item]),
		),
	});
	const markedFields = () =>
		[...document.querySelectorAll(`[${HIGHLIGHT_ATTR}]`)].map((el) =>
			el.querySelector("[data-field]")?.getAttribute("data-field"),
		);

	beforeEach(() => {
		document.body.innerHTML = readFileSync(
			join(process.cwd(), "tests/fixtures/trade-dom/poe1-anointed-row.html"),
			"utf8",
		);
	});

	it("marks only the filtered line, with the range and tier beside its text", () => {
		highlightMods(
			document,
			searchFor([{ id: "explicit.stat_3489782002" }]),
			true,
		);
		expect(markedFields()).toEqual(["stat.explicit.stat_3489782002"]);
	});

	it("marks an anoint, which the site filters as one stat with the notable as its option", () => {
		highlightMods(
			document,
			searchFor([{ id: "enchant.stat_2954116742", value: { option: 27163 } }]),
			true,
		);
		expect(markedFields()).toEqual(["stat.enchant.stat_2954116742|27163"]);
	});

	it("leaves an anoint alone when the filter names another notable", () => {
		const other = { id: "enchant.stat_2954116742", value: { option: 99999 } };
		highlightMods(
			document,
			searchFor([other, { id: "explicit.stat_3489782002" }], "count"),
			true,
		);
		expect(markedFields()).toEqual(["stat.explicit.stat_3489782002"]);
	});

	it("marks nothing for a stat the search excludes", () => {
		highlightMods(
			document,
			searchFor(
				[
					{ id: "enchant.stat_2954116742", value: { option: 27163 } },
					{ id: "explicit.stat_3489782002" },
				],
				"not",
			),
			true,
		);
		expect(markedFields()).toEqual([]);
	});

	it("leaves a row it has no captured data for alone", () => {
		document.querySelector<HTMLElement>(".row")?.setAttribute("data-id", "x");
		expect(
			highlightMods(
				document,
				searchFor([{ id: "explicit.stat_3489782002" }]),
				true,
			),
		).toBe(0);
	});
});
