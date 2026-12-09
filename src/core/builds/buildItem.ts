import type { ModKind, Rarity } from "../tradeApi";

export interface BuildMod {
	kind: ModKind;
	text: string;
}

/** One equipped item from a Path of Building build, in the shape the trade search is built from. */
export interface BuildItem {
	/** Where it sits, as Path of Building names it ("Helmet", "Ring 2", "Flask 1", "Jewel"). */
	slot: string;
	rarity: Rarity;
	/** Unique or rare name; empty for normal and magic items. */
	name: string;
	/** Null for magic items, whose base Path of Building runs into their name. */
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
 * Which local mods an item rolls, since Path of Building does not list the
 * item's properties: by slot, with shields and quivers told apart from weapons by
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
