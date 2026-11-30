/**
 * Runs in poe.ninja's MAIN world, so it stays small and dependency-free: it
 * only copies the character response the page loads out to the extension.
 * The character API's path carries a hash that changes with each poe.ninja
 * deploy, so reading the page's own request is steadier than calling it.
 * Whatever it posts is parsed again on the extension side, as any page
 * script can post a message that looks like ours.
 */
export const BUILD_MESSAGE_SOURCE = "exile-ledger:build-capture";

const CHARACTER_PATH = /^\/api\/.*\/characters\/poe1\/.*\/character$/;

function isCharacterCall(base: string, input: string | URL): string | null {
	try {
		const url = new URL(input, base);
		return url.hostname === "poe.ninja" && CHARACTER_PATH.test(url.pathname)
			? url.toString()
			: null;
	} catch {
		return null;
	}
}

interface TapTarget {
	location: { href: string };
	fetch: typeof fetch;
	XMLHttpRequest: { prototype: object };
}

interface XhrLike {
	status: number;
	responseType: string;
	response: unknown;
	responseText: string;
	open(method: string, url: string | URL, ...rest: never[]): void;
	addEventListener(type: "load", listener: () => void): void;
}

function isXhrLike(value: object): value is XhrLike {
	return "open" in value && "addEventListener" in value;
}

export function installNinjaTap(
	win: TapTarget,
	report: (url: string, body: string) => void,
): void {
	const originalFetch = win.fetch;
	win.fetch = async (input, init) => {
		const raw =
			typeof input === "string" || input instanceof URL ? input : input.url;
		const url = isCharacterCall(win.location.href, raw);
		const response = await originalFetch.call(win, input, init);
		if (url && response.ok)
			response
				.clone()
				.text()
				.then((body) => report(url, body))
				.catch(() => {});
		return response;
	};

	const proto = win.XMLHttpRequest.prototype;
	if (!isXhrLike(proto)) return;
	const originalOpen = proto.open;
	proto.open = function (this: XhrLike, method, input, ...rest) {
		const url = isCharacterCall(win.location.href, input);
		if (url)
			this.addEventListener("load", () => {
				if (this.status < 200 || this.status >= 300) return;
				try {
					const body =
						this.responseType === "json"
							? JSON.stringify(this.response)
							: this.responseType === "" || this.responseType === "text"
								? this.responseText
								: null;
					if (body !== null) report(url, body);
				} catch {
					// A body we cannot read is skipped; the page's own handling is untouched.
				}
			});
		originalOpen.call(this, method, input, ...rest);
	};
}
