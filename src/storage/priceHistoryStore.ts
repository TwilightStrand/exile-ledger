import { parsePriceHistory } from "../core/priceHistory";
import { localSource, queuedSource } from "./localSource";

// Local only: prices are per machine and would crowd storage.sync's quota.
export const browserPriceHistory = queuedSource(
	localSource("local:priceHistory", parsePriceHistory),
);
