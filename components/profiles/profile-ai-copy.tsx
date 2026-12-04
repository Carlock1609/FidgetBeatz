"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { createProfileAiSnapshot, formatProfileForAi } from "@/lib/profiles/profile-for-ai";
import type { Profile, Settings } from "@/types";

/**
 * Copy an explicit saved-profile handoff, retaining its exact text for a manual-copy fallback.
 *
 * @remarks
 * Invoke `copySavedProfile` directly from the user's menu selection so clipboard access keeps
 * browser activation. Snapshot creation is synchronous and never reads a draft or starts audio.
 * A request counter ignores stale clipboard settlements after another copy, closing the fallback,
 * or unmounting. Clipboard rejection/unavailability exposes selectable text instead of losing the
 * user's action; no deprecated hidden copy command or clipboard read is used.
 * @returns Copy/retry actions and feedback state for the persistent owner outside the menu portal.
 */
export function useProfileAiCopy() {
  const [fallbackText, setFallbackText] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const [notice, setNotice] = useState<{ request: number } | null>(null);
  const request = useRef(0);

  useEffect(
    () => () => {
      request.current++;
    },
    [],
  );
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const copyText = useCallback(async (text: string) => {
    const current = ++request.current;
    setNotice(null);
    setCopying(true);
    try {
      // Invoke the browser API before any await, permission prompt or deferred UI action.
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(text);
      if (current !== request.current) return;
      setFallbackText(null);
      setNotice({ request: current });
    } catch {
      if (current !== request.current) return;
      setFallbackText(text);
    } finally {
      if (current === request.current) setCopying(false);
    }
  }, []);

  const copySavedProfile = (profile: Profile, settings: Pick<Settings, "masterVolume">) => {
    const snapshot = createProfileAiSnapshot(profile, settings, window.location.href);
    // Freeze the serialized handoff now; retry must not silently switch to a different profile.
    void copyText(formatProfileForAi(snapshot));
  };

  const closeFallback = () => {
    request.current++;
    setCopying(false);
    setFallbackText(null);
  };

  return { copySavedProfile, copyText, closeFallback, fallbackText, copying, notice };
}

/**
 * Present copy confirmation without shifting the workspace, or a selectable fallback when blocked.
 *
 * @remarks
 * Keep this component outside the menu content: closing the menu must not unmount the asynchronous
 * clipboard result or fallback dialog. `returnFocus` resolves the surviving profile trigger after
 * closing. The dialog's read-only text is the frozen saved snapshot, and the user's ordinary copy
 * shortcuts retain native behavior while global pad shortcuts stand down.
 */
export function ProfileAiCopyFeedback({
  handoff,
  returnFocus,
}: {
  handoff: ReturnType<typeof useProfileAiCopy>;
  returnFocus: () => HTMLElement | null;
}) {
  return (
    <>
      {handoff.notice && (
        <p
          role="status"
          className="fixed right-4 bottom-[max(16px,env(safe-area-inset-bottom))] left-4 z-50 mx-auto w-fit max-w-[calc(100vw-32px)] rounded-control border border-border bg-surface-2 px-4 py-3 text-sm text-text shadow-lg"
        >
          Copied saved profile for AI.
        </p>
      )}
      <Dialog
        open={handoff.fallbackText !== null}
        onOpenChange={(open) => {
          if (!open) handoff.closeFallback();
        }}
      >
        <DialogContent
          title="Copy profile for AI"
          description="Share your saved pad settings with your own agent. No audio or recordings are included."
          hideClose
          returnFocus={returnFocus}
        >
          <p role="status" className="mb-3 text-sm text-muted">
            Automatic copying is unavailable. Select and copy the text below, or try again.
          </p>
          <textarea
            aria-label="Profile for AI"
            readOnly
            autoFocus
            value={handoff.fallbackText ?? ""}
            onFocus={(event) => event.currentTarget.select()}
            className="max-h-[40dvh] min-h-40 w-full resize-none rounded-control border border-border bg-surface-2 p-3 font-mono text-xs text-text outline-none focus-visible:ring-2 focus-visible:ring-focus"
            rows={12}
          />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" onClick={handoff.closeFallback}>
              Close
            </Button>
            <Button
              variant="accent"
              disabled={handoff.copying}
              onClick={() => {
                if (handoff.fallbackText !== null) void handoff.copyText(handoff.fallbackText);
              }}
            >
              Copy text
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
