import type { ComponentChildren, FunctionComponent } from "preact";
import type { Game } from "../core/tradeUrl";
import { useMessages } from "./i18n";

const GAMES = ["poe1", "poe2"] as const satisfies readonly Game[];

const GAME_SELECTED: Record<Game, string> = {
	poe1: "bg-ledger-poe1/15 text-ledger-poe1",
	poe2: "bg-ledger-poe2/15 text-ledger-poe2",
};

/** Which game's bookmarks, history and watchers the panel lists. */
export function GameSwitch({
	game,
	onChange,
	class: className = "",
}: {
	game: Game | null;
	onChange: (game: Game) => void;
	class?: string;
}) {
	const t = useMessages();
	return (
		<fieldset
			class={`flex shrink-0 overflow-hidden rounded-sm border border-ledger-border ${className}`}
		>
			<legend class="sr-only">{t.panel.gameSwitch}</legend>
			{GAMES.map((id) => {
				const selected = id === game;
				return (
					<label
						key={id}
						class={`cursor-pointer px-1.5 text-[11px] leading-5 font-semibold tracking-wide transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-ledger-gold ${
							selected
								? GAME_SELECTED[id]
								: "text-ledger-muted hover:text-ledger-text"
						}`}
					>
						<input
							type="radio"
							class="sr-only"
							name="exile-ledger-game"
							value={id}
							checked={selected}
							onChange={() => onChange(id)}
						/>
						{t.common.games[id]}
					</label>
				);
			})}
		</fieldset>
	);
}

/** The name at the start of a list row; truncated so the row's marks stay visible. */
export function RowTitle({
	children,
	class: className = "",
}: {
	children: ComponentChildren;
	class?: string;
}) {
	return <span class={`min-w-0 flex-1 truncate ${className}`}>{children}</span>;
}

export function Chip({ children }: { children: ComponentChildren }) {
	return (
		<span class="rounded-sm border border-ledger-border bg-ledger-panel px-1.5 text-[11px] leading-5 text-ledger-muted">
			{children}
		</span>
	);
}

export function Eyebrow({ children }: { children: ComponentChildren }) {
	return (
		<p class="font-display text-[11px] tracking-[0.12em] text-ledger-gold/80 uppercase">
			{children}
		</p>
	);
}

export function EmptyState({
	icon: Icon,
	title,
	children,
}: {
	icon: FunctionComponent<{ class?: string }>;
	title: string;
	children: ComponentChildren;
}) {
	return (
		<div class="flex flex-col items-center px-6 py-10 text-center">
			<span class="mb-3 grid size-10 place-items-center rounded-full border border-ledger-line/60 text-ledger-gold/70">
				<Icon class="size-5" />
			</span>
			<p class="font-display text-[14px] text-ledger-text">{title}</p>
			<p class="mt-1 text-[12px] leading-5 text-ledger-muted">{children}</p>
		</div>
	);
}
