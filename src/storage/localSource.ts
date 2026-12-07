import { storage } from "wxt/utils/storage";
import type { Source } from "../core/source";

/** A storage.local key read through a parser, so stored data is validated on every load. */
export function localSource<T>(
	key: `local:${string}`,
	parse: (raw: unknown) => T,
): Source<T> {
	const item = storage.defineItem<unknown>(key);
	return {
		load: async () => parse(await item.getValue()),
		update: async (change) => {
			const next = change(parse(await item.getValue()));
			await item.setValue(next);
			return next;
		},
		watch: (onChange) => item.watch((value) => onChange(parse(value))),
	};
}

/**
 * Runs a source's updates one after another. Each update is a read then a
 * write, so two in flight in one page would let the later one drop the
 * earlier one's change.
 */
export function queuedSource<T>(source: Source<T>): Source<T> {
	let queue: Promise<unknown> = Promise.resolve();
	return {
		...source,
		update: (change) => {
			const run = queue.then(() => source.update(change));
			queue = run.catch(() => {});
			return run;
		},
	};
}
