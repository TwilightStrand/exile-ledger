import { useState } from "preact/hooks";
import type { SyncStatus } from "../core/syncEngine";
import { useMessages } from "./i18n";
import { syncStatusText } from "./syncStatusText";

/** Sync that is off, working or briefly waiting needs nothing from the user. */
const NEEDS_ATTENTION: ReadonlySet<SyncStatus["state"]> = new Set([
	"quota",
	"newer",
	"error",
]);

const BUTTON =
	"shrink-0 rounded border border-ledger-gold/50 px-2 py-0.5 text-[12px] text-ledger-gold transition-colors hover:bg-ledger-gold/15 focus-visible:outline-2 focus-visible:outline-ledger-gold";

/** Shown only while sync has stopped and the user can do something about it. */
export function SyncNotice({
	status,
	now,
	onOpenSettings,
}: {
	status: SyncStatus;
	now: number;
	onOpenSettings: () => void;
}) {
	const t = useMessages();
	// Dismissing hides this problem only; a different one shows again.
	const problem = `${status.state}:${status.error ?? ""}`;
	const [dismissed, setDismissed] = useState<string | null>(null);
	if (!NEEDS_ATTENTION.has(status.state) || dismissed === problem) return null;
	return (
		<div
			role="status"
			class="mx-3 mt-3 flex shrink-0 flex-wrap items-start gap-2 rounded border border-ledger-gold/40 bg-ledger-gold/10 px-2.5 py-2 text-[12px] text-ledger-text"
		>
			<p class="min-w-0 flex-1 basis-40">{syncStatusText(status, now, t)}</p>
			<div class="flex shrink-0 gap-1.5">
				<button type="button" class={BUTTON} onClick={onOpenSettings}>
					{t.popup.openSettings}
				</button>
				<button
					type="button"
					class={BUTTON}
					onClick={(e) => {
						// The button goes away with the notice; without this, focus would
						// fall to the trade page's body, outside the panel.
						const panel = e.currentTarget.closest("#exile-ledger-panel");
						setDismissed(problem);
						panel
							?.querySelector<HTMLElement>("[role=tab][aria-selected=true]")
							?.focus();
					}}
				>
					{t.panel.dismiss}
				</button>
			</div>
		</div>
	);
}
