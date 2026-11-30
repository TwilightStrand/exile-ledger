import * as v from "valibot";
import { StatEntriesSchema } from "./builds/stats";
import { WatcherOpSchema } from "./watcherOps";

/** Content script to background: rates for one game and league. */
export const RatesRequestSchema = v.object({
	type: v.literal("exile-ledger:rates"),
	game: v.picklist(["poe1", "poe2"]),
	league: v.string(),
});
export type RatesRequest = v.InferOutput<typeof RatesRequestSchema>;

/**
 * Extension page or content script to background: a library edited from the
 * stored copy. The background merges it into the latest copy, one write at a
 * time, so edits made at the same moment in different tabs all survive.
 */
export const LibraryWriteSchema = v.object({
	type: v.literal("exile-ledger:library-write"),
	library: v.unknown(),
});

/**
 * storage.local key the background bumps when the user grants poe.ninja
 * access. Content scripts cannot see permission events, and a grant does not
 * always change the synced setting, so this is how open tabs learn to retry.
 */
export const PRICING_ACCESS_KEY = "pricingAccessAt";

/**
 * storage.local key holding whether the background may call the trade site
 * of every stored watcher; false while any of them waits for access. Content
 * scripts have no permissions API, so the panel reads this to say when
 * watchers are waiting for access.
 */
export const TRADE_ACCESS_KEY = "tradeAccess";

/** Content script to background: open the settings page, which content scripts cannot do. */
export const OpenSettingsSchema = v.object({
	type: v.literal("exile-ledger:open-settings"),
});

/**
 * Extension page or content script to background: changes to the stored
 * watchers. The background is the only writer of the watcher list and
 * applies these one batch at a time, in turn with its own end-of-pass
 * writes, so no write is lost to another made at the same moment. Replies
 * true once stored.
 */
export const WatcherWriteSchema = v.object({
	type: v.literal("exile-ledger:watchers-write"),
	ops: v.array(WatcherOpSchema),
});
export type WatcherWrite = v.InferOutput<typeof WatcherWriteSchema>;

/**
 * Content script to background: the trade site's stat list, which content
 * scripts on poe.ninja and pobb.in cannot fetch themselves (pathofexile.com
 * sends no CORS headers). Replies with a TradeStatsReply.
 */
export const TradeStatsRequestSchema = v.object({
	type: v.literal("exile-ledger:trade-stats"),
});

export const TradeStatsReplySchema = v.variant("status", [
	v.object({ status: v.literal("ok"), entries: StatEntriesSchema }),
	v.object({ status: v.literal("no-access") }),
	v.object({ status: v.literal("failed") }),
]);
export type TradeStatsReply = v.InferOutput<typeof TradeStatsReplySchema>;
