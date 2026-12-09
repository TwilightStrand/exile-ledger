import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	type BuildItem,
	type LocalKinds,
	linksOf,
	localKindsOf,
	NO_LOCAL,
} from "../../../src/core/builds/buildItem";
import { draftFor, minFor, queryFor } from "../../../src/core/builds/draft";
import {
	decodePobCode,
	parsePobBuild,
	parsePobItem,
	pobbBuildPath,
} from "../../../src/core/builds/pob";
import {
	buildStatIndex,
	compactStats,
	matchMod,
	matchMods,
	type StatEntry,
} from "../../../src/core/builds/stats";

const fixture = (name: string) =>
	readFileSync(join(process.cwd(), "tests/fixtures/builds", name), "utf8");

const statEntries = compactStats(JSON.parse(fixture("stats-poe1.json"))) ?? [];
const index = buildStatIndex(statEntries);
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
	local: { weapon: false, armour: true },
	...patch,
});

describe("build item helpers", () => {
	it.each([
		["R-G-B-B-B-B", 6],
		["R-G B-B", 2],
		["R G B", 1],
		["", 0],
	])("reads %s as %i links", (sockets, links) => {
		expect(linksOf(sockets)).toBe(links);
	});

	const WEAPON: LocalKinds = { weapon: true, armour: false };
	const ARMOUR: LocalKinds = { weapon: false, armour: true };
	it.each([
		["Ring 1", "Coral Ring", NO_LOCAL],
		["Jewel", "Viridian Jewel", NO_LOCAL],
		["Weapon 2", "Spike-Point Arrow Quiver", NO_LOCAL],
		["Weapon 2", "Archon Kite Shield", ARMOUR],
		["Weapon 1", "Imperial Staff", WEAPON],
		["Gloves", "Titan Gauntlets", ARMOUR],
		["Weapon 1 Abyssal Socket 1", "Murderous Eye Jewel", NO_LOCAL],
		["Flask 1", null, { weapon: true, armour: true }],
	])("knows which local mods %s %s rolls", (slot, base, local) => {
		expect(localKindsOf(slot, base)).toEqual(local);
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
		expect(parsed).toMatchObject({
			links: 4,
			corrupted: true,
			local: { weapon: false, armour: true },
		});
		expect(parsed?.mods).toEqual([
			{ kind: "enchant", text: "Rage Vortex has 20% increased Area of Effect" },
			{ kind: "implicit", text: "20% increased Armour" },
			{ kind: "fractured", text: "+85 to maximum Life" },
			{ kind: "crafted", text: "+30% to Fire Resistance" },
		]);
	});

	it("reads Path of Building's crafted implicit lines as enchants", () => {
		const parsed = parsePobItem(
			[
				"Rarity: RARE",
				"Gale Gorget",
				"Turquoise Amulet",
				"Implicits: 2",
				"{crafted}Allocates Disciple of the Unyielding",
				"+24 to Dexterity and Intelligence",
				"{enchant}{crafted}+1 to Maximum Endurance Charges",
				"{crafted}+16% to Fire and Lightning Resistances",
			].join("\n"),
			"Amulet",
		);
		expect(parsed?.mods.map((m) => m.kind)).toEqual([
			"enchant",
			"implicit",
			"enchant",
			"crafted",
		]);
	});

	it("shows the newest variant when none is selected, and skips state lines", () => {
		const parsed = parsePobItem(
			[
				"Rarity: UNIQUE",
				"Kaom's Sign",
				"Coral Ring",
				"Variant: Old",
				"Variant: Current",
				"Implicits: 0",
				"{variant:1}+10 to Strength",
				"{variant:2}+20 to Strength",
				"Historic",
			].join("\n"),
			"Ring 1",
		);
		expect(parsed?.mods.map((m) => m.text)).toEqual(["+20 to Strength"]);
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

	it("keeps the lines of every selected alt variant", () => {
		const parsed = parsePobItem(
			[
				"Rarity: UNIQUE",
				"Watcher's Eye",
				"Prismatic Jewel",
				"Variant: Grace: Evasion",
				"Variant: Grace: Blind",
				"Variant: Hatred: Cold",
				"Selected Variant: 1",
				"Has Alt Variant: true",
				"Selected Alt Variant: 3",
				"Implicits: 0",
				"5% increased maximum Life",
				"{variant:1}+500 to Evasion Rating while affected by Grace",
				"{variant:2}10% chance to Blind Enemies which Hit you while affected by Grace",
				"{variant:3}+20% to Critical Strike Multiplier while affected by Hatred",
			].join("\n"),
			"Jewel",
		);
		expect(parsed?.mods.map((m) => m.text)).toEqual([
			"5% increased maximum Life",
			"+500 to Evasion Rating while affected by Grace",
			"+20% to Critical Strike Multiplier while affected by Hatred",
		]);
	});

	it("drops the tier from a Covens body part's base", () => {
		const leg = parsePobItem(
			"Rarity: NORMAL\nGreater Charred Leg\nImplicits: 0",
			"Leg",
		);
		expect(leg?.baseType).toBe("Charred Leg");
		const core = parsePobItem(
			"Rarity: NORMAL\nNightmarish Core of the Unbreakable\nImplicits: 0",
			"Body",
		);
		expect(core?.baseType).toBe("Nightmarish Core of the Unbreakable");
	});

	it("reads a foil unique as a unique", () => {
		const parsed = parsePobItem(
			"Rarity: RELIC\nMageblood\nHeavy Belt\nImplicits: 0",
			"Belt",
		);
		expect(parsed?.rarity).toBe("Unique");
		expect(parsed?.name).toBe("Mageblood");
	});

	it("gives up on a code that inflates past the cap", async () => {
		expect(
			await decodePobCode(fixture("pobb-uAAxQhuzsKah.txt"), 1024),
		).toBeNull();
	});

	it("finds no items in a PoE2 build, which the PoE1 stat list cannot search", () => {
		const poe2 = (pobXml ?? "")
			.replace(/<PathOfBuilding\b/, "<PathOfBuilding2")
			.replace(/<\/PathOfBuilding>/, "</PathOfBuilding2>");
		expect(pob.length).toBeGreaterThan(0);
		expect(parsePobBuild(poe2)).toEqual([]);
	});

	it("reads a code full of unclosed items in linear time instead of hanging the tab", () => {
		const started = performance.now();
		expect(
			parsePobBuild(`<PathOfBuilding>${"<Item>".repeat(200_000)}`),
		).toEqual([]);
		expect(performance.now() - started).toBeLessThan(1000);
	});

	it("keeps an entity past the last code point as written instead of throwing", () => {
		const [ring] = parsePobBuild(
			'<PathOfBuilding><Items><Item id="1">Rarity: RARE\nA &#99999999; Loop\nCoral Ring\nImplicits: 0\n</Item><ItemSet id="1"><Slot name="Ring 1" itemId="1"/></ItemSet></Items></PathOfBuilding>',
		);
		expect(ring?.name).toBe("A &#99999999; Loop");
	});

	it("refuses text without a rarity", () => {
		expect(parsePobItem("Coral Ring", "Ring 1")).toBeNull();
	});

	it.each([
		["/uAAxQhuzsKah", "uAAxQhuzsKah"],
		["/uAAxQhuzsKah/", "uAAxQhuzsKah"],
		["/", null],
		["/about/team", null],
		["/privacy", null],
		["/u/someone/AbC_12-x", "u/someone/AbC_12-x"],
		["/u/someone%231234/AbCdE12345", "u/someone%231234/AbCdE12345"],
		["/u/some.one/AbCdE12345", "u/some.one/AbCdE12345"],
		["/u/someone", null],
	])("reads the build path from %s", (path, id) => {
		expect(pobbBuildPath(path)).toBe(id);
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

	const ARMOUR_LOCAL: LocalKinds = { weapon: false, armour: true };
	const WEAPON_LOCAL: LocalKinds = { weapon: true, armour: false };
	it.each([
		[ARMOUR_LOCAL, "explicit.local_armour"],
		[WEAPON_LOCAL, "explicit.global_armour"],
		[NO_LOCAL, "explicit.global_armour"],
	])("picks the local armour stat only on armour: %o", (local, id) => {
		expect(
			matchMod(
				small,
				{ kind: "explicit", text: "84% increased Armour" },
				local,
			),
		).toEqual({ id, value: 84 });
	});

	it("uses the only stat there is, local or not", () => {
		expect(
			matchMod(
				small,
				{ kind: "explicit", text: "Adds 10 to 20 Physical Damage" },
				NO_LOCAL,
			),
		).toEqual({ id: "explicit.flat_phys", value: 15 });
	});

	it("searches an increase the site lists as a reduction as its negative", () => {
		expect(
			matchMod(
				small,
				{ kind: "explicit", text: "8% increased Mana Cost of Skills" },
				NO_LOCAL,
			),
		).toEqual({ id: "explicit.mana_cost", value: -8 });
	});

	it("matches a stat that keeps its number in the text", () => {
		expect(
			matchMod(
				small,
				{ kind: "explicit", text: "1 Added Passive Skill is Fuel the Fight" },
				NO_LOCAL,
			),
		).toEqual({ id: "explicit.added", value: null });
	});

	it("ignores case and Path of Building's trailing Skill", () => {
		expect(
			matchMod(
				small,
				{ kind: "explicit", text: "Grants Level 10 Enduring Cry Skill" },
				NO_LOCAL,
			)?.id,
		).toBe("explicit.cry");
		expect(
			matchMod(
				small,
				{
					kind: "explicit",
					text: "Socketed Gems are supported by Level 1 Chance to Bleed",
				},
				WEAPON_LOCAL,
			)?.id,
		).toBe("explicit.bleed");
	});

	it("matches shield block as the item's own stat", () => {
		expect(
			matchMod(
				small,
				{ kind: "explicit", text: "+5% Chance to Block" },
				ARMOUR_LOCAL,
			)?.id,
		).toBe("explicit.block");
	});

	it("falls back to the explicit stat for a crafted line", () => {
		expect(
			matchMod(
				small,
				{ kind: "crafted", text: "20% increased Armour" },
				NO_LOCAL,
			)?.id,
		).toBe("explicit.global_armour");
	});

	it("keeps attack stats global on armour and local on weapons", () => {
		const attack = buildStatIndex([
			["explicit", "explicit.global_accuracy", "+# to Accuracy Rating"],
			["explicit", "explicit.local_accuracy", "+# to Accuracy Rating (Local)"],
		]);
		const line = { kind: "explicit" as const, text: "+322 to Accuracy Rating" };
		expect(matchMod(attack, line, ARMOUR_LOCAL)?.id).toBe(
			"explicit.global_accuracy",
		);
		expect(matchMod(attack, line, WEAPON_LOCAL)?.id).toBe(
			"explicit.local_accuracy",
		);
	});

	it("prefers the exact spelling among stats that differ only in case", () => {
		const cased = buildStatIndex([
			["explicit", "explicit.lower", "Grants level # Affliction"],
			["explicit", "explicit.upper", "Grants Level # Affliction"],
		]);
		expect(
			matchMod(
				cased,
				{ kind: "explicit", text: "Grants Level 22 Affliction Skill" },
				NO_LOCAL,
			)?.id,
		).toBe("explicit.upper");
	});

	it("returns null for a line no stat matches", () => {
		expect(
			matchMod(
				small,
				{ kind: "explicit", text: "Nothing like this" },
				NO_LOCAL,
			),
		).toBeNull();
	});

	it("matches most mods on a real build", () => {
		const mods = pob.flatMap((i) => draftFor(i, index).filters);
		const matched = mods.filter((f) => f.id !== null).length;
		expect(matched / mods.length).toBeGreaterThan(0.9);
	});
});

describe("drafts and queries", () => {
	it.each([
		[100, 80, 80],
		[1, 80, 1],
		[0.2, 80, 0.1],
		[0.1, 80, null],
		[-18, 80, null],
		[null, 80, null],
		[50, 0, null],
	])("sets the minimum for %s at %i%% to %s", (value, percent, expected) => {
		expect(minFor(value, percent)).toBe(expected);
	});

	it("ticks a rare's explicit and crafted mods, not its implicits", () => {
		const gloves = pob.find((i) => i.slot === "Gloves");
		const draft = gloves ? draftFor(gloves, index) : null;
		expect(draft?.useBase).toBe(true);
		expect(draft?.useName).toBe(false);
		expect(draft?.filters.map((f) => [f.kind, f.enabled])).toEqual([
			["implicit", false],
			["implicit", false],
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

	it("searches a roll the site lists the other way round as a maximum", () => {
		const gloves = item({
			slot: "Gloves",
			mods: [{ kind: "explicit", text: "18% reduced Attribute Requirements" }],
		});
		const draft = draftFor(gloves, index);
		const [filter] = draft.filters;
		expect(filter).toMatchObject({ value: -18, min: 14, enabled: true });
		const [group] = queryFor(gloves, draft).query.stats ?? [];
		expect(group?.filters[0]?.value).toEqual({ max: -14 });
		const typed = {
			...draft,
			filters: draft.filters.map((f) => ({ ...f, min: -10 })),
		};
		expect(queryFor(gloves, typed).query.stats?.[0]?.filters[0]?.value).toEqual(
			{ max: -10 },
		);
	});

	it("leaves a reversed roll unticked when it has no minimum, as it would match either way round", () => {
		const gloves = item({
			slot: "Gloves",
			mods: [{ kind: "explicit", text: "18% reduced Attribute Requirements" }],
		});
		expect(draftFor(gloves, index, 0).filters[0]?.enabled).toBe(false);
	});

	it("searches accuracy on gloves as the global stat", () => {
		const gloves = pob.find((i) => i.slot === "Gloves");
		const accuracy = gloves
			? draftFor(gloves, index).filters.find((f) =>
					f.text.includes("Accuracy Rating"),
				)
			: undefined;
		expect(accuracy?.id).toBe("explicit.stat_803737631");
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

	it("lets a rare with five or more ticked stats miss two of them", () => {
		const rare = item({
			mods: [
				{ kind: "explicit", text: "+100 to maximum Life" },
				{ kind: "explicit", text: "+40% to Fire Resistance" },
				{ kind: "explicit", text: "+40% to Cold Resistance" },
				{ kind: "explicit", text: "+40% to Lightning Resistance" },
				{ kind: "explicit", text: "+30% to Chaos Resistance" },
				{ kind: "explicit", text: "+50 to Strength" },
			],
		});
		const group = queryFor(rare, draftFor(rare, index)).query.stats?.[0];
		expect(group?.filters.filter((f) => !f.disabled)).toHaveLength(6);
		expect(group).toMatchObject({ type: "count", value: { min: 4 } });
		const four = item({ mods: rare.mods.slice(0, 4) });
		expect(queryFor(four, draftFor(four, index)).query.stats?.[0]?.type).toBe(
			"and",
		);
	});

	it.each([
		["Jewel", "jewel"],
		["Belt Abyssal Socket 1", "jewel.abyss"],
		["Flask 2", "flask"],
		["Ring 1", undefined],
	])("searches a magic item in %s by its category", (slot, category) => {
		const magic = item({ slot, rarity: "Magic", baseType: null });
		expect(queryFor(magic, draftFor(magic, index)).query.filters).toEqual(
			category
				? { type_filters: { filters: { category: { option: category } } } }
				: undefined,
		);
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

describe("stats over two lines", () => {
	const index = buildStatIndex([
		[
			"explicit",
			"explicit.immunity",
			"Grants Immunity to Bleeding for # seconds if used while Bleeding\nGrants Immunity to Corrupted Blood for # seconds if used while affected by Corrupted Blood",
		],
		["explicit", "explicit.speed", "#% increased Movement Speed during Effect"],
		[
			"explicit",
			"explicit.mana_cost",
			"Non-Channelling Skills have +# to Total Mana Cost",
		],
	]);
	const flask: BuildItem = item({
		slot: "Flask 1",
		rarity: "Magic",
		name: "",
		baseType: null,
		local: { weapon: true, armour: true },
		mods: [
			{
				kind: "explicit",
				text: "Grants Immunity to Bleeding for 12 seconds if used while Bleeding",
			},
			{
				kind: "explicit",
				text: "Grants Immunity to Corrupted Blood for 12 seconds if used while affected by Corrupted Blood",
			},
			{ kind: "explicit", text: "11% increased Movement Speed during Effect" },
		],
	});

	it("joins two lines the trade site has as one stat", () => {
		expect(
			matchMods(index, flask.mods, flask.local).map(({ mod, match }) => [
				mod.text.split("\n").length,
				match?.id,
				match?.value,
			]),
		).toEqual([
			[2, "explicit.immunity", 12],
			[1, "explicit.speed", 11],
		]);
	});

	it("searches a magic flask in the flask category", () => {
		const query = queryFor(flask, draftFor(flask, index));
		expect(query.query.filters).toEqual({
			type_filters: { filters: { category: { option: "flask" } } },
		});
		expect(query.query.stats?.[0]?.filters.map((f) => f.id)).toEqual([
			"explicit.immunity",
			"explicit.speed",
		]);
	});

	it("matches one abyssal socket to the trade site's plural", () => {
		const sockets = buildStatIndex([
			["implicit", "implicit.abyss", "Has # Abyssal Sockets"],
		]);
		expect(
			matchMod(
				sockets,
				{ kind: "implicit", text: "Has 1 Abyssal Socket" },
				NO_LOCAL,
			),
		).toEqual({ id: "implicit.abyss", value: 1 });
	});

	it("matches a minus in the middle of a line to the trade site's plus", () => {
		expect(
			matchMod(
				index,
				{
					kind: "crafted",
					text: "Non-Channelling Skills have -8 to Total Mana Cost",
				},
				NO_LOCAL,
			),
		).toEqual({ id: "explicit.mana_cost", value: -8 });
	});
});
