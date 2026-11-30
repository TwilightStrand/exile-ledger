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
	 * Which "local" mods the item rolls: ones that apply to the item itself,
	 * which the trade site files under separate "(Local)" stats. Accuracy,
	 * attack speed and added damage are local only on weapons; armour,
	 * evasion and energy shield only on armour and shields. Gloves with
	 * accuracy roll the global stat.
	 */
	local: LocalKinds;
}

export interface LocalKinds {
	weapon: boolean;
	armour: boolean;
}

export const NO_LOCAL: LocalKinds = { weapon: false, armour: false };

/**
 * The trade league for a character's league id. Solo self-found leagues
 * have no market, so their characters trade in the parent league, and the
 * game's short ids spell the trade site's names out: "HC SSF Covens" is
 * "Hardcore Covens", "SSF R Covens" is "Ruthless Covens", "HC SSF R Covens"
 * is "HC Ruthless Covens".
 */
export function tradeLeagueOf(league: string): string {
	const trimmed = league.trim();
	if (trimmed === "Solo Self-Found") return "Standard";
	const words = trimmed.split(/\s+/).filter((w) => w !== "SSF");
	const hardcore = words[0] === "HC" || words[0] === "Hardcore";
	const rest = hardcore ? words.slice(1) : words;
	const ruthless = rest[0] === "R" || rest[0] === "Ruthless";
	const name = (ruthless ? rest.slice(1) : rest).join(" ");
	// Only challenge leagues use the short "HC Ruthless"; the permanent one
	// is spelled out.
	if (hardcore && ruthless)
		return name ? `HC Ruthless ${name}` : "Hardcore Ruthless";
	if (ruthless) return ["Ruthless", name].join(" ").trim();
	if (hardcore) return ["Hardcore", name].join(" ").trim();
	return name;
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

const ARMOUR_SLOT = /^(Helmet|Helm|Body Armour|BodyArmour|Gloves|Boots)$/i;
const WEAPON_SLOT = /^(Weapon|Offhand)/i;
/** Off-hand bases that are shields; Spiked Bundle is one too. */
const SHIELD_BASE = /\b(Shield|Buckler|Bundle)\b/i;

/**
 * Which local mods an item rolls, for sources that do not list the item's
 * properties: by slot, with shields and quivers told apart from weapons by
 * their base. Rings, amulets, belts and jewels roll none.
 */
export function localKindsOf(
	slot: string,
	baseType: string | null,
): LocalKinds {
	// A jewel in a weapon's abyssal socket is named after the weapon's slot.
	if (/Abyssal Socket/i.test(slot)) return NO_LOCAL;
	if (/^Flask/i.test(slot)) return { weapon: true, armour: true };
	if (ARMOUR_SLOT.test(slot)) return { weapon: false, armour: true };
	if (!WEAPON_SLOT.test(slot)) return NO_LOCAL;
	if (baseType && /\bQuiver\b/i.test(baseType)) return NO_LOCAL;
	if (baseType && SHIELD_BASE.test(baseType))
		return { weapon: false, armour: true };
	return { weapon: true, armour: false };
}
