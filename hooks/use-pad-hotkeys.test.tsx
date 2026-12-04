import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePadHotkeys } from "./use-pad-hotkeys";

afterEach(cleanup);
const pads = [
  { id: "kick", hotkey: "z" },
  { id: "snare", hotkey: "x" },
];

function Harness({
  onTrigger,
  enabled = true,
  activePads = pads,
  overlay,
}: {
  onTrigger: (pad: (typeof pads)[number], index: number) => void;
  enabled?: boolean;
  activePads?: typeof pads;
  overlay?: "dialog" | "menu";
}) {
  usePadHotkeys(activePads, onTrigger, enabled);
  return (
    <>
      <input aria-label="Name" />
      <select aria-label="Choice">
        <option>One</option>
      </select>
      <div contentEditable suppressContentEditableWarning>
        <span data-testid="editable-child">Edit</span>
      </div>
      {overlay && <div role={overlay} data-state="open" />}
    </>
  );
}

describe("shared pad keyboard listener", () => {
  it("triggers once per non-repeating keydown and uses the active pad mapping", () => {
    const trigger = vi.fn();
    const view = render(<Harness onTrigger={trigger} />);
    fireEvent.keyDown(window, { key: "z" });
    fireEvent.keyDown(window, { key: "x" });
    fireEvent.keyDown(window, { key: "z", repeat: true });
    expect(trigger.mock.calls.map((call) => call[0].id)).toEqual(["kick", "snare"]);
    view.rerender(<Harness onTrigger={trigger} activePads={[{ id: "bass", hotkey: "z" }]} />);
    fireEvent.keyDown(window, { key: "Z" });
    expect(trigger).toHaveBeenLastCalledWith({ id: "bass", hotkey: "z" }, 0);
  });
  it("stands down for typing, native activation, modifiers and composition", () => {
    const trigger = vi.fn();
    const view = render(<Harness onTrigger={trigger} />);
    for (const modifier of ["ctrlKey", "altKey", "metaKey", "shiftKey"])
      fireEvent.keyDown(window, { key: "z", [modifier]: true });
    fireEvent.keyDown(window, { key: "z", isComposing: true });
    fireEvent.keyDown(view.getByLabelText("Name"), { key: "z" });
    fireEvent.keyDown(view.getByLabelText("Choice"), { key: "z" });
    fireEvent.keyDown(view.getByTestId("editable-child"), { key: "z" });
    for (const key of [" ", "Enter", "Tab", "Escape", ";"]) fireEvent.keyDown(window, { key });
    const consumed = new KeyboardEvent("keydown", { key: "z", cancelable: true });
    consumed.preventDefault();
    window.dispatchEvent(consumed);
    expect(trigger).not.toHaveBeenCalled();
  });
  it("does not play behind open dialogs/menus or disabled workspaces and cleans up", () => {
    const trigger = vi.fn();
    const view = render(<Harness onTrigger={trigger} overlay="dialog" />);
    fireEvent.keyDown(window, { key: "z" });
    view.rerender(<Harness onTrigger={trigger} overlay="menu" />);
    fireEvent.keyDown(window, { key: "z" });
    view.rerender(<Harness onTrigger={trigger} enabled={false} />);
    fireEvent.keyDown(window, { key: "z" });
    view.unmount();
    fireEvent.keyDown(window, { key: "z" });
    expect(trigger).not.toHaveBeenCalled();
  });
});
