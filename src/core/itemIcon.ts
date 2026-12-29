import * as v from "valibot";
import type { TradeQuery } from "./query";

export const ITEM_ICONS = [
	"ring",
	"amulet",
	"belt",
	"helmet",
	"chest",
	"gloves",
	"boots",
	"shield",
	"sword",
	"bow",
	"flask",
	"gem",
	"map",
	"coin",
] as const;
export type ItemIcon = (typeof ITEM_ICONS)[number];

const CATEGORY_ICONS: Readonly<Record<string, ItemIcon>> = {
	"accessory.ring": "ring",
	"accessory.amulet": "amulet",
	"accessory.belt": "belt",
	"armour.helmet": "helmet",
	"armour.chest": "chest",
	"armour.gloves": "gloves",
	"armour.boots": "boots",
	"armour.shield": "shield",
	"armour.buckler": "shield",
	"armour.towershield": "shield",
	"armour.targe": "shield",
	"armour.crestshield": "shield",
	"armour.focus": "shield",
	"armour.quiver": "bow",
	"weapon.bow": "bow",
	"weapon.crossbow": "bow",
	"weapon.ranged": "bow",
	weapon: "sword",
	flask: "flask",
	gem: "gem",
	jewel: "gem",
	map: "map",
	currency: "coin",
};

/** Last word of an English base type; other site languages get no icon. */
const BASE_WORD_ICONS: Readonly<Record<string, ItemIcon>> = {
	ring: "ring",
	amulet: "amulet",
	belt: "belt",
	sash: "belt",
	helmet: "helmet",
	helm: "helmet",
	greathelm: "helmet",
	crown: "helmet",
	hood: "helmet",
	mask: "helmet",
	circlet: "helmet",
	cap: "helmet",
	burgonet: "helmet",
	bascinet: "helmet",
	cage: "helmet",
	tricorne: "helmet",
	sallet: "helmet",
	plate: "chest",
	armour: "chest",
	mail: "chest",
	robe: "chest",
	vest: "chest",
	garb: "chest",
	coat: "chest",
	jacket: "chest",
	tunic: "chest",
	raiment: "chest",
	vestment: "chest",
	regalia: "chest",
	cuirass: "chest",
	hauberk: "chest",
	brigandine: "chest",
	gloves: "gloves",
	gauntlets: "gloves",
	mitts: "gloves",
	wraps: "gloves",
	cuffs: "gloves",
	bracers: "gloves",
	boots: "boots",
	greaves: "boots",
	shoes: "boots",
	slippers: "boots",
	sandals: "boots",
	sabatons: "boots",
	shield: "shield",
	buckler: "shield",
	focus: "shield",
	bow: "bow",
	crossbow: "bow",
	quiver: "bow",
	sword: "sword",
	axe: "sword",
	mace: "sword",
	sceptre: "sword",
	staff: "sword",
	quarterstaff: "sword",
	wand: "sword",
	dagger: "sword",
	claw: "sword",
	spear: "sword",
	flail: "sword",
	rapier: "sword",
	hammer: "sword",
	maul: "sword",
	club: "sword",
	flask: "flask",
	charm: "flask",
	jewel: "gem",
	ruby: "gem",
	emerald: "gem",
	sapphire: "gem",
	diamond: "gem",
	map: "map",
	waystone: "map",
	tablet: "map",
	scarab: "map",
	orb: "coin",
	omen: "coin",
	essence: "coin",
	rune: "coin",
};

const CategoryFilter = v.object({
	type_filters: v.object({
		disabled: v.optional(v.boolean()),
		filters: v.object({ category: v.object({ option: v.string() }) }),
	}),
});

function iconIn(
	icons: Readonly<Record<string, ItemIcon>>,
	key: string,
): ItemIcon | undefined {
	return Object.hasOwn(icons, key) ? icons[key] : undefined;
}

function categoryIcon(id: string): ItemIcon | null {
	for (
		let key = id;
		key;
		key = key.slice(0, Math.max(0, key.lastIndexOf(".")))
	) {
		const icon = iconIn(CATEGORY_ICONS, key);
		if (icon) return icon;
	}
	return null;
}

const TIER_SUFFIX = /\s*\([^)]*\)\s*$/;

function baseTypeOf(query: TradeQuery): string | undefined {
	const type = query.query.type;
	return typeof type === "string" ? type : type?.option;
}

function searchedCategoryIcon(query: TradeQuery): ItemIcon | null {
	const category = v.safeParse(CategoryFilter, query.query.filters);
	if (!category.success || category.output.type_filters.disabled) return null;
	return categoryIcon(category.output.type_filters.filters.category.option);
}

/** A picture of what the search is for, from its base type or category; null when unsure. */
export function itemIconOf(query: TradeQuery): ItemIcon | null {
	const fromCategory = searchedCategoryIcon(query);
	if (fromCategory === "gem") return fromCategory;
	const word = baseTypeOf(query)
		?.replace(TIER_SUFFIX, "")
		.trim()
		.split(/\s+/)
		.at(-1)
		?.toLowerCase();
	const fromBase = word ? iconIn(BASE_WORD_ICONS, word) : undefined;
	return fromBase ?? fromCategory;
}
