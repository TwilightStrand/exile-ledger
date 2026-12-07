import { parseHistory } from "../core/history";
import { localSource, queuedSource } from "./localSource";

// Local only: history is per machine and too large for storage.sync. Queued
// because a search is recorded and then named in a second, later write.
export const browserHistory = queuedSource(
	localSource("local:history", parseHistory),
);
