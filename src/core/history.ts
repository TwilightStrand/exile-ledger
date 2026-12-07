import * as v from "valibot";
import { TradeQuerySchema } from "./query";
import { type ModParts, ModPartsSchema } from "./searchNames";
import type { Game } from "./tradeUrl";

/** Per game; matches the spec and keeps the list scannable. */
export const HISTORY_CAP = 200;

export const HistoryEntrySchema = v.object({
	id: v.string(),
	game: v.picklist(["poe1", "poe2"]),
	league: v.string(),
	query: TradeQuerySchema,
	searchId: v.string(),
	total: v.number(),
	at: v.number(),
	/**
	 * The mod part of the name, worked out while the stat list was loaded; the
	 * list may be missing or for the other game when history is shown. Dropped,
	 * not the entry, if a later version no longer reads it.
	 */
	mods: v.fallback(v.optional(ModPartsSchema), undefined),
});
export type HistoryEntry = v.InferOutput<typeof HistoryEntrySchema>;

export function parseHistory(raw: unknown): HistoryEntry[] {
	if (!Array.isArray(raw)) return [];
	return raw.flatMap((item) => {
		const parsed = v.safeParse(HistoryEntrySchema, item);
		return parsed.success ? [parsed.output] : [];
	});
}

/**
 * Newest first. The same search ID in the same game and league is one search,
 * so running it again moves it to the top instead of adding a duplicate.
 */
export function recordSearch(
	history: HistoryEntry[],
	entry: HistoryEntry,
): HistoryEntry[] {
	const same = (h: HistoryEntry) =>
		h.game === entry.game &&
		h.league === entry.league &&
		h.searchId === entry.searchId;
	// The same search id is the same query, so its earlier name still fits
	// until this run's own name comes.
	const earlier = history.find(same)?.mods;
	const recorded = earlier && !entry.mods ? { ...entry, mods: earlier } : entry;
	const next = [recorded, ...history.filter((h) => !same(h))];
	const kept: Record<Game, number> = { poe1: 0, poe2: 0 };
	return next.filter((h) => ++kept[h.game] <= HISTORY_CAP);
}

/** Adds the name's mod part, worked out after the entry was recorded. */
export function nameHistoryEntry(
	history: HistoryEntry[],
	id: string,
	mods: ModParts,
): HistoryEntry[] {
	return history.map((h) => (h.id === id ? { ...h, mods } : h));
}

export function historyFor(
	history: HistoryEntry[],
	game: Game,
): HistoryEntry[] {
	return history.filter((h) => h.game === game).sort((a, b) => b.at - a.at);
}

export function clearHistory(
	history: HistoryEntry[],
	game: Game,
): HistoryEntry[] {
	return history.filter((h) => h.game !== game);
}
