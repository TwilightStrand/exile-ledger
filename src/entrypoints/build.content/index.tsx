import "../../styles/tailwind.css";
import { render } from "preact";
import * as v from "valibot";
import { browser } from "wxt/browser";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";
import { defineContentScript } from "wxt/utils/define-content-script";
import {
	decodePobCode,
	parsePobBuild,
	pobbBuildPath,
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

/** pobb.in is a single-page app; a location check this often costs nothing and needs no page hooks. */
const LOCATION_POLL_MS = 1000;

function domReady(doc: Document): Promise<void> {
	if (doc.readyState !== "loading") return Promise.resolve();
	return new Promise((resolve) =>
		doc.addEventListener("DOMContentLoaded", () => resolve(), { once: true }),
	);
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

// Registered by the background once pobb.in access is granted;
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

		// The background registers this script only while the setting is on;
		// this covers a page that loaded just before it was turned off.
		const prefs = await browserSettings.load();
		if (!prefs.buildTrade) return;

		let loaded: string | null = null;
		const loadBuild = async () => {
			const id = pobbBuildPath(location.pathname);
			if (id === loaded) return;
			loaded = id;
			if (!id) {
				build.update(() => null);
				return;
			}
			try {
				const response = await fetch(new URL(`/${id}/raw`, location.origin));
				const xml = response.ok
					? await decodePobCode(await response.text())
					: null;
				// Left unread, so the next change of address tries again; a
				// build opened since keeps its own mark.
				if (!xml && loaded === id) loaded = null;
				const items = xml ? parsePobBuild(xml) : [];
				const league = await lastTradeLeague();
				// The user may have moved on while the code loaded.
				if (pobbBuildPath(location.pathname) === id)
					build.update(() => ({ items, league }));
			} catch {
				if (loaded === id) loaded = null;
				if (pobbBuildPath(location.pathname) === id) build.update(() => null);
			}
		};
		loadBuild();
		stops.push(watchLocation(loadBuild));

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
