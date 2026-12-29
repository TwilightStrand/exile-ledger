import { describe, expect, it } from "vitest";
import { itemIconOf } from "../../src/core/itemIcon";
import type { TradeQuery } from "../../src/core/query";

const q = (query: TradeQuery["query"]): TradeQuery => ({ query });
const category = (option: string, disabled = false) => ({
	type_filters: { disabled, filters: { category: { option } } },
});

describe("itemIconOf", () => {
	it.each<[string, TradeQuery, ReturnType<typeof itemIconOf>]>([
		["a ring base", q({ type: "Ruby Ring" }), "ring"],
		["boots by their last word", q({ type: "Lattice Sandals" }), "boots"],
		["a weapon base", q({ type: "Rattling Sceptre" }), "sword"],
		[
			"a discriminated base",
			q({ type: { option: "Crimson Jewel", discriminator: "x" } }),
			"gem",
		],
		["a ring category", q({ filters: category("accessory.ring") }), "ring"],
		["a bow category", q({ filters: category("weapon.bow") }), "bow"],
		[
			"a weapon subcategory through its parent",
			q({ filters: category("weapon.warstaff") }),
			"sword",
		],
		[
			"a base type before the category",
			q({ type: "Iron Cap", filters: category("weapon") }),
			"helmet",
		],
	])("%s", (_, query, icon) => {
		expect(itemIconOf(query)).toBe(icon);
	});

	it("skips a category in a switched-off filter group", () => {
		expect(
			itemIconOf(q({ filters: category("accessory.ring", true) })),
		).toBeNull();
	});

	it("gives no icon for a base it does not know", () => {
		expect(itemIconOf(q({ type: "Mysterious Thing" }))).toBeNull();
		expect(itemIconOf(q({ term: "Amanamu's Gaze" }))).toBeNull();
	});

	it.each(["constructor", "__proto__"])("has no icon for %s", (type) => {
		expect(itemIconOf({ query: { type } })).toBeNull();
	});

	it.each(["Waystone (Tier 15)", "Map (Tier 16)"])(
		"shows a map for %s, past its tier",
		(type) => {
			expect(itemIconOf({ query: { type } })).toBe("map");
		},
	);

	it("shows a gem for a skill gem named after a shield", () => {
		const filters = {
			type_filters: { filters: { category: { option: "gem.activegem" } } },
		};
		expect(itemIconOf({ query: { type: "Tempest Shield", filters } })).toBe(
			"gem",
		);
	});

	it.each(["armour.towershield", "armour.targe", "armour.crestshield"])(
		"shows a shield for PoE2's %s category",
		(option) => {
			const filters = { type_filters: { filters: { category: { option } } } };
			expect(itemIconOf({ query: { filters } })).toBe("shield");
		},
	);
});
