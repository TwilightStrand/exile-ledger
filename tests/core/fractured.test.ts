import { describe, expect, it } from "vitest";
import {
	fractureToggles,
	hasFracturableFilters,
} from "../../src/core/fractured";
import type { TradeQuery } from "../../src/core/query";

const labels = new Map([
	["explicit.stat_3299347043", "+# to maximum Life"],
	["fractured.stat_3299347043", "+# to maximum Life"],
	["explicit.stat_only", "Only ever an explicit"],
	["pseudo.pseudo_total_life", "+# total maximum Life"],
]);

const query: TradeQuery = {
	query: {
		type: "Vaal Regalia",
		stats: [
			{
				type: "and",
				filters: [
					{ id: "pseudo.pseudo_total_life", value: { min: 90 } },
					{ id: "explicit.stat_3299347043", value: { min: 80, max: 99 } },
					{ id: "explicit.stat_only", value: { min: 1 } },
				],
			},
			{
				type: "not",
				filters: [{ id: "fractured.stat_3299347043", disabled: true }],
			},
		],
	},
	sort: { price: "asc" },
};

describe("fractureToggles", () => {
	it("offers only required mods whose other form the site lists", () => {
		const toggles = fractureToggles(query, labels);
		expect(toggles.map((t) => [t.group, t.filter, t.fractured])).toEqual([
			[0, 1, false],
		]);
	});

	it("offers only mods in plain and groups, once each", () => {
		const life = "explicit.stat_3299347043";
		const toggles = fractureToggles(
			{
				query: {
					stats: [
						{ type: "and", filters: [{ id: life, disabled: true }] },
						{ type: "if", filters: [{ id: life }] },
						{ type: "and", disabled: true, filters: [{ id: life }] },
						{ type: "count", filters: [{ id: life }] },
						{ type: "weight", filters: [{ id: life }] },
						{ type: "and", filters: [{ id: "fractured.stat_3299347043" }] },
					],
				},
			},
			labels,
		);
		expect(toggles.map((t) => [t.group, t.fractured])).toEqual([[5, true]]);
	});

	it.each<[string, TradeQuery["query"]]>([
		["a unique by name", { name: "Headhunter" }],
		[
			"unique rarity",
			{
				filters: {
					type_filters: { filters: { rarity: { option: "unique" } } },
				},
			},
		],
		[
			"relic uniques",
			{
				filters: {
					type_filters: { filters: { rarity: { option: "uniquefoil" } } },
				},
			},
		],
		[
			"items that must not be fractured",
			{
				filters: {
					misc_filters: { filters: { fractured_item: { option: "false" } } },
				},
			},
		],
		[
			"the fractured mod excluded",
			{
				stats: [
					{ type: "not", filters: [{ id: "fractured.stat_3299347043" }] },
				],
			},
		],
	])("offers no switch to fractured for %s", (_label, rest) => {
		const stats = [
			{
				type: "and",
				filters: [{ id: "explicit.stat_3299347043", value: { min: 80 } }],
			},
			...(rest.stats ?? []),
		];
		const blocked: TradeQuery = { query: { ...rest, stats } };
		expect(fractureToggles(blocked, labels)).toEqual([]);
		expect(hasFracturableFilters(blocked)).toBe(false);
	});

	it("offers no way back when the search excludes the plain mod", () => {
		const query: TradeQuery = {
			query: {
				stats: [
					{ type: "and", filters: [{ id: "fractured.stat_3299347043" }] },
					{ type: "not", filters: [{ id: "explicit.stat_3299347043" }] },
				],
			},
		};
		expect(fractureToggles(query, labels)).toEqual([]);
	});

	it("ignores a switched-off filter group", () => {
		const query: TradeQuery = {
			query: {
				stats: [
					{
						type: "and",
						filters: [{ id: "explicit.stat_3299347043", value: { min: 80 } }],
					},
				],
				filters: {
					type_filters: {
						disabled: true,
						filters: { rarity: { option: "unique" } },
					},
					misc_filters: {
						disabled: true,
						filters: { fractured_item: { option: "false" } },
					},
				},
			},
		};
		expect(fractureToggles(query, labels)).toHaveLength(1);
	});

	it("still offers the way back for a unique searched with a fractured mod", () => {
		const back: TradeQuery = {
			query: {
				name: "Headhunter",
				stats: [
					{ type: "and", filters: [{ id: "fractured.stat_3299347043" }] },
				],
			},
		};
		expect(fractureToggles(back, labels).map((t) => t.fractured)).toEqual([
			true,
		]);
	});

	it("offers nothing for a stat searched twice", () => {
		const twice: TradeQuery = {
			query: {
				stats: [
					{
						type: "and",
						filters: [{ id: "explicit.stat_3299347043", value: { min: 80 } }],
					},
					{ type: "and", filters: [{ id: "fractured.stat_3299347043" }] },
				],
			},
		};
		expect(fractureToggles(twice, labels)).toEqual([]);
		expect(hasFracturableFilters(twice)).toBe(false);
	});

	it("switches only that filter, keeping its values and the rest of the search", () => {
		const [toggle] = fractureToggles(query, labels);
		expect(toggle?.switched).toEqual({
			...query,
			query: {
				...query.query,
				stats: [
					{
						type: "and",
						filters: [
							{ id: "pseudo.pseudo_total_life", value: { min: 90 } },
							{
								id: "fractured.stat_3299347043",
								value: { min: 80, max: 99 },
							},
							{ id: "explicit.stat_only", value: { min: 1 } },
						],
					},
					query.query.stats?.[1],
				],
			},
		});
	});

	it("switches a fractured filter back, keeping its values", () => {
		const [back] = fractureToggles(
			{
				query: {
					stats: [
						{
							type: "and",
							filters: [
								{ id: "fractured.stat_3299347043", value: { min: 70 } },
							],
						},
					],
				},
			},
			labels,
		);
		expect(back?.switched.query.stats?.[0]?.filters[0]).toEqual({
			id: "explicit.stat_3299347043",
			value: { min: 70 },
		});
	});

	it("offers nothing without stat filters", () => {
		expect(
			fractureToggles({ query: { type: "Vaal Regalia" } }, labels),
		).toEqual([]);
	});
});

describe("hasFracturableFilters", () => {
	it("skips mods no toggle would be offered for", () => {
		expect(
			hasFracturableFilters({
				query: {
					stats: [
						{ type: "not", filters: [{ id: "explicit.stat_3299347043" }] },
					],
				},
			}),
		).toBe(false);
	});

	it("looks only at explicit and fractured ids", () => {
		expect(hasFracturableFilters(query)).toBe(true);
		expect(
			hasFracturableFilters({
				query: {
					stats: [
						{ type: "and", filters: [{ id: "pseudo.pseudo_total_life" }] },
					],
				},
			}),
		).toBe(false);
	});
});
