import { describe, expect, it } from "vitest";
import { parseFilterLabels } from "../../src/core/filterLabels";
import type { TradeQuery } from "../../src/core/query";
import { parseStatLabels } from "../../src/core/searchNames";
import { rangeText, summarizeQuery } from "../../src/core/searchSummary";
import poe1Filters from "../fixtures/trade/poe1-filters.json";
import poe2Filters from "../fixtures/trade/poe2-filters.json";

const stats = new Map([
	["explicit.stat_3299347043", "+# to maximum Life"],
	["fractured.stat_3299347043", "+# to maximum Life"],
]);
const filters = parseFilterLabels(poe2Filters);

describe("parseFilterLabels", () => {
	it("reads both games' lists, including PoE1 filters that take an item name instead of options", () => {
		const poe1 = parseFilterLabels(poe1Filters);
		expect(poe1?.get("socket_filters")?.filters.get("links")?.text).toBe(
			"Link Groups",
		);
		expect(
			filters
				?.get("type_filters")
				?.filters.get("rarity")
				?.options.get("nonunique"),
		).toBe("Any Non-Unique");
	});

	it("rejects something that is not a filter list", () => {
		expect(parseFilterLabels({ result: "nope" })).toBeNull();
	});
});

describe("rangeText", () => {
	it.each<[number | undefined, number | undefined, string | null]>([
		[120, undefined, "≥ 120"],
		[undefined, 2, "≤ 2"],
		[1, 5, "1–5"],
		[3, 3, "3"],
		[undefined, undefined, null],
	])("min %s max %s", (min, max, text) => {
		expect(rangeText(min, max)).toBe(text);
	});
});

describe("summarizeQuery", () => {
	const query: TradeQuery = {
		query: {
			type: "Ruby Ring",
			stats: [
				{
					type: "and",
					filters: [
						{ id: "explicit.stat_3299347043", value: { min: 120 } },
						{
							id: "fractured.stat_3299347043",
							value: { min: 80 },
							disabled: true,
						},
						{ id: "explicit.stat_unknown" },
					],
				},
				{ type: "count", value: { min: 2 }, filters: [] },
			],
			filters: {
				misc_filters: { filters: { corrupted: { option: "false" } } },
				type_filters: {
					filters: {
						rarity: { option: "nonunique" },
						ilvl: { min: 75 },
						category: {},
					},
				},
				trade_filters: {
					disabled: true,
					filters: { price: { option: "divine", max: 2 } },
				},
				new_filters: { filters: { shiny_thing: { option: "true" } } },
			},
		},
	};

	it("lists stat groups, then filter groups in the site's order", () => {
		const groups = summarizeQuery(query, stats, filters);
		expect(groups).toEqual([
			{
				kind: "filters",
				id: "item",
				title: null,
				off: false,
				lines: [{ label: "Ruby Ring", value: null, kind: null, off: false }],
			},
			{
				kind: "stats",
				type: "and",
				range: null,
				off: false,
				lines: [
					{
						label: "+# to maximum Life",
						value: "≥ 120",
						kind: null,
						off: false,
					},
					{
						label: "+# to maximum Life",
						value: "≥ 80",
						kind: "fractured",
						off: true,
					},
					{
						label: "explicit.stat_unknown",
						value: null,
						kind: null,
						off: false,
					},
				],
			},
			{
				kind: "filters",
				id: "type_filters",
				title: "Type Filters",
				off: false,
				lines: [
					{
						label: "Item Rarity",
						value: "Any Non-Unique",
						kind: null,
						off: false,
					},
					{ label: "Item Level", value: "≥ 75", kind: null, off: false },
				],
			},
			{
				kind: "filters",
				id: "misc_filters",
				title: "Miscellaneous",
				off: false,
				lines: [{ label: "Corrupted", value: "No", kind: null, off: false }],
			},
			{
				kind: "filters",
				id: "trade_filters",
				title: "Trade Filters",
				off: true,
				lines: [
					{
						label: "Buyout Price",
						value: "Divine Orb ≤ 2",
						kind: null,
						off: false,
					},
				],
			},
			{
				kind: "filters",
				id: "new_filters",
				title: "New",
				off: false,
				lines: [
					{ label: "Shiny thing", value: "true", kind: null, off: false },
				],
			},
		]);
	});

	it("falls back to ids and plain words before the lists load", () => {
		const groups = summarizeQuery(query, null, null);
		expect(groups[1]?.lines[0]?.label).toBe("explicit.stat_3299347043");
		const misc = groups.find(
			(g) => g.kind === "filters" && g.id === "misc_filters",
		);
		expect(misc?.kind === "filters" && misc.title).toBe("Misc");
		expect(misc?.lines[0]).toMatchObject({
			label: "Corrupted",
			value: "false",
		});
	});

	const linesOf = (q: TradeQuery["query"], labels = stats) =>
		summarizeQuery(
			{ query: q },
			labels,
			parseFilterLabels(poe1Filters),
		).flatMap((group) => group.lines.map(({ label, value }) => [label, value]));

	it("lists the item, free text and seller status, which a renamed bookmark no longer says", () => {
		expect(
			linesOf({
				name: "Tabula Rasa",
				type: { option: "Simple Robe" },
				term: "foo",
				status: { option: "not-in-the-list" },
			}),
		).toEqual([
			["Tabula Rasa Simple Robe", null],
			["foo", null],
			["Not-in-the-list", null],
		]);
	});

	it("leaves out a seller status of any, which filters nothing", () => {
		expect(linesOf({ status: { option: "any" } })).toEqual([]);
	});

	it("shows socket colours with and without a minimum", () => {
		expect(
			linesOf({
				filters: {
					socket_filters: {
						filters: { sockets: { r: 3, b: 1 }, links: { min: 6, w: 2 } },
					},
				},
			}),
		).toEqual([
			["Sockets", "3R 1B"],
			["Link Groups", "2W ≥ 6"],
		]);
	});

	it("keeps the set end of a range whose other end is null", () => {
		expect(
			linesOf({
				filters: {
					misc_filters: { filters: { ilvl: { min: null, max: 60 } } },
				},
			}),
		).toEqual([["Item Level", "≤ 60"]]);
	});

	it("names a stat's chosen option, or shows its id when the list does not know it", () => {
		const labels = parseStatLabels({
			result: [
				{
					entries: [
						{
							id: "enchant.anoint",
							text: "Allocates #",
							option: { options: [{ id: 27163, text: "Arcane Will" }] },
						},
						{ id: "enchant.odd", text: "Odd", option: { options: "?" } },
					],
				},
			],
		});
		const anoint = (option: number) =>
			linesOf(
				{
					stats: [
						{
							type: "and",
							filters: [{ id: "enchant.anoint", value: { option } }],
						},
					],
				},
				new Map(labels),
			);
		expect(labels?.get("enchant.odd")).toBe("Odd");
		expect(anoint(27163)).toEqual([["Allocates Arcane Will", null]]);
		expect(anoint(1)).toEqual([["Allocates #", "1"]]);
	});

	it.each(["desecrated", "scourge", "pseudo", "fractured", "crafted"] as const)(
		"marks a %s mod, whose text is the same as the explicit one",
		(kind) => {
			const [group] = summarizeQuery(
				{
					query: {
						stats: [
							{ type: "and", filters: [{ id: `${kind}.stat_3299347043` }] },
						],
					},
				},
				null,
				null,
			);
			expect(group?.lines[0]?.kind).toBe(kind);
		},
	);
});
