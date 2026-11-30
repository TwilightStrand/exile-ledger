import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	type BuildItem,
	hasLocalMods,
	linksOf,
	tradeLeagueOf,
} from "../../../src/core/builds/buildItem";
import { draftFor, minFor, queryFor } from "../../../src/core/builds/draft";
import {
	isNinjaCharacterUrl,
	parseNinjaCharacter,
} from "../../../src/core/builds/ninja";
import {
	decodePobCode,
	parsePobBuild,
	parsePobItem,
	pobbBuildId,
} from "../../../src/core/builds/pob";
import {
	buildStatIndex,
	compactStats,
	matchMod,
	type StatEntry,
} from "../../../src/core/builds/stats";

const fixture = (name: string) =>
	readFileSync(join(process.cwd(), "tests/fixtures/builds", name), "utf8");

const statEntries = compactStats(JSON.parse(fixture("stats-poe1.json"))) ?? [];
const index = buildStatIndex(statEntries);
const ninja = parseNinjaCharacter(JSON.parse(fixture("ninja-character.json")));
const pobXml = await decodePobCode(fixture("pobb-uAAxQhuzsKah.txt"));
const pob = parsePobBuild(pobXml ?? "");

const item = (patch: Partial<BuildItem>): BuildItem => ({
	slot: "Helmet",
	rarity: "Rare",
	name: "Doom Crown",
	baseType: "Royal Burgonet",
	mods: [],
	links: 0,
	corrupted: false,
	local: true,
	...patch,
});

describe("build item helpers", () => {
	it.each([
		["Covens", "Covens"],
		["SSF Covens", "Covens"],
		["Hardcore SSF Covens", "Hardcore Covens"],
		["Standard", "Standard"],
	])("trades %s in %s", (league, expected) => {
		expect(tradeLeagueOf(league)).toBe(expected);
	});

	it.each([
		["R-G-B-B-B-B", 6],
		["R-G B-B", 2],
		["R G B", 1],
		["", 0],
	])("reads %s as %i links", (sockets, links) => {
		expect(linksOf(sockets)).toBe(links);
	});

	it.each([
		["Ring 1", "Coral Ring", false],
		["Jewel", "Viridian Jewel", false],
		["Weapon 2", "Spike-Point Arrow Quiver", false],
		["Weapon 1", "Imperial Staff", true],
		["Flask 1", null, true],
	])("knows whether %s %s rolls local mods", (slot, base, local) => {
		expect(hasLocalMods(slot, base)).toBe(local);
	});
});

describe("poe.ninja characters", () => {
	it("reads the league and every slot, flask and jewel", () => {
		expect(ninja?.league).toBe("Covens");
		expect(ninja?.items).toHaveLength(16);
	});

	it("keeps name, base, links and mod kinds", () => {
		const helm = ninja?.items.find((i) => i.slot === "Helm");
		expect(helm).toMatchObject({
			rarity: "Rare",
			name: "Corpse Ward",
			baseType: "Deicide Mask",
			links: 4,
			local: true,
		});
		expect(helm?.mods).toContainEqual({
			kind: "crafted",
			text: "+38 to maximum Energy Shield",
		});
	});

	it("drops the game's keyword markup from mod lines", () => {
		const ring = ninja?.items.find((i) => i.slot === "Ring");
		expect(ring?.mods.map((m) => m.text)).toContain(
			"Grants Level 10 Enduring Cry",
		);
	});

	it("marks rings and amulets as having no local mods", () => {
		expect(ninja?.items.find((i) => i.slot === "Ring")?.local).toBe(false);
		expect(ninja?.items.find((i) => i.slot === "Amulet")?.local).toBe(false);
	});

	it("drops a malformed item and keeps the rest", () => {
		const parsed = parseNinjaCharacter({
			league: "Covens",
			items: [{ itemData: { name: 5 } }, { nope: true }],
			flasks: null,
		});
		expect(parsed?.items).toHaveLength(1);
	});

	it("refuses a response without a league", () => {
		expect(parseNinjaCharacter({ items: [] })).toBeNull();
	});

	it.each([
		[
			"https://poe.ninja/api/protected/characters/poe1/builds/abc123/character?account=a&name=b",
			true,
		],
		["https://poe.ninja/api/data/abc/getcharacter", false],
		[
			"https://evil.example/api/protected/characters/poe1/builds/abc/character",
			false,
		],
		["not a url", false],
	])("recognises %s as the character call: %s", (url, expected) => {
		expect(isNinjaCharacterUrl(url)).toBe(expected);
	});
});

