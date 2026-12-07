import { composeTitle, siteTitleOf, type TitleParts } from "../core/pageTitle";

/**
 * Another extension can pin the tab title and put the same title back each
 * time we change it. Both sides react inside the same microtask cascade, so
 * the page never gets to run again and the tab hangs. When the same foreign
 * title replaces ours more than this many times in a row, quickly, we step
 * aside until another title shows up, the same one returns after a pause, or
 * our segment changes. Pins seen in the wild hold one fixed title, which is
 * what this detects.
 */
const MAX_REVERTS = 3;
/**
 * A fight takes microseconds per round. The site's own rewrites come from
 * separate network messages, so they rarely chain up inside this window, and
 * a false yield ends with the site's next write. Timestamps rather than a
 * reset timer, because background tabs delay timers by up to a second.
 */
const FIGHT_WINDOW_MS = 100;

/**
 * Keeps our segment in the tab title. The site rewrites the title (whisper
 * counts, language), so a MutationObserver re-applies ours on top of whatever
 * the site set, keeping its count.
 */
export function createTitleKeeper(doc: Document) {
	let siteTitle = doc.title;
	let lastSet: string | null = null;
	let wanted: Omit<TitleParts, "siteTitle"> = { segment: null, live: false };
	// The foreign title that last replaced ours, how often in a row, and when.
	let rival: string | null = null;
	let reverts = 0;
	let lastRevertAt = 0;
	let yielded = false;

	const resetFight = () => {
		rival = null;
		reverts = 0;
		yielded = false;
	};

	const apply = () => {
		siteTitle = siteTitleOf(doc.title, lastSet, siteTitle);
		const next = composeTitle(doc.title, { siteTitle, ...wanted });
		if (doc.title !== next) {
			lastSet = next;
			doc.title = next;
		}
	};

	const onTitleChange = () => {
		const current = doc.title;
		if (current === lastSet) return;
		const now = performance.now();
		if (yielded) {
			if (current === rival && now - lastRevertAt <= FIGHT_WINDOW_MS) return;
			resetFight();
		}
		if (current === rival && now - lastRevertAt <= FIGHT_WINDOW_MS) reverts++;
		else {
			rival = current;
			reverts = 1;
		}
		lastRevertAt = now;
		if (reverts > MAX_REVERTS) {
			yielded = true;
			return;
		}
		apply();
	};

	const titleEl = doc.querySelector("title");
	const observer = new MutationObserver(onTitleChange);
	if (titleEl)
		observer.observe(titleEl, {
			childList: true,
			characterData: true,
			subtree: true,
		});

	return {
		set(parts: Omit<TitleParts, "siteTitle">) {
			const same =
				parts.segment === wanted.segment && parts.live === wanted.live;
			if (yielded && same) return;
			resetFight();
			wanted = parts;
			apply();
		},
		stop() {
			observer.disconnect();
			wanted = { segment: null, live: false };
			apply();
		},
	};
}
