import { describe, expect, it } from "vitest";
import { de } from "../../src/core/i18n/de";
import {
	cheapestPoint,
	describePrice,
	formatPrice,
	PRICE_POINTS,
	type PricePoint,
	parsePriceHistory,
	recordPrice,
	SAME_VISIT_MS,
	searchKey,
	summarize,
} from "../../src/core/priceHistory";
import type { Rates } from "../../src/core/pricing";
import type { TradeQuery } from "../../src/core/query";
import type { ResultItem } from "../../src/core/tradeApi";

const rates: Rates = {
	game: "poe1",
	league: "Standard",
	primary: "chaos",
	values: { chaos: 1, divine: 200, exalted: 10 },
	cards: {},
	oils: {},
	fetchedAt: 0,
};

const item = (id: string, amount: number, currency: string): ResultItem => ({
	id,
	name: "",
	typeLine: "Vaal Regalia",
	baseType: "Vaal Regalia",
	ilvl: null,
	mods: [],
	price: { amount, currency },
	indexed: null,
	rarity: null,
	text: null,
	corrupted: false,
	card: null,
	seller: null,
	affixes: null,
});

const query: TradeQuery = { query: { type: "Vaal Regalia" } };
const KEY = searchKey(query);

describe("searchKey", () => {
	it("ignores key order and missing values", () => {
		expect(
			searchKey({
				query: { type: "Vaal Regalia", term: undefined },
				sort: { price: "asc" },
			}),
		).toBe(
			searchKey({ sort: { price: "asc" }, query: { type: "Vaal Regalia" } }),
		);
		expect(searchKey({ query: { type: "Astral Plate" } })).not.toBe(KEY);
	});
});

const MARKET = { realm: null, league: "Standard" };

describe("cheapestPoint", () => {
	const results = new Map([
		["a", item("a", 2, "divine")],
		["b", item("b", 450, "chaos")],
	]);
	const at = (ids: string[], r: Rates | null, q = query) =>
		cheapestPoint("poe1", MARKET, q, ids, results, r, 5);

	it("converts the first listing to chaos and keeps the divine rate", () => {
		expect(at(["a", "b"], rates)).toEqual({
			at: 5,
			value: 400,
			divine: 200,
			realm: null,
			league: "Standard",
			key: KEY,
		});
	});

	it("takes a chaos price as it is without rates", () => {
		expect(at(["b"], null)?.value).toBe(450);
	});

	it("gives nothing when the price needs rates it does not have", () => {
		expect(at(["a"], null)).toBeNull();
	});

	it("skips a first listing the site left out of the fetch", () => {
		expect(at(["gone", "b"], null)?.value).toBe(450);
	});

	it("gives nothing for a search not sorted by price, or nothing fetched", () => {
		expect(
			at(["a"], rates, { ...query, sort: { "stat.x": "desc" } }),
		).toBeNull();
		expect(at(["zz"], rates)).toBeNull();
		expect(at([], rates)).toBeNull();
	});

	it("accepts the site's own price sort", () => {
		expect(at(["b"], null, { ...query, sort: { price: "asc" } })?.value).toBe(
			450,
		);
	});
});

const point = (
	at: number,
	value: number,
	extra: Partial<PricePoint> = {},
): PricePoint => ({
	at,
	value,
	divine: 200,
	realm: null,
	league: "Standard",
	key: KEY,
	...extra,
});

