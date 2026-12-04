# Studio recording and loop contract

Implemented on `codex/studio-layering-design` following the December 2, 2026 Studio request. The latest next-bar requirement supersedes older cycle-start wording in the discovery brief.

## Shared Soundboard / Studio flow — December 3 UI revision

### Custom pad keyboard shortcuts

Soundboard play/focus and Studio's selected-layer Pads view share the same single-letter/digit shortcuts and visible uppercase key badges on every screen size. Defaults retain the 24 existing keys: `1–0`, `Q–P`, then `A S D F`. Edit a Soundboard pad's **Keyboard shortcut**, close the pad sheet and Save the profile; Cancel discards the draft. Assignments follow pad identities when reordered or removed. New pads take a free key. Choosing No shortcut explicitly unassigns a pad. One key is allowed per pad and cannot be shared by two pads in the same profile/layer. Loading/resetting a preset restores its default bindings and confirms customized profile replacement, including key-only changes.

Adding a saved soundboard to Studio copies its hotkeys independently alongside its other pad settings. Existing Studio layers remain independent of later profile edits; their **Pad settings** sheet also offers per-pad keyboard shortcut selectors. Editing a layer shortcut changes future triggers only, not recorded events. Only the selected layer responds while Pads is active, including recording and count-in; waiting-period hits still audition without being captured. Layers view and overlays do not play hidden pads.

Bindings are additive version-1 metadata: old profiles/projects without hotkeys use their previous positional defaults, materialized before editing/copying/reorder. Invalid shortcut metadata becomes unassigned without discarding sounds or hits. Explicit valid keys reserve their assignments first; duplicate later assignments or conflicting legacy slots become unassigned rather than playing two pads or silently moving a key to another letter. Neither repair changes the musical timing/content validation rules.

Repeated keydown, modifiers (including Shift), composition, typing fields and open menus/dialogs suppress pad shortcuts. Caps Lock letters normalize to the same lowercase binding. Native focused-button Space/Enter activation remains available. The shared listener calls the same immediate audio/flash/capture path as pointer input and removes itself when its workspace/view unmounts or disables. AI generation, an automation API and project import/export are outside this change.

Undo last take is a bordered transport action beside Play and Record/Add hits, available in recording focus as well. It enables after a completed take and disables during capture or when no session take is available. The footer contains only focus and the speaker/volume slider; its accessible volume name remains available without visible label/percentage copy. Project actions live in the header menu.

Both workspaces use a shared spacing scale: 8px between related rows, 12px between major sections, and matching responsive pad gaps. Short screens use 4px row gaps and 8px section gaps to preserve touch targets. Studio row gaps come from the layout rather than stacked per-row margins; Soundboard uses the same row gap on either side of its preset divider.

The transport groups the explicitly labeled Metronome On/Off toggle beside tempo. Listening volume is an always-visible footer slider using the same control as Soundboard, with a speaker/mute icon and an accessible label. Changes apply immediately, including mute at zero. Timing & listening still provides precise monitoring gain, metronome level and count-in settings; monitoring gain remains excluded from WAV exports.

The workspace and Pads / Layers tab strips share their selected highlight, flush square center seam, rounded outer corners, and explicit keyboard activation. Each strip always has exactly one selected view; moving keyboard focus alone does not switch it.

Soundboard and Studio are equal tabs in a connected two-option tab strip. Exactly one tab is selected, with a bright fill. Both views use identical header geometry. Left/Right and Home/End move focus; Enter/Space activate the focused tab. Activation retains the existing unfinished-take safeguards, and returning selects and focuses Soundboard. Focus/edit modes hide the workspace tabs and omit the corresponding tab-panel semantics.

Both workspaces share one neutral identity, visual palette and prominent Soundboard / Studio navigation. Soundboard is for saved pad-profile setup, editing and audition; it does not capture hits. Studio is for recording, layering and export. Navigation alone never starts a take or changes recorded material. The Studio transport emphasizes Play/Stop and Record/Add hits with larger labeled controls, and one persistent Pads / Layers switch replaces the former duplicate return links.

Add a layer defaults to saved soundboards, with shipped presets available as a separate source choice. Import is explicit and always creates a new layer; it preserves all saved pad slots/order, labels, colors, sound IDs, layout and volume. It copies the saved profile rather than unsaved editor drafts. Copied pads have new identities and independent settings, so later profile edits/deletion cannot change that layer or its hits. An unavailable sound rejects the import before committing or writing recovery data; the previous project stays intact.

Pad and individual-hit gains now support 0–200%, matching soundboard profiles without silent conversion. Layer and monitoring gains remain 0–100%. Optional source-name/layout metadata is additive to the version-1 draft schema; older valid drafts remain readable. Changing the copied layer's pad preset resets that future-pad provenance/layout while preserving recorded hits. The original recording/phase/export rules below remain in effect.

## Clock, start and finish