describe("Path of Building builds", () => {
	it("decodes a pobb.in code", () => {
		expect(pobXml).toContain("<PathOfBuilding");
	});

	it("returns null for a code that does not decode", async () => {
		expect(await decodePobCode("not a code!")).toBeNull();
	});

	it("reads the active item set and the tree's jewels", () => {
		expect(pob.map((i) => i.slot)).toEqual([
			"Weapon 1",
			"Helmet",
			"Body Armour",
			"Gloves",
			"Boots",
			"Amulet",
			"Ring 1",
			"Ring 2",
			"Belt",
			"Flask 1",
			"Flask 2",
			"Flask 3",
			"Flask 4",
			"Flask 5",
			"Jewel",
			"Jewel",
			"Jewel",
			"Jewel",
			"Jewel",
		]);
	});

	it("keeps only the selected variant's lines and rolls ranges", () => {
		const ring = pob.find((i) => i.slot === "Ring 1");
		expect(ring?.mods.map((m) => m.text)).toEqual([
			"+30 to maximum Life",
			"Grants Level 10 Enduring Cry Skill",
			"+20 to Strength",
			"+1 to Maximum Endurance Charges",
		]);
	});

	it("reads links from the sockets line", () => {
		expect(pob.find((i) => i.slot === "Weapon 1")?.links).toBe(6);
	});

	it("files tagged lines under their kind and rolls untagged ranges at the middle", () => {
		const parsed = parsePobItem(
			[
				"Rarity: RARE",
				"Dusk Halo",
				"Royal Burgonet",
				"Sockets: R-R-G-B",
				"Implicits: 2",
				"{enchant}Rage Vortex has 20% increased Area of Effect",
				"{eater}{range:1}(10-20)% increased Armour",
				"{fractured}+(80-90) to maximum Life",
				"{crafted}{range:0}+(30-40)% to Fire Resistance",
				"Corrupted",
			].join("\n"),
			"Helmet",
		);
		expect(parsed).toMatchObject({ links: 4, corrupted: true, local: true });
		expect(parsed?.mods).toEqual([
			{ kind: "enchant", text: "Rage Vortex has 20% increased Area of Effect" },
			{ kind: "implicit", text: "20% increased Armour" },
			{ kind: "fractured", text: "+85 to maximum Life" },
			{ kind: "crafted", text: "+30% to Fire Resistance" },
		]);
	});

	it("unescapes XML entities in names", () => {
		const parsed = parsePobItem(
			"Rarity: UNIQUE\nKaom&apos;s Sign\nCoral Ring\nImplicits: 0",
			"Ring 1",
		);
		expect(parsed?.name).toBe("Kaom's Sign");
	});

	it("leaves the base out for magic items, whose line mixes in affixes", () => {
		const parsed = parsePobItem(
			"Rarity: MAGIC\nSeething Divine Life Flask of Staunching\nImplicits: 0",
			"Flask 1",
		);
		expect(parsed?.baseType).toBeNull();
	});

	it("refuses text without a rarity", () => {
		expect(parsePobItem("Coral Ring", "Ring 1")).toBeNull();
	});

	it.each([
		["/uAAxQhuzsKah", "uAAxQhuzsKah"],
		["/uAAxQhuzsKah/", "uAAxQhuzsKah"],
		["/", null],
		["/about/team", null],
	])("reads the build id from %s", (path, id) => {
		expect(pobbBuildId(path)).toBe(id);
	});
});