describe("recordPrice", () => {
	const keep = new Set(["bm"]);

	it("adds a point per visit and merges a reload into the last one", () => {
		let history = recordPrice({}, "bm", point(0, 100), keep);
		history = recordPrice(history, "bm", point(SAME_VISIT_MS, 90), keep);
		history = recordPrice(history, "bm", point(SAME_VISIT_MS + 1000, 80), keep);
		expect(history.bm?.map((p) => p.value)).toEqual([100, 80]);
	});

	it("times a merged visit from its start, so reloads cannot chain", () => {
		let history = recordPrice({}, "bm", point(0, 100), keep);
		history = recordPrice(history, "bm", point(SAME_VISIT_MS - 1, 90), keep);
		history = recordPrice(history, "bm", point(SAME_VISIT_MS + 1, 80), keep);
		expect(history.bm?.map((p) => [p.at, p.value])).toEqual([
			[0, 90],
			[SAME_VISIT_MS + 1, 80],
		]);
	});

	it("does not merge a visit in another realm", () => {
		let history = recordPrice({}, "bm", point(0, 100), keep);
		history = recordPrice(history, "bm", point(1, 50, { realm: "xbox" }), keep);
		expect(history.bm).toHaveLength(2);
	});

	it("does not merge a different search into the last visit", () => {
		let history = recordPrice({}, "bm", point(0, 100), keep);
		history = recordPrice(history, "bm", point(1, 50, { key: "other" }), keep);
		expect(history.bm).toHaveLength(2);
	});

	it("keeps the newest points only", () => {
		let history = {};
		for (let i = 0; i < PRICE_POINTS + 5; i++)
			history = recordPrice(history, "bm", point(i * SAME_VISIT_MS, i), keep);
		const points = recordPrice(history, "bm", point(1e12, 1), keep).bm ?? [];
		expect(points).toHaveLength(PRICE_POINTS);
		expect(points.at(-1)?.at).toBe(1e12);
	});

	it("drops bookmarks that are gone", () => {
		const history = recordPrice(
			{ old: [point(0, 1)] },
			"bm",
			point(0, 2),
			keep,
		);
		expect(Object.keys(history)).toEqual(["bm"]);
	});
});

describe("summarize", () => {
	it("gives the latest, the change from the last visit, and the range", () => {
		const summary = summarize(
			[point(1, 100), point(2, 150), point(3, 120)],
			KEY,
			null,
		);
		expect(summary?.latest.value).toBe(120);
		expect(summary?.previous?.value).toBe(150);
		expect(summary?.change).toBeCloseTo(-0.2);
		expect([summary?.low.value, summary?.high.value, summary?.since]).toEqual([
			100, 150, 1,
		]);
	});

	it("keeps only the bookmark's current query, in the latest league", () => {
		const summary = summarize(
			[
				point(1, 999, { key: "old-query" }),
				point(2, 500, { league: "Standard" }),
				point(3, 10, { league: "Dawn" }),
				point(4, 12, { league: "Dawn" }),
			],
			KEY,
			null,
		);
		expect(summary?.points.map((p) => p.value)).toEqual([10, 12]);
		expect(
			summarize([point(1, 999, { key: "old-query" })], KEY, null),
		).toBeNull();
	});

	it("keeps the market the bookmark opens in, even when not the latest", () => {
		const all = [
			point(1, 100, { league: "Keepers" }),
			point(2, 90, { league: "Keepers" }),
			point(3, 5),
			point(4, 7, { realm: "xbox", league: "Keepers" }),
		];
		expect(
			summarize(all, KEY, { realm: null, league: "Keepers" })?.points.map(
				(p) => p.value,
			),
		).toEqual([100, 90]);
		expect(
			summarize(all, KEY, { realm: "sony", league: "Keepers" }),
		).toBeNull();
	});

	it("uses the newest divine rate for the whole line", () => {
		const summary = summarize(
			[point(1, 240, { divine: null }), point(2, 400, { divine: 200 })],
			KEY,
			null,
		);
		expect(summary && describePrice(summary, "poe1")).toBe(
			"Cheapest 2 div, was 1.2 div; low 1.2 div, high 2 div since Jan 1",
		);
	});

	it("has no change with one point and nothing with none", () => {
		expect(summarize([point(1, 100)], KEY, null)?.change).toBeNull();
		expect(summarize([], KEY, null)).toBeNull();
	});
});

describe("formatPrice", () => {
	it("shows divines from one divine up, chaos below", () => {
		expect(formatPrice(400, 200, "poe1")).toBe("2 div");
		expect(formatPrice(150, 200, "poe1")).toBe("150 c");
		expect(formatPrice(900, null, "poe1")).toBe("900 c");
		expect(formatPrice(900, null, "poe2", de)).toContain("900");
	});
});

describe("parsePriceHistory", () => {
	it("keeps valid points and drops the rest", () => {
		expect(
			parsePriceHistory({
				bm: [point(1, 5), { at: "x" }],
				empty: [{ nope: 1 }],
			}),
		).toEqual({ bm: [point(1, 5)] });
		expect(parsePriceHistory("x")).toEqual({});
	});
});