Studio uses the Web Audio clock with a short lookahead for playback and a separate presentation timer. All patterns share one tempo and a monotonic transport origin. The song ruler shows the longest nonempty pattern; wrapping that ruler never resets a shorter pattern's phase. A three-bar pattern under an eight-bar pattern therefore continues its own phase across the displayed song boundary. Layer phase is `(transport time − offset) modulo pattern length`; offsets are stored in seconds and normalized into the source pattern.

From stopped, Record starts transport at zero and waits the configured zero, one or two bars. Zero means immediate capture. During playback, Record waits the count-in duration and then starts on the next bar boundary. With count-in off, this is the next bar, even when the button was pressed exactly on a downbeat. Pads audition during the wait without creating hits. The armed layer stays selected until the take completes or is cancelled.

Finish loop captures through the next bar boundary, commits the take, and continues playback. Capture intervals are half open: a hit exactly at the end belongs to the following playback, not the completed take. No individual hit is silently quantized. The automatic limit is the greatest whole-bar duration within the configured 60-second cap; the initial defaults are 30 layers and 20,000 stored hits, independent of the audio voice cap. All limits live in `features/studio/model.ts`.

Stop immediately cancels scheduled and sounding audio and discards an unfinished take, preserving the previous committed layer. Cancel take similarly discards the pending take but continues transport. Backgrounding, pagehide and leaving Studio stop transport and discard pending capture, with an interruption message when still in Studio. Only completed takes are recovered after reload; pending hits are intentionally not claimed as saved.

## Add, replace and editing

The current Replace take control requires stopped transport; existing layers play again when replacement recording starts.

For a new/empty layer, recording creates a whole-bar pattern whose offset is the actual capture start. For Add hits on a recorded layer, the original phase and pattern length are preserved; captured hits map into that source pattern. Add completes automatically after one source-pattern duration; Finish can end the capture sooner at a bar boundary. Existing recorded hits continue playing during Add. Replace suppresses the old source during capture and swaps it only on successful completion. Stop and Cancel leave the old source untouched. Confirmation belongs to the UI before Replace, Clear or Delete.

Recorded hits have stable unique IDs, sound IDs, timestamps and volume snapshots. Changing presets or future pad defaults never changes recorded sounds or hit levels. Pad volume controls future pad hits; individual-hit volume controls only that event and its repetitions. Layer volume and mute control the layer mix. Master listening volume and metronome volume are monitoring settings and are excluded from WAV export.

Selection and audition never create events. Layer and hit mutations are blocked while a take is pending; monitoring settings remain available. Hit correction stops playback, changes only the source event, and clamps its time to `[0, pattern length − 0.001 seconds]` at millisecond precision. Original performance timing is retained unless the user explicitly corrects it. Clear layer preserves name, pads, mixer settings and pattern length. Song duration derives from the longest layer with hits, so clearing/deleting its material can shrink the displayed/export window without resetting phases during continuing playback. Tempo is locked once any recorded material exists, and while playing or recording. Starting a new project permits a new tempo. Pattern resizing and free timing are deferred.

Undo keeps up to 40 project-edit snapshots in the current Studio session. It covers takes, hit corrections, pad/layer edits, clear and delete; monitoring changes do not add history entries. Undo last take restores only the most recently completed take's layer events, length and offset, preserving other layers and the current layer's mixer/pad settings. It is available once per completed take. Any successful ordinary Undo or actual tempo change invalidates the separate take safeguard, preventing stale material from being restored after history traversal or at a different tempo. If the take's layer was deleted, ordinary Undo can restore that project state; it does not restore the dedicated take safeguard. Neither history nor Undo last take survives reload. New project clears both histories.

## Playback, export and recovery

Studio voices mix independently, including identical catalog sounds; soundboard choke behavior remains separate. Natural sound tails cross pattern and song-ruler boundaries. Stop cuts tails with a short release fade. Each layer has its own smoothed gain bus. Muting or changing layer gain adjusts that bus for sounding tails and scheduled starts without cancelling sources, resetting the scheduling cursor or affecting other layers. Muted layers remain scheduled through a zero-gain bus, so unmuting also affects already queued starts. Renaming a layer or changing its future pad preset has no effect on current audio. At the shared engine's simultaneous-voice cap, zero-level hits and voices on muted buses are evicted before audible voices. An incoming silent voice is dropped if every existing voice is audible, so dense muted layers cannot steal useful notes. This cap can still drop queued muted notes before a later unmute. Deleted layers, new projects and leaving Studio release their group voices and disconnect unused buses after the short release fade.

WAV export renders one longest-pattern window starting at transport phase zero, plus the natural tails of hits inside that window. There are no negative-time preroll tails and no new triggers during the appended tail. A non-dividing pattern can make this exported window unsuitable as a seamless loop; it is a finished song excerpt. Export includes layer mute/gain, per-hit gain and catalog loudness trim; it excludes master listening gain, count-in and metronome. The stereo 44.1 kHz PCM16 mix is attenuated only when necessary to leave approximately 1 dB of peak headroom; otherwise its level is preserved. Live listening uses the shared engine's existing safety compressor, so heavily overloaded playback can sound different from export's whole-mix peak reduction. Failed or missing audio aborts export rather than producing a partial silent WAV. Explicit preparation/export retries failed sound loads.

