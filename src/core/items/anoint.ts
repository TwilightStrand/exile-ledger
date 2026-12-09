import type { ResultMod } from "../tradeApi";
import { ANOINT_OILS, type Oil } from "./anointOils";

/** The trade site's PoE1 "Allocates X" stat; the option after the bar is X's passive node id. */
const ANOINT_STAT = /^enchant\.stat_2954116742\|(\d+)$/;

export interface Anoint {
	statId: string;
	oils: readonly [Oil, Oil, Oil];
}

/** The item's anoint and the oils that make it, or null when it has none the tree knows. */
export function anointOf(mods: readonly ResultMod[]): Anoint | null {
	for (const mod of mods) {
		if (mod.kind !== "enchant") continue;
		for (const statId of mod.statIds) {
			const node = ANOINT_STAT.exec(statId)?.[1];
			const oils = node ? ANOINT_OILS[node] : undefined;
			if (oils) return { statId, oils };
		}
	}
	return null;
}
