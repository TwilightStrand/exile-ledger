import { describe, expect, it } from "vitest";
import {
	clearHistory,
	HISTORY_CAP,
	type HistoryEntry,
	historyFor,
	nameHistoryEntry,
	parseHistory,
	recordSearch,
} from "../../src/core/history";
import type { ModParts } from "../../src/core/searchNames";

const entry = (
	searchId: string,
	at: number,
	game: HistoryEntry["game"] = "poe2",
): HistoryEntry => ({
	id: `h-${game}-${searchId}-${at}`,
	game,
	league: "Standard",
	query: { query: { term: searchId } },
	searchId,
	total: 5,
	at,
});

const mods: ModParts = {
	variant: null,
	mods: ["+20 to Intelligence"],
	more: 0,
};

describe("recordSearch", () => {
	it("puts new searches first", () => {
		const history = recordSearch(
			recordSearch([], entry("a", 1)),
			entry("b", 2),
		);
		expect(history.map((h) => h.searchId)).toEqual(["b", "a"]);
	});

	it("moves a repeated search to the top instead of duplicating it", () => {
		let history = recordSearch(recordSearch([], entry("a", 1)), entry("b", 2));
		history = recordSearch(history, entry("a", 3));
		expect(history.map((h) => `${h.searchId}@${h.at}`)).toEqual(["a@3", "b@2"]);
	});

	it("caps each game separately", () => {
		let history: HistoryEntry[] = [];
		for (let i = 0; i < HISTORY_CAP + 5; i++)
			history = recordSearch(history, entry(`p2-${i}`, i));
		history = recordSearch(history, entry("p1", 999, "poe1"));
		expect(historyFor(history, "poe2")).toHaveLength(HISTORY_CAP);
		expect(historyFor(history, "poe2")[HISTORY_CAP - 1]?.searchId).toBe("p2-5");
		expect(historyFor(history, "poe1")).toHaveLength(1);
	});

	it("keeps games apart when clearing", () => {
		const history = [entry("a", 1), entry("b", 2, "poe1")];
		expect(clearHistory(history, "poe2").map((h) => h.searchId)).toEqual(["b"]);
	});
});

describe("parseHistory", () => {
	it("keeps valid entries only", () => {
		expect(
			parseHistory([entry("a", 1), { nope: 1 }]).map((h) => h.searchId),
		).toEqual(["a"]);
		expect(parseHistory("x")).toEqual([]);
	});

	it("keeps recorded mods, and entries from before mods were recorded", () => {
		const named = { ...entry("a", 1), mods };
		expect(parseHistory([named, entry("b", 2)]).map((h) => h.mods)).toEqual([
			mods,
			undefined,
		]);
	});

	it("keeps the entry but drops mods it cannot read, like a variant it no longer knows", () => {
		const parsed = parseHistory([
			{ ...entry("a", 1), mods: { variant: "gone", mods: [], more: 0 } },
		]);
		expect(parsed.map((h) => [h.searchId, h.mods])).toEqual([["a", undefined]]);
	});
});

describe("nameHistoryEntry", () => {
	it("names only the entry it was given", () => {
		const history = [entry("a", 1), entry("b", 2)];
		const named = nameHistoryEntry(history, history[1]?.id ?? "", mods);
		expect(named.map((h) => h.mods)).toEqual([undefined, mods]);
	});

	it("leaves history alone when the entry is gone", () => {
		const history = [entry("a", 1)];
		expect(nameHistoryEntry(history, "gone", mods)).toEqual(history);
	});
});

describe("recordSearch with names", () => {
	it("keeps the earlier name when the same search runs again", () => {
		const named = nameHistoryEntry([entry("a", 1)], entry("a", 1).id, mods);
		const again = recordSearch(named, entry("a", 5));
		expect(again.map((h) => [h.at, h.mods])).toEqual([[5, mods]]);
	});
});
