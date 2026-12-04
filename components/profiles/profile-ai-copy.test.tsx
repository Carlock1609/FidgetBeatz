import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDefaultState } from "@/lib/storage/defaults";
import { useProfileAiCopy } from "./profile-ai-copy";

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
afterEach(() => {
  cleanup();
  if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard);
  else Reflect.deleteProperty(navigator, "clipboard");
});

function clipboard(writeText?: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: writeText ? { writeText } : undefined,
  });
}

describe("explicit saved profile clipboard handoff", () => {
  it("invokes clipboard immediately and only confirms after it succeeds", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    clipboard(write);
    const { profiles, settings } = createDefaultState();
    const profile = profiles[0]!;
    const before = JSON.stringify(profile);
    const { result } = renderHook(useProfileAiCopy);
    act(() => result.current.copySavedProfile(profile, settings));
    expect(write).toHaveBeenCalledOnce();
    expect(write.mock.calls[0]![0]).toContain('"source": "saved-profile"');
    await waitFor(() => expect(result.current.notice).not.toBeNull());
    expect(result.current.fallbackText).toBeNull();
    expect(result.current.copying).toBe(false);
    expect(JSON.stringify(profile)).toBe(before);
  });

  it("retains exact frozen text after rejection and retries it without rereading profile state", async () => {
    const write = vi.fn().mockRejectedValueOnce(new Error("blocked")).mockResolvedValue(undefined);
    clipboard(write);
    const { profiles, settings } = createDefaultState();
    const profile = profiles[0]!;
    const { result } = renderHook(useProfileAiCopy);
    act(() => result.current.copySavedProfile(profile, settings));
    await waitFor(() => expect(result.current.fallbackText).not.toBeNull());
    const frozen = result.current.fallbackText!;
    expect(result.current.notice).toBeNull();
    profile.name = "Changed after copying";
    await act(() => result.current.copyText(frozen));
    expect(write.mock.calls[1]![0]).toBe(write.mock.calls[0]![0]);
    expect(write.mock.calls[1]![0]).not.toContain(profile.name);
    expect(result.current.fallbackText).toBeNull();
    expect(result.current.notice).not.toBeNull();
  });

  it("provides manual text when unavailable and ignores older clipboard results", async () => {
    clipboard();
    const { profiles, settings } = createDefaultState();
    const { result } = renderHook(useProfileAiCopy);
    act(() => result.current.copySavedProfile(profiles[0]!, settings));
    expect(result.current.fallbackText).toContain('"schema": "fidgetbeatz.profile-for-ai"');
    act(() => result.current.closeFallback());
    expect(result.current.fallbackText).toBeNull();

    let rejectOlder!: (error: Error) => void;
    let resolveNewer!: () => void;
    const write = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((_, reject) => {
            rejectOlder = reject;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveNewer = resolve;
          }),
      );
    clipboard(write);
    act(() => result.current.copySavedProfile(profiles[0]!, settings));
    act(() => result.current.copySavedProfile(profiles[1]!, settings));
    await act(async () => resolveNewer());
    expect(result.current.notice).not.toBeNull();
    await act(async () => rejectOlder(new Error("late failure")));
    expect(result.current.notice).not.toBeNull();
    expect(result.current.fallbackText).toBeNull();
    expect(result.current.copying).toBe(false);
  });

  it("does not reopen dismissed feedback when its pending retry fails", async () => {
    let reject!: (error: Error) => void;
    clipboard(
      () =>
        new Promise<void>((_, fail) => {
          reject = fail;
        }),
    );
    const { profiles, settings } = createDefaultState();
    const { result, unmount } = renderHook(useProfileAiCopy);
    act(() => result.current.copySavedProfile(profiles[0]!, settings));
    act(() => result.current.closeFallback());
    await act(async () => reject(new Error("closed")));
    expect(result.current.fallbackText).toBeNull();
    expect(result.current.notice).toBeNull();
    act(() => result.current.copySavedProfile(profiles[0]!, settings));
    unmount();
    await act(async () => reject(new Error("unmounted")));
  });
});
