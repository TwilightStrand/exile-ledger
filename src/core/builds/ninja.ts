import * as v from "valibot";
import { type ModKind, type Rarity, stripMarkup } from "../tradeApi";
import {
	type BuildItem,
	type BuildMod,
	type LocalKinds,
	tradeLeagueOf,
} from "./buildItem";

const Lines = v.fallback(v.nullish(v.array(v.string())), []);

const ItemDataSchema = v.looseObject({
	inventoryId: v.fallback(v.optional(v.string()), undefined),
	name: v.fallback(v.optional(v.string()), undefined),
	typeLine: v.fallback(v.optional(v.string()), undefined),
	baseType: v.fallback(v.optional(v.string()), undefined),
	frameType: v.fallback(v.optional(v.number()), undefined),
	corrupted: v.fallback(v.optional(v.boolean()), undefined),
	enchantMods: Lines,
	implicitMods: Lines,
	fracturedMods: Lines,
	explicitMods: Lines,
	craftedMods: Lines,
	sockets: v.fallback(
		v.nullish(v.array(v.looseObject({ group: v.number() }))),
		[],
	),
	properties: v.fallback(
		v.nullish(v.array(v.looseObject({ name: v.string() }))),
		[],
	),
});

const EntrySchema = v.looseObject({ itemData: ItemDataSchema });
// One malformed entry is dropped rather than losing the whole character.
const Entries = v.pipe(
	v.fallback(v.nullish(v.array(v.unknown())), []),
	v.transform((list) =>
		(list ?? []).flatMap((entry) => {
			const parsed = v.safeParse(EntrySchema, entry);
			return parsed.success ? [parsed.output.itemData] : [];
		}),
	),
);

const CharacterSchema = v.looseObject({
	league: v.string(),
	useSecondWeaponSet: v.fallback(v.optional(v.boolean()), undefined),
	items: Entries,
	flasks: Entries,
	jewels: Entries,
});

type ItemData = v.InferOutput<typeof ItemDataSchema>;

const SWAP_SLOTS = new Set(["Weapon2", "Offhand2"]);

export interface BuildCharacter {
	league: string;
	items: BuildItem[];
}

const RARITIES: readonly Rarity[] = ["Normal", "Magic", "Rare", "Unique"];
/** Foil (relic) uniques have their own frame type but trade as uniques. */
const FOIL = 9;

/** Properties only armour and shields have, so their defence mods are local. */
const ARMOUR_PROPERTIES = new Set([
	"Armour",
	"Evasion Rating",
	"Energy Shield",
	"Ward",
	"Chance to Block",
]);
/** Properties only weapons have, so their attack mods are local. */
const WEAPON_PROPERTIES = new Set([
	"Physical Damage",
	"Attacks per Second",
	"Critical Strike Chance",
]);

const KIND_LINES: readonly [ModKind, (item: ItemData) => string[]][] = [
	["enchant", (i) => i.enchantMods ?? []],
	["implicit", (i) => i.implicitMods ?? []],
	["fractured", (i) => i.fracturedMods ?? []],
	["explicit", (i) => i.explicitMods ?? []],
	["crafted", (i) => i.craftedMods ?? []],
];

function linksOf(sockets: readonly { group: number }[]): number {
	const sizes = new Map<number, number>();
	for (const { group } of sockets)
		sizes.set(group, (sizes.get(group) ?? 0) + 1);
	return Math.max(0, ...sizes.values());
}

function localKinds(
	slot: string,
	properties: readonly { name: string }[],
): LocalKinds {
	if (slot === "Flask") return { weapon: true, armour: true };
	const names = properties.map((p) => p.name);
	return {
		weapon: names.some((n) => WEAPON_PROPERTIES.has(n)),
		armour: names.some((n) => ARMOUR_PROPERTIES.has(n)),
	};
}

function itemOf(data: ItemData): BuildItem {
	const slot = data.inventoryId ?? "";
	const mods: BuildMod[] = KIND_LINES.flatMap(([kind, lines]) =>
		lines(data).map((text) => ({ kind, text: stripMarkup(text) })),
	);
	return {
		slot,
		rarity:
			data.frameType === FOIL
				? "Unique"
				: (RARITIES[data.frameType ?? -1] ?? null),
		name: data.name ?? "",
		baseType: data.baseType ?? data.typeLine ?? null,
		mods,
		links: linksOf(data.sockets ?? []),
		corrupted: data.corrupted ?? false,
		local: localKinds(slot, data.properties ?? []),
	};
}

/**
 * poe.ninja's character response: the game's own item JSON for each slot,
 * flask and passive tree jewel, plus the league the character plays in.
 */
export function parseNinjaCharacter(raw: unknown): BuildCharacter | null {
	const parsed = v.safeParse(CharacterSchema, raw);
	if (!parsed.success) return null;
	const { league, items, flasks, jewels, useSecondWeaponSet } = parsed.output;
	// Like Path of Building builds, the swap set is listed only when the
	// character fights with it.
	const equipped = (items ?? []).filter(
		(item) =>
			useSecondWeaponSet === true || !SWAP_SLOTS.has(item.inventoryId ?? ""),
	);
	return {
		league: tradeLeagueOf(league),
		items: [...equipped, ...(flasks ?? []), ...(jewels ?? [])].map(itemOf),
	};
}

/** The character API path; the segment before it is a hash that changes with each deploy. */
export function isNinjaCharacterUrl(url: string): boolean {
	try {
		const { hostname, pathname } = new URL(url);
		return (
			hostname === "poe.ninja" &&
			/^\/api\/.*\/characters\/poe1\/.*\/character$/.test(pathname)
		);
	} catch {
		return false;
	}
}