Editable drafts use the separate local-storage key `fidgetbeatz:studio:v1`, without changing existing soundboard profiles. Completed edits save automatically; invalid/unsupported drafts remain untouched across ordinary edits and are replaced only by an explicit New project action. Recovery validates versions, sounds, IDs, event bounds and configured limits, rather than silently truncating data. Storage failure leaves the current in-memory project usable and reports that edits may not recover after closing the page. WAV download preserves finished audio, not editable project data.

Desktop browser automation and unit tests validate these contracts. Physical-device latency, background interruption behavior and export memory/time still require real-phone testing before increasing limits.

## Verification — December 3, 2026

### Final merge-checkpoint verification

Executable source `699c66f` includes the stale take-undo recovery fix, polyphonic hit-audition fix and Next.js/ESLint 16.4.5 patch. All 205 unit/component tests, lint/TSDoc, typecheck, formatting and the default static build passed. The stats service passed its typecheck and 22 tests. Full Playwright: **163 passed, 17 intentional skips, zero failures**, including 85 Studio and 78 Soundboard checks. QA verified the compiled commit/build metadata. The Critic re-reviewed both safety fixes with no remaining blockers in that reviewed scope. See [release-readiness.md](release-readiness.md) for security applicability and remaining physical-device gates.

The earlier verification entries below are historical results from intermediate builds.

- After integrating current `main` (including soundboard pad volume and output metering), `npm run check`: lint, TypeScript and all 200 unit/component tests pass.
- `npm run format:check` and `git diff --check`: pass.
- `npm run build`: the default Turbopack static export passes using main's shared `@tailwindcss/postcss` pipeline. The installed Next.js version reports an existing security advisory and should be upgraded before deployment.
- Full Playwright suite against integrated build `b4fa333`: 131 passed, 16 expected skips, zero failures across mobile Chromium, mobile WebKit and desktop Chromium. This includes 55 Studio checks and 76 soundboard regressions. Skips are device-specific cases on inapplicable projects and redundant screenshot cases.
- Browser checks cover count-in/cancellation, next-bar starts under an eight-bar background loop, actual scheduled three-/eight-bar phase continuity, hit identity/correction/undo, pad/hit/layer/master gain semantics, preset/color/rename preservation, safe replacement/clear, interruption, local recovery/storage failures and nonzero WAV audio while listening is muted.
- Accessibility checks pass in Pads, settings, Layers and Edit hits. Portrait, landscape and desktop screenshots were inspected; notice/inspector flows and 30-layer scrolling keep controls reachable. These checks do not establish physical-phone latency or audible fidelity.

### Shared-UI revision verification — December 3, 2026

- `npm run check`: lint (including required TSDoc validation), typecheck and all 203 unit/component tests pass. Formatting and diff checks pass; the default production build passes.
- Full Playwright suite: 145 passed, 17 intentional device/screenshot skips, zero failures across desktop Chromium, mobile Chromium and mobile WebKit (78 soundboard and 67 Studio checks).
- Primary Play/Record/Add hits controls measure 56 px high. With 24 imported pads, only the Studio main region scrolls; Play/Record and recording Stop/Finish remain in the viewport while lower pads are used. The single Pads switch remains reachable after scrolling 30 layers.
- Checked shared navigation, saved-profile round trips without recording, all 24 copied pad slots (including empty slots), 200% pad/hit gain, independence from later soundboard edits, and rejection of unavailable sounds without changing recovery data. Existing phase, timing, WAV and profile/edit/keyboard checks still pass.
- Axe passes for Soundboard and all Studio view/sheet states. Reviewed Soundboard/Studio portrait, landscape and desktop screenshots, plus short-phone and large-profile scroll bounds. Physical-device audio validation remains separate.

### Custom keyboard shortcut verification — December 3, 2026

- `npm run check`: lint/TSDoc, typecheck and all 218 unit/component tests pass. Formatting, diff checks and the default production build pass.
- Full Playwright suite against build `heSCrPPa-HlDxcXbmXqyB`: **178 passed, 17 intentional skips, zero failures** across desktop Chromium, mobile Chromium and mobile WebKit. All 15 new shortcut checks pass.
- Browser checks cover visible key labels, assignment/unassignment, duplicate prevention, Save/Cancel/reload, profile isolation, stable reorder/reset, independent Studio layer copies and per-layer settings. Keyboard capture records once per gesture; repeats, modifiers, composition, typing, menus, dialogs and inactive views stay silent. Native Space/Enter activation remains available.
- Inspected Soundboard and Studio Pads screenshots at portrait, landscape and desktop sizes: key badges remain visible without overlapping labels, category text or LEDs. Existing transport/scroll controls stay reachable. Physical-device keyboard/audio validation remains separate from browser emulation.
