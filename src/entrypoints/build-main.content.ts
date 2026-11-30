import { defineContentScript } from "wxt/utils/define-content-script";
import { BUILD_MESSAGE_SOURCE, installNinjaTap } from "../builds/ninjaTap";

// Registered by the background once poe.ninja access is granted; see
// background/buildSites.ts.
export default defineContentScript({
	registration: "runtime",
	world: "MAIN",
	main() {
		installNinjaTap(window, (url, body) => {
			window.postMessage(
				{ source: BUILD_MESSAGE_SOURCE, url, body },
				location.origin,
			);
		});
	},
});
