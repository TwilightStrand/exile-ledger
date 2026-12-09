import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render } from "preact";
import { act } from "preact/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { type BuildItem, NO_LOCAL } from "../../src/core/builds/buildItem";
import { decodePobCode, parsePobBuild } from "../../src/core/builds/pob";
import { compactStats } from "../../src/core/builds/stats";
import type { TradeStatsReply } from "../../src/core/messages";
import {
	createMemorySettings,
	DEFAULT_SETTINGS,
} from "../../src/core/settings";
import { createMemorySource } from "../../src/core/source";
import { type BuildState, BuildTrade } from "../../src/ui/builds/BuildTrade";

const fixture = (name: string) =>
	readFileSync(join(process.cwd(), "tests/fixtures/builds", name), "utf8");

const items = parsePobBuild(
	(await decodePobCode(fixture("pobb-uAAxQhuzsKah.txt"))) ?? "",
);
const entries = compactStats(JSON.parse(fixture("stats-poe1.json"))) ?? [];

async function mount({
	reply = { status: "ok", entries },
	buildTrade = true,
	anointOils = true,
	buildItems = items,
}: {
	reply?: TradeStatsReply;
	buildTrade?: boolean;
	anointOils?: boolean;
	buildItems?: BuildItem[];
} = {}) {
	const opened: string[] = [];
	const root = document.createElement("div");
	document.body.append(root);
	const build = createMemorySource<BuildState | null>({
		items: buildItems,
		league: "Covens",
	});
	await act(async () => {
		render(
			<BuildTrade
				build={build}
				stats={async () => reply}
				settings={createMemorySettings({ buildTrade, anointOils })}
				initialSettings={{ ...DEFAULT_SETTINGS, buildTrade, anointOils }}
				onOpenUrl={(url) => opened.push(url)}
				onOpenSettings={() => {}}
			/>,
			root,
		);
	});
	return { root, opened, build };
}

const button = (root: HTMLElement, text: string) =>
	[...root.querySelectorAll("button")].find((b) =>
		b.textContent?.includes(text),
	);

/** Opens the panel and lets the stat list arrive, which happens after the first render. */
async function openPanel(root: HTMLElement) {
	await act(async () => button(root, "Trade items")?.click());
	await act(async () => {});
}

describe("BuildTrade", () => {
	beforeEach(() => {
		document.body.innerHTML = "";
	});

	const anointed: BuildItem = {
		slot: "Amulet",
		rarity: "Rare",
		name: "Doom Charm",
		baseType: "Onyx Amulet",
		mods: [
			{ kind: "enchant", text: "Allocates Disciple of the Unyielding" },
			{ kind: "explicit", text: "+125 to maximum Life" },
		],
		links: 0,
		corrupted: false,
		local: NO_LOCAL,
	};

	it("names the oils under an anoint, unless anoint oils are turned off", async () => {
		const { root } = await mount({ buildItems: [anointed] });
		await openPanel(root);
		await act(async () => button(root, "Doom Charm")?.click());
		const rows = [...root.querySelectorAll("li")];
		const anoint = rows.find((li) => li.textContent?.includes("Allocates"));
		const life = rows.find((li) => li.textContent?.includes("maximum Life"));
		expect(anoint?.textContent).toContain("Oils: Violet, Crimson, Opalescent");
		expect(life?.textContent).not.toContain("Oils:");
		document.body.innerHTML = "";
		const off = await mount({ buildItems: [anointed], anointOils: false });
		await openPanel(off.root);
		await act(async () => button(off.root, "Doom Charm")?.click());
		expect(off.root.textContent).toContain("Disciple of the Unyielding");
		expect(off.root.textContent).not.toContain("Oils:");
	});

	it("stays hidden while the setting is off", async () => {
		const { root } = await mount({ buildTrade: false });
		expect(root.textContent).toBe("");
	});

	it("lists the build's items and searches the picked one in the build's league", async () => {
		const { root, opened } = await mount();
		await openPanel(root);
		await act(async () => button(root, "Royal Burgonet")?.click());
		const life = [...root.querySelectorAll("li")].find((li) =>
			li.textContent?.includes("+125 to maximum Life"),
		);
		expect(
			life?.querySelector<HTMLInputElement>("input[type=number]")?.value,
		).toBe("100");
		await act(async () => button(root, "Search on trade site")?.click());
		expect(opened).toHaveLength(1);
		const url = new URL(opened[0] ?? "");
		expect(url.pathname).toBe("/trade/search/Covens");
		expect(JSON.parse(url.searchParams.get("q") ?? "{}").query.type).toBe(
			"Royal Burgonet",
		);
	});

	it("points to settings when the trade site is not allowed", async () => {
		const { root } = await mount({ reply: { status: "no-access" } });
		await openPanel(root);
		expect(root.textContent).toContain("needs access to pathofexile.com");
		expect(button(root, "Open settings")).toBeDefined();
	});

	it("asks again on reopening after access was missing", async () => {
		let reply: TradeStatsReply = { status: "no-access" };
		const root = document.createElement("div");
		document.body.append(root);
		await act(async () => {
			render(
				<BuildTrade
					build={createMemorySource<BuildState | null>({
						items,
						league: "Covens",
					})}
					stats={async () => reply}
					settings={createMemorySettings({ buildTrade: true })}
					initialSettings={{ ...DEFAULT_SETTINGS, buildTrade: true }}
					onOpenUrl={() => {}}
					onOpenSettings={() => {}}
				/>,
				root,
			);
		});
		// The build source resolves after the first render.
		await act(async () => {});
		await openPanel(root);
		expect(root.textContent).toContain("needs access");
		reply = { status: "ok", entries };
		await act(async () => button(root, "Trade items")?.click());
		await openPanel(root);
		expect(button(root, "Royal Burgonet")).toBeDefined();
	});

	it("goes back to the list when the page loads another build", async () => {
		const { root, build } = await mount();
		await openPanel(root);
		await act(async () => button(root, "Royal Burgonet")?.click());
		await act(async () => {
			build.update(() => ({
				items: items.slice(0, 1),
				league: "Standard",
			}));
		});
		expect(button(root, "Search on trade site")).toBeUndefined();
		expect(button(root, "The Yielding Mortality")).toBeDefined();
	});
});
