import * as v from "valibot";
import type { Game } from "./tradeUrl";

/** Per-machine view state; never synced, so collapsing a folder at work leaves home alone. */
export interface UiState {
	collapsed: string[];
	/** The panel itself, remembered so a reload does not reopen what the user closed. */
	panelOpen: boolean;
	/** The league last open for each game, so the other game's bookmarks open somewhere current. */
	leagues: Partial<Record<Game, string | undefined>>;
	/** The sync problem the user dismissed; cleared once sync recovers so a recurrence shows. */
	syncDismissed: string | null;
}

export const DEFAULT_UI_STATE: UiState = {
	collapsed: [],
	panelOpen: true,
	leagues: {},
	syncDismissed: null,
};

const UiStateSchema = v.fallback(
	v.object({
		collapsed: v.fallback(v.array(v.string()), []),
		panelOpen: v.fallback(v.boolean(), true),
		leagues: v.fallback(
			v.object({
				poe1: v.optional(v.string()),
				poe2: v.optional(v.string()),
			}),
			{},
		),
		syncDismissed: v.fallback(v.nullable(v.string()), null),
	}),
	DEFAULT_UI_STATE,
);

export function parseUiState(raw: unknown): UiState {
	return v.parse(UiStateSchema, raw ?? {});
}

export function setCollapsed(
	state: UiState,
	id: string,
	collapsed: boolean,
): UiState {
	const rest = state.collapsed.filter((c) => c !== id);
	return { ...state, collapsed: collapsed ? [...rest, id] : rest };
}
