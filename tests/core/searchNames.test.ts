import { describe, expect, it } from "vitest";
import {
	modPartsOf,
	tabTitleOfQuery,
	titleOfParts,
	titleOfQuery,
} from "../../src/core/describe";
import { de } from "../../src/core/i18n/de";
import { en } from "../../src/core/i18n/en";
import type { TradeQuery } from "../../src/core/query";
import {
	hasStatFilters,
	knowsEveryMod,
	parseStatLabels,
	type StatLabels,
	statListPath,
} from "../../src/core/searchNames";

const labels: StatLabels = new Map([
	[
		"explicit.stat_4215928287",
		"Passive Skills in Radius also grant #% increased Energy Shield",
	],
	[
		"explicit.stat_2531873276",
		"#% increased Intelligence if 2 Crusader Items are Equipped",
	],
	[
		"explicit.stat_4216579611",
		"+#% to Spell Critical Strike Chance if 4 Shaper Items are Equipped",
	],
	["explicit.stat_328541901", "+# to Intelligence"],
	["implicit.stat_1658498488", "Corrupted Blood cannot be inflicted on you"],
	[
		"pseudo.pseudo_total_elemental_resistance",
		"+#% total Elemental Resistance",
	],
	["pseudo.pseudo_total_energy_shield", "+# total maximum Energy Shield"],
	["explicit.stat_1", "Adds # to # Fire Damage"],
]);

const stats = (
	filters: { id: string; min?: number; disabled?: boolean }[],
	group: { disabled?: boolean } = {},
): NonNullable<TradeQuery["query"]["stats"]> => [
	{
		type: "and",
		...group,
		filters: filters.map(({ id, min, disabled }) => ({
			id,
			...(min === undefined ? {} : { value: { min } }),
			...(disabled === undefined ? {} : { disabled }),
		})),
	},
];

// The three searches that asked for this: a bare stat search, and two uniques
// whose searches are about one variant.
const anyItem: TradeQuery = {
	query: {
		stats: stats([
			{ id: "explicit.stat_328541901", min: 15 },
			{ id: "implicit.stat_1658498488" },
			{ id: "pseudo.pseudo_total_elemental_resistance", min: 15 },
			{ id: "pseudo.pseudo_total_energy_shield", disabled: true },
		]),
	},
};
const lightOfMeaning: TradeQuery = {
	query: {
		name: "The Light of Meaning",
		type: "Prismatic Jewel",
		stats: stats([{ id: "explicit.stat_4215928287", min: 2 }]),
	},
};
const boundByDestiny: TradeQuery = {
	query: {
		name: "Bound By Destiny",
		type: "Cobalt Jewel",
		stats: stats([
			{ id: "explicit.stat_2531873276", min: 12 },
			{ id: "explicit.stat_4216579611", disabled: true },
		]),
	},
};

