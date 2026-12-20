import type { HistoryEntry } from "../src/core/history";
import type { Bookmark, Folder, Library } from "../src/core/model";
import { type PriceHistory, searchKey } from "../src/core/priceHistory";
import type { TradeQuery } from "../src/core/query";

const byCategory = (option: string): TradeQuery => ({
	query: { filters: { type_filters: { filters: { category: { option } } } } },
});
const byType = (type: string, name?: string): TradeQuery => ({
	query: name ? { name, type } : { type },
});

const QUERIES: Record<string, TradeQuery> = {
	b1: byCategory("weapon.bow"),
	b2: byCategory("armour.chest"),
	b3: {
		query: {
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
					],
				},
				{
					type: "count",
					value: { min: 2 },
					filters: [
						{ id: "explicit.stat_3372524247", value: { min: 30 } },
						{ id: "explicit.stat_4220027924", value: { min: 30 } },
						{ id: "explicit.stat_1671376347", value: { min: 30 } },
					],
				},
			],
			filters: {
				type_filters: {
					filters: {
						category: { option: "accessory.ring" },
						rarity: { option: "nonunique" },
						ilvl: { min: 75 },
					},
				},
				misc_filters: { filters: { corrupted: { option: "false" } } },
				trade_filters: {
					disabled: true,
					filters: { price: { option: "divine", max: 2 } },
				},
			},
		},
	},
	b4: byType("Time-Lost Diamond"),
	b5: byCategory("armour.quiver"),
	b9: byCategory("armour.chest"),
	b7: byType("Heavy Belt", "Mageblood"),
	b8: byType("Simple Robe", "Tabula Rasa"),
};

function folder(
	id: string,
	name: string,
	game: Folder["game"],
	parentId: string | null,
	order: number,
): Folder {
	return { id, parentId, name, game, order, archived: false, updatedAt: 0 };
}

function bookmark(
	id: string,
	folderId: string,
	name: string,
	game: Bookmark["game"],
	league: string,
	order: number,
	live = false,
): Bookmark {
	return {
		id,
		folderId,
		name,
		game,
		league,
		query: QUERIES[id] ?? { query: { term: name } },
		searchId: `mock-${id}`,
		live,
		order,
		createdAt: 0,
		updatedAt: 0,
	};
}

export const MOCK_LIBRARY: Library = {
	folders: [
		folder("f1", "Lightning Arrow Deadeye", "poe2", null, 0),
		folder("f1a", "Gear upgrades", "poe2", "f1", 0),
		folder("f1b", "Jewels", "poe2", "f1", 1),
		folder("f3", "Saved searches", "poe2", null, 1),
		folder("f2", "Flipping", "poe1", null, 0),
		folder("f4", "Saved searches", "poe1", null, 1),
	],
	bookmarks: [
		bookmark(
			"b1",
			"f1a",
			"Bow: 450+ pDPS, +2 arrows",
			"poe2",
			"Standard",
			0,
			true,
		),
		bookmark("b2", "f1a", "Body Armour: 200+ life, res", "poe2", "Standard", 1),
		bookmark("b3", "f1a", "Ring: life, attack speed", "poe2", "Standard", 2),
		bookmark("b4", "f1b", "Time-Lost Diamond", "poe2", "Standard", 0),
		bookmark("b5", "f1", "Quiver: +1 arrow", "poe2", "Standard", 0, true),
		bookmark("b9", "f3", "Body Armour", "poe2", "Standard", 0),
		bookmark("b6", "f2", "Divine Orb bulk", "poe1", "Mercenaries", 0),
		bookmark(
			"b7",
			"f2",
			"Mageblood under 140 div",
			"poe1",
			"Mercenaries",
			1,
			true,
		),
		bookmark("b8", "f4", "Tabula Rasa", "poe1", "Standard", 0),
	],
	tombstones: [],
};

const NOW = Date.UTC(2026, 10, 23, 18, 0);
export const MOCK_NOW = () => NOW;

function entry(
	id: string,
	term: string,
	game: HistoryEntry["game"],
	league: string,
	minutesAgo: number,
	total: number,
): HistoryEntry {
	return {
		id,
		game,
		league,
		query: { query: { term } },
		searchId: `hist-${id}`,
		total,
		at: NOW - minutesAgo * 60_000,
	};
}

export const MOCK_HISTORY: HistoryEntry[] = [
	entry("h1", "Body Armour", "poe2", "Standard", 2, 10000),
	entry("h2", "Viper Wrap Hatungo Garb", "poe2", "Standard", 40, 12),
	entry("h3", "Time-Lost Diamond", "poe2", "Standard", 60 * 26, 348),
	entry("h4", "Mageblood Heavy Belt", "poe1", "Mercenaries", 5 * 60, 31),
	entry("h5", "Headhunter Leather Belt", "poe1", "Standard", 9 * 24 * 60, 7),
];

const DAY = 24 * 60 * 60 * 1000;

/** Cheapest listings over past visits, in exalted with 120 ex to a divine. */
function mockPrices(id: string, values: number[], days: number) {
	const query = MOCK_LIBRARY.bookmarks.find((b) => b.id === id)?.query;
	const key = query ? searchKey(query) : "";
	return values.map((value, i) => ({
		at: NOW - (values.length - i) * days * DAY,
		value,
		divine: 120,
		realm: "poe2",
		league: "Standard",
		key,
	}));
}

export const MOCK_PRICES: PriceHistory = {
	b2: mockPrices("b2", [90, 84, 86, 72, 65, 68], 1),
	b4: mockPrices("b4", [180, 200, 230, 260], 2),
	b3: mockPrices("b3", [14], 1),
};
