import type { ItemIcon } from "../core/itemIcon";
import type { FolderIcon } from "../core/model";
import type { PriceSummary } from "../core/priceHistory";
import type { TradeQuery } from "../core/query";
import type { Game } from "../core/tradeUrl";

/** What the panel shows; the stores in later tasks map their records onto these. */
export interface BookmarkView {
	kind: "bookmark";
	id: string;
	title: string;
	/** The title split into item and mods, when it is still the generated name. */
	titleParts: { lead: string; rest: string } | null;
	itemIcon: ItemIcon | null;
	game: Game;
	league: string;
	live: boolean;
	done: boolean;
	/** Has a stored query, so a search watcher can re-run it. */
	watchable: boolean;
	query: TradeQuery | null;
	href: string;
	/** The cheapest listing over past visits; null until one was seen. */
	price: PriceSummary | null;
}

export interface FolderView {
	kind: "folder";
	id: string;
	name: string;
	/** 1 at the root; new subfolders are offered only below MAX_DEPTH. */
	depth: number;
	icon: FolderIcon;
	children: TreeNodeView[];
}

export interface ArchivedFolderView {
	id: string;
	name: string;
	bookmarks: number;
}

export type TreeNodeView = FolderView | BookmarkView;

export interface HistoryEntryView {
	id: string;
	title: string;
	game: Game;
	league: string;
	at: number;
	href: string;
	total: number | null;
	/** Already bookmarked, so the save action is not offered. */
	saved: boolean;
}

export function countBookmarks(nodes: TreeNodeView[]): number {
	return nodes.reduce(
		(sum, node) =>
			sum + (node.kind === "bookmark" ? 1 : countBookmarks(node.children)),
		0,
	);
}
