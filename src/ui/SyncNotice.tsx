import type { SyncStatus } from "../core/syncEngine";
import { useMessages } from "./i18n";
import { syncStatusText } from "./syncStatusText";

/** Sync that is off, working or briefly waiting needs nothing from the user. */
const NEEDS_ATTENTION: ReadonlySet<SyncStatus["state"]> = new Set([
	"quota",
	"newer",
	"error",
]);

/** Names the problem, so dismissing one does not hide a different one; null when there is none. */
export function syncProblem(status: SyncStatus): string | null {
	return NEEDS_ATTENTION.has(status.state)
		? `${status.state}:${status.error ?? ""}`
		: null;
}

const BUTTON =
	"shrink-0 rounded border border-ledger-gold/50 px-2 py-0.5 text-[12px] text-ledger-gold transition-colors hover:bg-ledger-gold/15 focus-visible:outline-2 focus-visible:outline-ledger-gold";

/** Shown only while sync has stopped and the user can do something about it. */
export function SyncNotice({
	status,
	dismissed,
	onDismiss,
	onOpenSettings,
}: {
	status: SyncStatus;
	dismissed: string | null;
	onDismiss: (problem: string) => void;
	onOpenSettings: () => void;
}) {
	const t = useMessages();
	const problem = syncProblem(status);
	if (problem === null || problem === dismissed) return null;
	return (
		<div
			role="alert"
			class="mx-3 mt-3 flex shrink-0 flex-wrap items-start gap-2 rounded border border-ledger-gold/40 bg-ledger-gold/10 px-2.5 py-2 text-[12px] text-ledger-text"
		>
			{/* The time only shows in the "on" state, which never gets here. */}
			<p class="min-w-0 flex-1 basis-40">{syncStatusText(status, 0, t)}</p>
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
						onDismiss(problem);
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
