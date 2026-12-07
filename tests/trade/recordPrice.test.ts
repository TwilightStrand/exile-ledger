import { describe, expect, it } from "vitest";
import { emptyLibrary, saveSearch } from "../../src/core/library";
import { searchKey } from "../../src/core/priceHistory";
import type { ResultItem } from "../../src/core/tradeApi";
import type { CaptureState } from "../../src/trade/captureFeed";
import { priceRecordFor, priceRecordKey } from "../../src/trade/recordPrice";

const { library, bookmark } = saveSearch(
	emptyLibrary(),
	{
		game: "poe1",
		league: "Standard",
		name: "Regalia",
		query: { query: { type: "Vaal Regalia" } },
		searchId: "s1",
		live: false,
	},
	{ now: 1, newId: () => "bm" },
);

const item: ResultItem = {
	id: "r1",
	name: "",
	typeLine: "Vaal Regalia",
	baseType: "Vaal Regalia",
	ilvl: null,
	mods: [],
	price: { amount: 40, currency: "chaos" },
	indexed: null,
	rarity: null,
	text: null,
	corrupted: false,
	card: null,
	seller: null,
	affixes: null,
};

const capture = (searchId: string): CaptureState => ({
	search: {
		kind: "search",
		game: "poe1",
		realm: null,
		league: "Standard",
		search: {
			query: { query: { type: "Vaal Regalia" } },
			searchId,
			total: 1,
			resultIds: ["r1"],
		},
	},
	results: new Map([["r1", item]]),
});

const noRates = () => null;

describe("priceRecordFor", () => {
	it("records the cheapest listing of a bookmarked search", () => {
		expect(
			priceRecordFor(capture("s1"), library.bookmarks, false, noRates, 7),
		).toEqual({
			key: "poe1::Standard:s1",
			bookmarkIds: [bookmark.id],
			point: {
				at: 7,
				value: 40,
				divine: null,
				realm: null,
				league: "Standard",
				key: searchKey({ query: { type: "Vaal Regalia" } }),
			},
		});
	});

	it("matches by query when the site gave the search a new id", () => {
		expect(
			priceRecordFor(capture("new-id"), library.bookmarks, false, noRates, 7)
				?.bookmarkIds,
		).toEqual([bookmark.id]);
	});

	it("feeds every bookmark of the same search", () => {
		const twice = saveSearch(
			library,
			{
				game: "poe1",
				league: "Standard",
				name: "Regalia again",
				query: { query: { type: "Vaal Regalia" } },
				searchId: "s9",
				live: false,
			},
			{ now: 2, newId: () => "bm2" },
		).library;
		expect(
			priceRecordFor(capture("s1"), twice.bookmarks, false, noRates, 7)
				?.bookmarkIds,
		).toHaveLength(2);
	});

	it("skips searches that are not bookmarked, and live searches", () => {
		const other: CaptureState = {
			...capture("other"),
			search: {
				kind: "search",
				game: "poe1",
				realm: null,
				league: "Standard",
				search: {
					query: { query: { type: "Astral Plate" } },
					searchId: "other",
					total: 1,
					resultIds: ["r1"],
				},
			},
		};
		expect(
			priceRecordFor(other, library.bookmarks, false, noRates, 7),
		).toBeNull();
		expect(
			priceRecordFor(capture("s1"), library.bookmarks, true, noRates, 7),
		).toBeNull();
	});
});

describe("priceRecordKey", () => {
	it("tells realms apart and needs a search", () => {
		const xbox = capture("s1");
		if (!xbox.search) throw new Error("no search");
		const onXbox = { ...xbox, search: { ...xbox.search, realm: "xbox" } };
		expect(priceRecordKey(onXbox)).toBe("poe1:xbox:Standard:s1");
		expect(priceRecordKey(capture("s1"))).toBe("poe1::Standard:s1");
		expect(priceRecordKey({ search: null, results: new Map() })).toBeNull();
	});
});