describe("titleOfQuery with stat labels", () => {
	it("names a stat-only search by its mods, counting the rest", () => {
		expect(titleOfQuery(anyItem, en, labels)).toBe(
			"+15 to Intelligence, Corrupted Blood cannot be inflicted on you +1 more",
		);
	});

	it("puts the item before its mods", () => {
		const query: TradeQuery = {
			query: {
				type: "Cobalt Jewel",
				stats: stats([{ id: "explicit.stat_328541901", min: 20 }]),
			},
		};
		expect(titleOfQuery(query, en, labels)).toBe(
			"Cobalt Jewel: +20 to Intelligence",
		);
	});

	it("shows only the variant for a known unique", () => {
		expect(titleOfQuery(lightOfMeaning, en, labels)).toBe(
			"The Light of Meaning Prismatic Jewel (Energy Shield)",
		);
		expect(titleOfQuery(boundByDestiny, en, labels)).toBe(
			"Bound By Destiny Cobalt Jewel (Crusader Intelligence)",
		);
	});

	it("names every mod of a variant search with more in it", () => {
		const query: TradeQuery = {
			query: {
				...lightOfMeaning.query,
				stats: stats([
					{ id: "explicit.stat_4215928287", min: 2 },
					{ id: "explicit.stat_328541901", min: 10 },
				]),
			},
		};
		expect(titleOfQuery(query, en, labels)).toBe(
			"The Light of Meaning Prismatic Jewel: Passive Skills in Radius also grant 2% increased Energy Shield, +10 to Intelligence",
		);
	});

	it("names a mod required by two groups once", () => {
		const query: TradeQuery = {
			query: {
				stats: [
					...stats([{ id: "explicit.stat_328541901", min: 15 }]),
					{
						type: "count",
						filters: [{ id: "explicit.stat_328541901", value: { min: 15 } }],
					},
				],
			},
		};
		expect(titleOfQuery(query, en, labels)).toBe("+15 to Intelligence");
	});

	it("uses a comma in the tab title, which already ends in brackets", () => {
		expect(tabTitleOfQuery(lightOfMeaning, en, labels)).toBe(
			"The Light of Meaning Prismatic Jewel, Energy Shield",
		);
	});

	it("does not take a known unique's variant when its stat is switched off", () => {
		const off: TradeQuery = {
			query: {
				...lightOfMeaning.query,
				stats: stats([{ id: "explicit.stat_4215928287", disabled: true }]),
			},
		};
		expect(titleOfQuery(off, en, labels)).toBe(
			"The Light of Meaning Prismatic Jewel",
		);
	});

	it("leaves out mods the item must not have, or only checks if present", () => {
		const query: TradeQuery = {
			query: {
				name: "Bound By Destiny",
				type: "Cobalt Jewel",
				stats: [
					{
						type: "and",
						filters: [{ id: "explicit.stat_328541901", value: { min: 20 } }],
					},
					{
						type: "not",
						filters: [
							{ id: "explicit.stat_2531873276" },
							{ id: "implicit.stat_1658498488" },
						],
					},
					{
						type: "if",
						filters: [
							{
								id: "pseudo.pseudo_total_elemental_resistance",
								value: { min: 30 },
							},
						],
					},
				],
			},
		};
		expect(titleOfQuery(query, en, labels)).toBe(
			"Bound By Destiny Cobalt Jewel: +20 to Intelligence",
		);
	});

	it("words stored parts in the language shown now", () => {
		const parts = modPartsOf(anyItem, labels);
		expect(titleOfParts(anyItem, en, parts)).toContain("+1 more");
		expect(titleOfParts(anyItem, de, parts)).not.toContain("more");
		const variant = modPartsOf(boundByDestiny, labels);
		expect(titleOfParts(boundByDestiny, de, variant)).toContain(
			de.searchNames.variants.crusaderIntelligence,
		);
	});

	it("skips a switched-off group", () => {
		const query: TradeQuery = {
			query: {
				type: "Cobalt Jewel",
				stats: stats([{ id: "explicit.stat_328541901", min: 20 }], {
					disabled: true,
				}),
			},
		};
		expect(titleOfQuery(query, en, labels)).toBe("Cobalt Jewel");
	});

	it("keeps the # when a mod has more than one number", () => {
		const query: TradeQuery = {
			query: { stats: stats([{ id: "explicit.stat_1", min: 5 }]) },
		};
		expect(titleOfQuery(query, en, labels)).toBe("Adds # to # Fire Damage");
	});

	it("writes a negative minimum without a plus", () => {
		const query: TradeQuery = {
			query: { stats: stats([{ id: "explicit.stat_328541901", min: -5 }]) },
		};
		expect(titleOfQuery(query, en, labels)).toBe("-5 to Intelligence");
	});

	it("keeps both ends of a long mod, cut at words", () => {
		const long = new Map([
			[
				"x",
				"Your Maps have +#% chance to contain other Extra Content that can be turned off through Atlas Passives",
			],
		]);
		const query: TradeQuery = {
			query: { stats: stats([{ id: "x", min: 5 }]) },
		};
		expect(titleOfQuery(query, en, long)).toBe(
			"Your Maps have +5% chance to contain other Extra … that can be turned off through Atlas Passives",
		);
	});

	it("counts mods the list does not know yet", () => {
		const query: TradeQuery = {
			query: {
				stats: stats([
					{ id: "explicit.stat_328541901", min: 80 },
					{ id: "explicit.stat_new1" },
					{ id: "explicit.stat_new2" },
				]),
			},
		};
		expect(titleOfQuery(query, en, labels)).toBe("+80 to Intelligence +2 more");
		expect(knowsEveryMod(query, labels)).toBe(false);
		expect(knowsEveryMod(anyItem, labels)).toBe(true);
	});

	it("leaves out stats the list does not know", () => {
		const query: TradeQuery = {
			query: {
				type: "Cobalt Jewel",
				stats: stats([{ id: "explicit.stat_unknown", min: 5 }]),
			},
		};
		expect(titleOfQuery(query, en, labels)).toBe("Cobalt Jewel");
	});

	it("names as before without labels", () => {
		expect(titleOfQuery(anyItem, en)).toBe("Any item");
		expect(titleOfQuery(lightOfMeaning, en)).toBe(
			"The Light of Meaning Prismatic Jewel",
		);
	});

	it("translates the variant and the count", () => {
		expect(titleOfQuery(boundByDestiny, de, labels)).toContain(
			de.searchNames.variants.crusaderIntelligence,
		);
		expect(titleOfQuery(anyItem, de, labels)).not.toContain("more");
	});
});

describe("parseStatLabels", () => {
	it("reads the site's stat list", () => {
		const parsed = parseStatLabels({
			result: [
				{
					id: "explicit",
					label: "Explicit",
					entries: [
						{
							id: "explicit.stat_328541901",
							text: "+# to Intelligence",
							type: "explicit",
						},
					],
				},
			],
		});
		expect(parsed?.get("explicit.stat_328541901")).toBe("+# to Intelligence");
	});

	it("keeps an id's first text, not the map-device wording listed after it", () => {
		const parsed = parseStatLabels({
			result: [
				{
					entries: [
						{
							id: "explicit.stat_3126771445",
							text: "#% increased number of Rare Monsters",
						},
						{
							id: "explicit.stat_3126771445",
							text: "#% increased number of Rare Monsters in your Maps",
						},
					],
				},
			],
		});
		expect(parsed?.get("explicit.stat_3126771445")).toBe(
			"#% increased number of Rare Monsters",
		);
	});

	it("gives null for anything else", () => {
		expect(parseStatLabels(null)).toBeNull();
		expect(parseStatLabels({ result: "nope" })).toBeNull();
	});
});

describe("hasStatFilters", () => {
	it("is true only for an active stat", () => {
		expect(hasStatFilters(anyItem)).toBe(true);
		expect(hasStatFilters({ query: { type: "Cobalt Jewel" } })).toBe(false);
		expect(
			hasStatFilters({
				query: { stats: stats([{ id: "x", disabled: true }]) },
			}),
		).toBe(false);
	});
});

describe("statListPath", () => {
	it("uses each game's API", () => {
		expect(statListPath("poe1")).toBe("/api/trade/data/stats");
		expect(statListPath("poe2")).toBe("/api/trade2/data/stats");
	});
});
