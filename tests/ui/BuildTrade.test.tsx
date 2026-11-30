import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render } from "preact";
import { act } from "preact/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { parseNinjaCharacter } from "../../src/core/builds/ninja";
import { compactStats } from "../../src/core/builds/stats";
import type { TradeStatsReply } from "../../src/core/messages";
import {
	createMemorySettings,
	DEFAULT_SETTINGS,
} from "../../src/core/settings";
import { createMemorySource } from "../../src/core/source";
import { type BuildState, BuildTrade } from "../../src/ui/builds/BuildTrade";

const fixture = (name: string) =>
	JSON.parse(
		readFileSync(join(process.cwd(), "tests/fixtures/builds", name), "utf8"),
	);

const character = parseNinjaCharacter(fixture("ninja-character.json"));
const entries = compactStats(fixture("stats-poe1.json")) ?? [];

async function mount({
	reply = { status: "ok", entries },
	buildTrade = true,
}: {
	reply?: TradeStatsReply;
	buildTrade?: boolean;
} = {}) {
	const opened: string[] = [];
	const root = document.createElement("div");
	document.body.append(root);
	const build = createMemorySource<BuildState | null>(
		character ? { items: character.items, league: character.league } : null,
	);
	await act(async () => {
		render(
			<BuildTrade
				build={build}
				stats={async () => reply}
				settings={createMemorySettings({ buildTrade })}
				initialSettings={{ ...DEFAULT_SETTINGS, buildTrade }}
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

	it("stays hidden while the setting is off", async () => {
		const { root } = await mount({ buildTrade: false });
		expect(root.textContent).toBe("");
	});

	it("lists the build's items and searches the picked one in the build's league", async () => {
		const { root, opened } = await mount();
		await openPanel(root);
		await act(async () => button(root, "Corpse Ward")?.click());
		const life = [...root.querySelectorAll("li")].find((li) =>
			li.textContent?.includes("+123 to maximum Life"),
		);
		expect(
			life?.querySelector<HTMLInputElement>("input[type=number]")?.value,
		).toBe("98");
		await act(async () => button(root, "Search on trade site")?.click());
		expect(opened).toHaveLength(1);
		const url = new URL(opened[0] ?? "");
		expect(url.pathname).toBe("/trade/search/Covens");
		expect(JSON.parse(url.searchParams.get("q") ?? "{}").query.type).toBe(
			"Deicide Mask",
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
					build={createMemorySource<BuildState | null>(
						character ? { items: character.items, league: "Covens" } : null,
					)}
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
		expect(button(root, "Corpse Ward")).toBeDefined();
	});

	it("goes back to the list when the page loads another character", async () => {
		const { root, build } = await mount();
		await openPanel(root);
		await act(async () => button(root, "Corpse Ward")?.click());
		await act(async () => {
			build.update(() => ({
				items: character?.items.slice(0, 1) ?? [],
				league: "Standard",
			}));
		});
		expect(button(root, "Search on trade site")).toBeUndefined();
		expect(button(root, "Kaom's Sign")).toBeDefined();
	});
});
