import { composeTitle, siteTitleOf, type TitleParts } from "../core/pageTitle";

/**
 * Another extension can pin the tab title and put it back each time we change
 * it. Both sides react inside the same microtask cascade, so the page never
 * gets to run again and the tab hangs.
 * More re-applies than this within one task means we are in such a fight; we
 * stop until what we want to show changes.
 */
const MAX_REAPPLIES = 3;

/**
 * Keeps our segment in the tab title. The site rewrites the title (whisper
 * counts, language), so a MutationObserver re-applies ours on top of whatever
 * the site set, keeping its count.
 */
export function createTitleKeeper(doc: Document) {
	let siteTitle = doc.title;
	let lastSet: string | null = null;
	let wanted: Omit<TitleParts, "siteTitle"> = { segment: null, live: false };
	let reapplies = 0;
	let resetQueued = false;
	let yielded = false;

	const apply = (): boolean => {
		siteTitle = siteTitleOf(doc.title, lastSet, siteTitle);
		const next = composeTitle(doc.title, { siteTitle, ...wanted });
		if (doc.title === next) return false;
		lastSet = next;
		doc.title = next;
		return true;
	};

	const onTitleChange = () => {
		if (yielded || !apply()) return;
		reapplies++;
		if (reapplies > MAX_REAPPLIES) {
			yielded = true;
			return;
		}
		if (!resetQueued) {
			resetQueued = true;
			setTimeout(() => {
				reapplies = 0;
				resetQueued = false;
			}, 0);
		}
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
			yielded = false;
			reapplies = 0;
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
