import type { KeyboardEvent } from "react";

/**
 * Moves focus within a tab strip without activating a different view.
 *
 * @remarks
 * Left/Right wrap, Home/End select the first/last focus target, and native buttons retain
 * Enter/Space activation. Keeping activation explicit preserves unfinished-take safeguards.
 * Disabled tabs are excluded; a strip with no enabled targets leaves the event untouched.
 */
export function moveTabFocus(event: KeyboardEvent<HTMLDivElement>) {
  const tabs = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=tab]:not(:disabled)"),
  );
  const index = tabs.indexOf(event.target as HTMLButtonElement);
  if (index < 0) return;
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? tabs.length - 1
        : event.key === "ArrowRight"
          ? (index + 1) % tabs.length
          : event.key === "ArrowLeft"
            ? (index + tabs.length - 1) % tabs.length
            : null;
  if (next === null) return;
  event.preventDefault();
  tabs[next]?.focus();
}
