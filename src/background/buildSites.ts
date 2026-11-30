import * as v from "valibot";
import { browser } from "wxt/browser";
import {
	compactStats,
	StatEntriesSchema,
	type StatEntry,
} from "../core/builds/stats";
import type { TradeStatsReply } from "../core/messages";

import { NINJA_SITE, POBB_SITE } from "../core/sites";

export { NINJA_SITE, POBB_SITE };
/** Where the PoE1 trade site's stat list lives; searches from build pages open there too. */
export const TRADE_DATA_ORIGIN = "https://www.pathofexile.com/*";
export const BUILD_ORIGINS = [NINJA_SITE, POBB_SITE, TRADE_DATA_ORIGIN];

const STATS_URL = "https://www.pathofexile.com/api/trade/data/stats";
const STATS_KEY = "tradeStats:poe1";
/** GGG adds stats with each league and patch; a day keeps up without asking more than once a session. */
const STATS_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 15_000;

const CachedStatsSchema = v.object({
	fetchedAt: v.number(),
	entries: StatEntriesSchema,
});

async function cachedStats(): Promise<v.InferOutput<
	typeof CachedStatsSchema
> | null> {
	const stored = await browser.storage.local.get(STATS_KEY);
	const parsed = v.safeParse(CachedStatsSchema, stored[STATS_KEY]);
	return parsed.success ? parsed.output : null;
}

async function fetchStats(): Promise<StatEntry[] | null> {
	try {
		const response = await fetch(STATS_URL, {
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		});
		if (!response.ok) return null;
		return compactStats(await response.json());
	} catch {
		return null;
	}
}

let pending: Promise<TradeStatsReply> | null = null;

/**
 * The stat list from storage while it is under a day old, otherwise fresh
 * from the trade site. A failed refresh falls back on the old copy, since a
 * day-old list still matches nearly every mod.
 */
export function tradeStats(
	now: () => number = Date.now,
): Promise<TradeStatsReply> {
	// Several build-page tabs opening at once share one download.
	pending ??= (async (): Promise<TradeStatsReply> => {
		const cached = await cachedStats();
		if (cached && now() - cached.fetchedAt < STATS_MAX_AGE_MS)
			return { status: "ok", entries: cached.entries };
		if (!(await browser.permissions.contains({ origins: [TRADE_DATA_ORIGIN] })))
			return cached
				? { status: "ok", entries: cached.entries }
				: { status: "no-access" };
		const entries = await fetchStats();
		if (entries) {
			await browser.storage.local.set({
				[STATS_KEY]: { fetchedAt: now(), entries },
			});
			return { status: "ok", entries };
		}
		return cached
			? { status: "ok", entries: cached.entries }
			: { status: "failed" };
	})().finally(() => {
		pending = null;
	});
	return pending;
}

const MAIN_SCRIPT_ID = "exile-ledger-build-main";
const UI_SCRIPT_ID = "exile-ledger-build-ui";

interface ScriptPlan {
	id: string;
	matches: string[];
	js: string[];
	world: "MAIN" | "ISOLATED";
}

/** The scripts the granted sites call for: poe.ninja needs its response tap as well as the panel. */
export function plannedScripts(ninja: boolean, pobb: boolean): ScriptPlan[] {
	const uiMatches = [
		...(ninja ? [NINJA_SITE] : []),
		...(pobb ? [POBB_SITE] : []),
	];
	return [
		...(ninja
			? [
					{
						id: MAIN_SCRIPT_ID,
						matches: [NINJA_SITE],
						js: ["content-scripts/build-main.js"],
						world: "MAIN" as const,
					},
				]
			: []),
		...(uiMatches.length > 0
			? [
					{
						id: UI_SCRIPT_ID,
						matches: uiMatches,
						js: ["content-scripts/build.js"],
						world: "ISOLATED" as const,
					},
				]
			: []),
	];
}

/** Compares everything a registration carries, so a changed file or world in an update re-registers. */
function sameScripts(
	registered: readonly ScriptPlan[],
	planned: readonly ScriptPlan[],
): boolean {
	const key = (s: ScriptPlan) =>
		[s.id, s.world, [...s.matches].sort().join(","), s.js.join(",")].join(":");
	const have = registered.map(key).sort();
	const want = planned.map(key).sort();
	return have.join("|") === want.join("|");
}

let syncing: Promise<void> = Promise.resolve();

/**
 * Registers the build-site scripts while the setting is on, for whichever of
 * poe.ninja and pobb.in the user has allowed. They are registered at runtime
 * rather than listed in the manifest, because a manifest entry would ask for
 * both sites at install for everyone. The setting is checked here and not
 * only in the page, since poe.ninja access is also granted for equivalent
 * prices and those users should get no scripts on poe.ninja at all.
 */
export function syncBuildScripts(
	enabled: () => Promise<boolean>,
): Promise<void> {
	syncing = syncing
		.then(async () => {
			const [on, ninja, pobb] = await Promise.all([
				enabled(),
				browser.permissions.contains({ origins: [NINJA_SITE] }),
				browser.permissions.contains({ origins: [POBB_SITE] }),
			]);
			const planned = on ? plannedScripts(ninja, pobb) : [];
			const ours = (
				await browser.scripting.getRegisteredContentScripts({
					ids: [MAIN_SCRIPT_ID, UI_SCRIPT_ID],
				})
			).map(
				(s): ScriptPlan => ({
					id: s.id,
					matches: s.matches ?? [],
					js: s.js ?? [],
					world: s.world === "MAIN" ? "MAIN" : "ISOLATED",
				}),
			);
			if (sameScripts(ours, planned)) return;
			if (ours.length > 0)
				await browser.scripting.unregisterContentScripts({
					ids: ours.map((s) => s.id),
				});
			if (planned.length === 0) return;
			await browser.scripting.registerContentScripts(
				planned.map((s) => ({
					...s,
					// The tap must patch fetch before poe.ninja asks for the
					// character, and the panel must be listening when it reports it.
					runAt: "document_start" as const,
					persistAcrossSessions: true,
				})),
			);
		})
		.catch((error: unknown) => {
			// Logged, not thrown: the next permission or setting change tries again.
			console.warn("Exile Ledger: build-site scripts not registered", error);
		});
	return syncing;
}
