import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { FilterLabelsByGame } from "../core/filterLabels";
import type { StatLabelsByGame } from "../core/searchNames";
import type { Game } from "../core/tradeUrl";

export interface SiteLabels {
	stats: StatLabelsByGame;
	filters: FilterLabelsByGame;
	/**
	 * Asks for a game's filter list, and its stat list too when `stats` is
	 * set (it is about 2 MB); they arrive through the fields above.
	 */
	load: (game: Game, stats: boolean) => void;
}

const NO_LABELS: SiteLabels = { stats: {}, filters: {}, load: () => {} };

export const SiteLabelsContext = createContext<SiteLabels>(NO_LABELS);

export function useSiteLabels(): SiteLabels {
	return useContext(SiteLabelsContext);
}
