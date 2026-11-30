import type { ModKind, Rarity } from "../tradeApi";

export interface BuildMod {
	kind: ModKind;
	text: string;
}

/** One equipped item from a build page, in the shape the trade search is built from. */
export interface BuildItem {
	/** Where it sits, as the source names it ("Helmet", "Ring 2", "Flask 1", "Jewel"). */
	slot: string;
	rarity: Rarity | null;
	/** Unique or rare name; empty for normal and magic items. */
	name: string;
	/** Null when the source does not say, as for magic items in Path of Building. */
	baseType: string | null;
	mods: BuildMod[];
	/** Size of the largest linked socket group; 0 without sockets. */
	links: number;
	corrupted: boolean;
	/**
	 * Weapons, armour and flasks roll "local" mods that apply to the item
	 * itself; the trade site files those under separate "(Local)" stats.
	 */
	local: boolean;
}

/** Leagues the trade site does not list; their characters trade in the parent league. */
const SOLO = /\bSSF\b\s*/;

/** "SSF Covens" and "Hardcore SSF Covens" trade as "Covens" and "Hardcore Covens". */
export function tradeLeagueOf(league: string): string {
	return league.replace(SOLO, "").trim();
}

/** Largest linked group from the game's "R-G-B B" socket notation. */
export function linksOf(sockets: string): number {
	return Math.max(
		0,
		...sockets
			.trim()
			.split(/\s+/)
			.filter(Boolean)
			.map((group) => group.split("-").length),
	);
}

const NON_LOCAL_SLOT = /^(Ring|Amulet|Belt|Jewel)/i;
const NON_LOCAL_BASE = /\b(Ring|Amulet|Talisman|Belt|Sash|Jewel|Quiver)\b/i;

/**
 * Whether the item can carry local mods, for sources that do not list the
 * item's properties. Rings, amulets, belts, jewels and quivers never do.
 */
export function hasLocalMods(slot: string, baseType: string | null): boolean {
	if (NON_LOCAL_SLOT.test(slot)) return false;
	return !(baseType && NON_LOCAL_BASE.test(baseType));
}
