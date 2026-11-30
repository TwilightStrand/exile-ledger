import "../../styles/tailwind.css";
import { render } from "preact";
import * as v from "valibot";
import { browser } from "wxt/browser";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";
import { defineContentScript } from "wxt/utils/define-content-script";
import { BUILD_MESSAGE_SOURCE } from "../../builds/ninjaTap";
import {
	isNinjaCharacterUrl,
	parseNinjaCharacter,
} from "../../core/builds/ninja";
import {
	decodePobCode,
	parsePobBuild,
	pobbBuildId,
} from "../../core/builds/pob";
import {
	type TradeStatsReply,
	TradeStatsReplySchema,
} from "../../core/messages";
import { createMemorySource } from "../../core/source";
import { browserHistory } from "../../storage/historyStore";
import { browserSettings } from "../../storage/settingsStore";
import { type BuildState, BuildTrade } from "../../ui/builds/BuildTrade";
import { SettingsMessages } from "../../ui/i18n";

/** Both sites are single-page apps; a location check this often costs nothing and needs no page hooks. */
const LOCATION_POLL_MS = 1000;

const TapMessageSchema = v.object({
	source: v.literal(BUILD_MESSAGE_SOURCE),
	url: v.string(),
	body: v.string(),
});

function domReady(doc: Document): Promise<void> {
	if (doc.readyState !== "loading") return Promise.resolve();
	return new Promise((resolve) =>
		doc.addEventListener("DOMContentLoaded", () => resolve(), { once: true }),
	);
}

/** "/poe1/builds/covens/character/{account}/{name}" as "account/name". */
function ninjaCharacterKey(pathname: string): string | null {
	const match = /\/character\/([^/]+)\/([^/]+)\/?$/.exec(pathname);
	if (!match?.[1] || !match[2]) return null;
	try {
		return `${decodeURIComponent(match[1])}/${decodeURIComponent(match[2])}`;
	} catch {
		return null;
	}
}

function keyFromApiUrl(url: string): string | null {
	try {
		const params = new URL(url).searchParams;
		const account = params.get("account");
		const name = params.get("name");
		return account && name ? `${account}/${name}` : null;
	} catch {
		return null;
	}
}

function watchLocation(onChange: () => void): () => void {
	let last = location.href;
	const timer = setInterval(() => {
		if (location.href === last) return;
		last = location.href;
		onChange();
	}, LOCATION_POLL_MS);
	return () => clearInterval(timer);
}

/** The league of the user's latest PoE1 search; Path of Building codes carry none. */
async function lastTradeLeague(): Promise<string> {
	const history = await browserHistory.load();
	return history.find((entry) => entry.game === "poe1")?.league ?? "Standard";
}

async function requestStats(): Promise<TradeStatsReply> {
	const reply = await browser.runtime.sendMessage({
		type: "exile-ledger:trade-stats",
	});
	const parsed = v.safeParse(TradeStatsReplySchema, reply);
	return parsed.success ? parsed.output : { status: "failed" };
}

// Registered by the background once poe.ninja or pobb.in access is granted;
// see background/buildSites.ts.
export default defineContentScript({
	registration: "runtime",
	cssInjectionMode: "ui",
	async main(ctx) {
		const build = createMemorySource<BuildState | null>(null);
		const stops: (() => void)[] = [];
		ctx.onInvalidated(() => {
			for (const stop of stops) stop();
		});

		// Listening starts before the settings read, so a character poe.ninja
		// loads in the meantime is not missed.
		if (location.hostname === "poe.ninja") {
			// The page may load several characters in one visit; going back to
			// one it already has does not fetch it again.
			const seen = new Map<string, BuildState>();
			let shown: BuildState | null = null;
			// Only a different character replaces the list, so a query-string
			// change or a repeat response keeps the user's edits.
			const showCurrent = () => {
				const key = ninjaCharacterKey(location.pathname);
				const next = key ? (seen.get(key) ?? null) : null;
				if (next === shown) return;
				shown = next;
				build.update(() => next);
			};
			const onMessage = (event: MessageEvent) => {
				if (event.source !== window || event.origin !== location.origin) return;
				const message = v.safeParse(TapMessageSchema, event.data);
				if (!message.success || !isNinjaCharacterUrl(message.output.url))
					return;
				const key = keyFromApiUrl(message.output.url);
				let body: unknown;
				try {
					body = JSON.parse(message.output.body);
				} catch {
					return;
				}
				const character = parseNinjaCharacter(body);
				if (!key || !character || seen.has(key)) return;
				seen.set(key, character);
				showCurrent();
			};
			window.addEventListener("message", onMessage);
			stops.push(() => window.removeEventListener("message", onMessage));
			stops.push(watchLocation(showCurrent));
		}

		// The background registers this script only while the setting is on;
		// this covers a page that loaded just before it was turned off.
		const prefs = await browserSettings.load();
		if (!prefs.buildTrade) {
			for (const stop of stops) stop();
			return;
		}

		if (location.hostname !== "poe.ninja") {
			let loaded: string | null = null;
			const loadBuild = async () => {
				const id = pobbBuildId(location.pathname);
				if (id === loaded) return;
				loaded = id;
				if (!id) {
					build.update(() => null);
					return;
				}
				try {
					const response = await fetch(`/${id}/raw`);
					const xml = response.ok
						? await decodePobCode(await response.text())
						: null;
					const items = xml ? parsePobBuild(xml) : [];
					const league = await lastTradeLeague();
					// The user may have moved on while the code loaded.
					if (pobbBuildId(location.pathname) === id)
						build.update(() => ({ items, league }));
				} catch {
					if (pobbBuildId(location.pathname) === id) build.update(() => null);
				}
			};
			loadBuild();
			stops.push(watchLocation(loadBuild));
		}

		await domReady(document);
		const ui = await createShadowRootUi(ctx, {
			name: "exile-ledger-build",
			position: "overlay",
			anchor: "body",
			onMount(container) {
				render(
					<SettingsMessages settings={browserSettings} initial={prefs.language}>
						<BuildTrade
							build={build}
							stats={requestStats}
							settings={browserSettings}
							initialSettings={prefs}
							onOpenUrl={(url) => {
								window.open(url, "_blank", "noopener");
							}}
							onOpenSettings={() => {
								browser.runtime
									.sendMessage({ type: "exile-ledger:open-settings" })
									.catch(() => {});
							}}
						/>
					</SettingsMessages>,
					container,
				);
				return container;
			},
			onRemove(container) {
				if (container) render(null, container);
			},
		});
		ui.mount();
	},
});