describe("stat matching", () => {
	it("keeps only the groups build items can use", () => {
		expect(statEntries.some(([, id]) => id.startsWith("pseudo."))).toBe(false);
		expect(compactStats({ result: "nope" })).toBeNull();
	});

	const entries: StatEntry[] = [
		["explicit", "explicit.global_armour", "#% increased Armour"],
		["explicit", "explicit.local_armour", "#% increased Armour (Local)"],
		["explicit", "explicit.flat_phys", "Adds # to # Physical Damage (Local)"],
		["explicit", "explicit.mana_cost", "#% reduced Mana Cost of Skills"],
		["explicit", "explicit.cry", "Grants Level # Enduring Cry"],
		["explicit", "explicit.added", "1 Added Passive Skill is Fuel the Fight"],
		[
			"explicit",
			"explicit.bleed",
			"Socketed Gems are Supported by Level # Chance To Bleed",
		],
		["explicit", "explicit.block", "+#% Chance to Block (Shields)"],
	];
	const small = buildStatIndex(entries);

	it.each([
		[true, "explicit.local_armour"],
		[false, "explicit.global_armour"],
	])(
		"picks the local armour stat when the item rolls local mods: %s",
		(local, id) => {
			expect(
				matchMod(
					small,
					{ kind: "explicit", text: "84% increased Armour" },
					local,
				),
			).toEqual({ id, value: 84 });
		},
	);

	it("uses the only stat there is, local or not", () => {
		expect(
			matchMod(
				small,
				{ kind: "explicit", text: "Adds 10 to 20 Physical Damage" },
				false,
			),
		).toEqual({ id: "explicit.flat_phys", value: 15 });
	});

	it("searches an increase the site lists as a reduction as its negative", () => {
		expect(
			matchMod(
				small,
				{ kind: "explicit", text: "8% increased Mana Cost of Skills" },
				false,
			),
		).toEqual({ id: "explicit.mana_cost", value: -8 });
	});

	it("matches a stat that keeps its number in the text", () => {
		expect(
			matchMod(
				small,
				{ kind: "explicit", text: "1 Added Passive Skill is Fuel the Fight" },
				false,
			),
		).toEqual({ id: "explicit.added", value: null });
	});

	it("ignores case and Path of Building's trailing Skill", () => {
		expect(
			matchMod(
				small,
				{ kind: "explicit", text: "Grants Level 10 Enduring Cry Skill" },
				false,
			)?.id,
		).toBe("explicit.cry");
		expect(
			matchMod(
				small,
				{
					kind: "explicit",
					text: "Socketed Gems are supported by Level 1 Chance to Bleed",
				},
				true,
			)?.id,
		).toBe("explicit.bleed");
	});

	it("matches shield block as the item's own stat", () => {
		expect(
			matchMod(small, { kind: "explicit", text: "+5% Chance to Block" }, true)
				?.id,
		).toBe("explicit.block");
	});

	it("falls back to the explicit stat for a crafted line", () => {
		expect(
			matchMod(small, { kind: "crafted", text: "20% increased Armour" }, false)
				?.id,
		).toBe("explicit.global_armour");
	});

	it("returns null for a line no stat matches", () => {
		expect(
			matchMod(small, { kind: "explicit", text: "Nothing like this" }, false),
		).toBeNull();
	});

	it("matches most mods on both real builds", () => {
		const mods = [...(ninja?.items ?? []), ...pob].flatMap(
			(i) => draftFor(i, index).filters,
		);
		const matched = mods.filter((f) => f.id !== null).length;
		expect(matched / mods.length).toBeGreaterThan(0.9);
	});
});

describe("drafts and queries", () => {
	it.each([
		[100, 80, 80],
		[1, 80, 1],
		[0.2, 80, 0.1],
		[-18, 80, null],
		[null, 80, null],
		[50, 0, null],
	])("sets the minimum for %s at %i%% to %s", (value, percent, expected) => {
		expect(minFor(value, percent)).toBe(expected);
	});

	it("ticks a rare's explicit and crafted mods, not its implicits", () => {
		const helm = ninja?.items.find((i) => i.slot === "Helm");
		const draft = helm ? draftFor(helm, index) : null;
		expect(draft?.useBase).toBe(true);
		expect(draft?.useName).toBe(false);
		expect(draft?.filters.map((f) => [f.kind, f.enabled])).toEqual([
			["implicit", false],
			["implicit", false],
			["explicit", true],
			["explicit", true],
			["explicit", true],
			["explicit", true],
			["crafted", true],
		]);
	});

	it("searches a unique by name with every mod unticked", () => {
		const ring = pob.find((i) => i.slot === "Ring 1");
		const draft = ring ? draftFor(ring, index) : null;
		expect(draft?.useName).toBe(true);
		expect(draft?.filters.every((f) => !f.enabled)).toBe(true);
	});

	it("keeps five and six links", () => {
		expect(draftFor(item({ links: 6 }), index).useLinks).toBe(true);
		expect(draftFor(item({ links: 4 }), index).useLinks).toBe(false);
	});

	it("builds a query with unticked stats disabled and unmatched lines left out", () => {
		const helm = item({
			mods: [
				{ kind: "explicit", text: "+100 to maximum Life" },
				{ kind: "implicit", text: "+20 to maximum Life" },
				{ kind: "explicit", text: "Nothing like this" },
			],
			links: 5,
		});
		const draft = draftFor(helm, index, 90);
		expect(queryFor(helm, draft)).toEqual({
			query: {
				status: { option: "online" },
				type: "Royal Burgonet",
				stats: [
					{
						type: "and",
						filters: [
							{
								id: "explicit.stat_3299347043",
								value: { min: 90 },
								disabled: false,
							},
							{
								id: "implicit.stat_3299347043",
								value: { min: 18 },
								disabled: true,
							},
						],
					},
				],
				filters: { socket_filters: { filters: { links: { min: 5 } } } },
			},
			sort: { price: "asc" },
		});
	});

	it("filters a unique by name and rarity", () => {
		const unique = item({
			rarity: "Unique",
			name: "Kaom's Sign",
			baseType: "Coral Ring",
		});
		const query = queryFor(unique, draftFor(unique, index));
		expect(query.query).toMatchObject({
			name: "Kaom's Sign",
			type: "Coral Ring",
			filters: { type_filters: { filters: { rarity: { option: "unique" } } } },
		});
	});

	it("leaves the base out when unticked", () => {
		const draft = { ...draftFor(item({}), index), useBase: false };
		expect(queryFor(item({}), draft).query.type).toBeUndefined();
	});
});
