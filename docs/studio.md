# Studio discovery

Status: implementation authorized on 2026-12-02 and built on `codex/studio-layering-design`. The discovery notes below preserve the earlier exploration. The current [Studio runtime contract](studio-runtime.md) resolves timing, boundaries, recovery and export behavior and supersedes conflicting proposals below.

## Implemented revision — 2026-12-02

- Record new layers on the next bar during playback, after the configured count-in, retaining a layer start offset. This replaces waiting for the whole shared cycle. From stopped, recording begins after the chosen count-in (immediately when off).
- Default pad volume is copied into each new hit. Individual-hit volume, layer volume and master listening volume are separate; listening volume and metronome clicks are excluded from WAV export.
- Undo last take restores that layer's prior hits, length and offset. General edit undo and take undo are session-only. Timing correction remains secondary within Edit hits.
- Finish commits at the next bar and continues playback. Stop/Cancel discards an unfinished take. Short patterns repeat independently on a continuous transport; non-dividing lengths never reset at the displayed song boundary.
- Pads and Layers, recording focus, Add hits/Replace take, hit correction, layer management, local draft recovery and local WAV download are implemented. Validation evidence and real-device limitations are recorded in the runtime contract.
- Visual reference: [latest Figma Make prototype](https://www.figma.com/make/5q94zbDo3lSe0pVq3nDFgt/FidgetBeatz-Soundboard-Design). The user's implementation request supersedes the earlier design-only approval language.

## Accepted direction

- Dedicated mobile-first Studio with independently repeating layer patterns, bar-aligned recording by default and automatic song length up to 60 seconds. Free-timing behavior remains under exploration.
- Pads plus a timeline showing recorded hit markers, elapsed time and a moving red playhead.
- Hear existing layers while recording another; switch presets between takes without changing recorded sounds.
- Up to 30 layers with mute, volume, delete and re-record; playback and WAV download.
- Tempo/count-in and optional snap; exact controls need design.
- Automatic local recovery of editable projects, with no account or server storage required.
- Record sound-trigger events and layer settings, then render the mix locally for export; a WAV is finished audio, not an editable project.
- Include focused single-hit correction in the design scope: select/delete a hit and adjust its timing, with undo. Exact interactions await Figma review. Clip trimming and advanced arrangement tools remain deferred.

## Recording and loop behavior — revised 2026-12-02

This revision supersedes the earlier model where short layers remained silent until the shared project wrapped.

- Each layer owns a repeating pattern length. A short drum loop continues while a longer bass or melody take is recorded.
- All layers share one tempo and time origin. The song length automatically grows to fit the longest take; shorter patterns appear as repeated copies without manual duplication.
- Default recording endings align to bars: tap **Finish loop**, show **Finishing at end of bar…**, capture through the boundary, then repeat the finished pattern. Boundary alignment does not quantize individual hits.
- New layers begin capture at the shared cycle start after a count-in. Exact wait, audition and cancellation behavior needs design review.
- Pads keeps a compact transport, selected/armed layer and thin progress strip above the large pads. Layers shows the shared timeline with source-pattern markers, faint repetitions and explicit pattern boundaries.
- Editing a source hit updates every repetition. Selecting a repeated copy focuses the source pattern; one-off copy editing and manual clip arrangement are deferred.
- Existing layers play during a new take; switching presets between takes preserves recorded sounds.
- Initial targets remain 30 layers and a 60-second song cap. Bar-mode duration must fit whole bars within that cap; exact limit/interruption UX needs review and real-phone validation.
- Free timing is secondary exploration, not a finalized alternative timing model.
- Resolve non-dividing pattern lengths, tempo/length changes, immediate Stop versus Finish loop, song-length changes after deletion, and boundary/tail/export handling before implementation. See the [current Figma handoff](studio-figma-brief.md).

## Hit correction and layer reset — proposed design scope

This expands the earlier blanket deferral of individual-hit editing. The owner raised correcting an off-time hit without having to replace the entire layer. Design these flows in Figma before implementation; the saved HTML concept predates them and does not demonstrate hit editing.

- Select a layer in the expanded timeline, then open an explicit **Edit hits** view for that layer. Explore per-pad/sound lanes and a hit list/inspector so mixed sounds and overlapping timestamps can be distinguished.
- Select a specific hit to show its sound name and timestamp, with **Delete hit**, **Earlier/Later** timing controls, and an editable time field or equivalently precise accessible control. The user can remove the bad hit and record a replacement, or move that existing hit to correct its timing without recording again.
- Explore horizontal drag-to-retime in the focused layer editor, with zoom and optional snap. Do not require dragging a tiny marker in the full 60-second overview. Provide touch, keyboard and non-drag alternatives. Do not introduce cross-layer movement or change the sound/pitch when dragging vertically in this first scope.
- Select events by stable identity, not sound/time alone: two hits can have the same sound and timestamp, and deleting one must not delete both. The editable storage model will need stable event identifiers; no schema/code change is made in this PR.
- Aiming at a dense cluster should reveal a zoomed view or a selectable hit list, not silently choose an arbitrary event. The thin Pads strip stays an overview; design a clear route into Edit hits instead of crowding it with tiny editing handles.
- **Undo** must recover accidental hit deletion and timing changes. Show the before/after state and audition the correction. Define exact undo scope, optional redo and history persistence during design/technical discovery; do not imply unlimited or cross-session undo.
- **Clear layer** removes that layer's events while preserving its name/settings; pattern-length and automatic song-length effects need review, with confirmation or a clearly recoverable undo flow. It is distinct from Delete layer, replacing a take, resetting a board/preset and starting a new project. Full-project clearing requires a separate explicit action and confirmation.
- Existing-layer recording should offer clearly distinguished **Add hits** (preserve existing events) and **Replace take** (explicit destructive replacement with a safeguard) as the recommended Figma exploration. No automatic deletion of nearby events when recording a replacement: close-together hits may be intentional. Exact default/mode naming still needs agreement.
- Merely selecting a hit/layer, changing views, or tapping a pad for audition must not mutate recorded events. Recording changes happen only after explicit arming/Record. Propose disabling hit mutations while a take is recording; define whether edits during playback are allowed before implementation.
- Timing edits affect only that event's start time, updating its repetitions while leaving other layers unchanged; boundary behavior needs review. Optional snap must be explicit; don't silently quantize the original performance. Define timing precision, loop-boundary behavior and treatment of currently sounding tails before implementation.

## Saved concept and handoff

The reviewed Pads/expanded-timeline concept is committed in [design/studio/concepts/](design/studio/concepts/README.md), with editable source and a standalone browser preview. It is a silent visual reference, not Studio code or proof of timing/audio behavior. It does not implement the newly proposed hit editor. The Figma brief and this document are authoritative for newer requirements.

## Expandable limits and layout

The initial 30-layer and 60-second limits are release defaults, not permanent architectural constraints.

- Define limits in a shared configuration rather than scattering fixed values through UI, validation, recording, recovery and export code. Derive labels, controls and boundary behavior from that configuration.
- Model project duration and layer collections independently of the initial caps. Version stored projects and preserve existing recovery data when limits change; report unsupported projects rather than silently truncating layers or events.
- Design the layer list to accommodate at least 60 layers through scrolling and, if measurements justify it, virtualization. Do not rely on showing every layer at once or on a fixed number of rows. Keep recording and transport controls reachable as the list grows.
- Design the timeline for longer future songs with scalable time labels and a path to horizontal scrolling/zoom. Current limits must not be baked into its width, marker placement or playhead calculations. The initial UI may remain simpler while the data and coordinate model support expansion.
- Treat duration, layer count, event count and simultaneous voices as separate constraints. Raising one must not implicitly change the others.
- Before increasing shipped limits, validate scheduling, playback, recovery storage and export memory/time on real phones. Configurability does not guarantee that every device can support arbitrary limits.
- During Figma exploration, include a 60-layer stress layout and a longer-song timeline example to demonstrate that the design can expand. These are design checks, not an increase to the first-release limits.

## Decisions still open

Use the [Figma handoff review questions](studio-figma-brief.md#questions-for-design-review) as the current list. They cover incompatible pattern lengths, record/stop behavior, aligned starts, duration caps, tempo/length edits, undo, audio tails/export and interruption/recovery. The former shared-project-duration questions are superseded by independently repeating patterns.

## Visual direction and layout exploration — 2026-11-02

Requested direction: mostly black, white and neutral grays. Keep expressive color primarily on individual pads, with user-selectable pad colors (existing color choices remain a baseline; arbitrary color input is not yet a requirement). Exact tokens, contrasts and hit states will be agreed in Figma before implementation. Avoid preset-wide colored background glows in the proposed redesign. Small functional recording/playhead color is an exploration question, not a final token decision.

The supplied Ableton Note screenshot is inspiration for a compact event strip immediately above playable pads and visible hit feedback. It does not establish a complete multilayer layout and should not be copied wholesale.

Accepted navigation, with remaining presentation details for Figma review:

- One Studio workspace with two complementary views: Pads (focused on one selected layer) and Layers (expanded timeline of all layers). Use explicit “Expand layer timeline” and “Return to pads” actions. Switching views alone preserves the project, playhead and playback; selection is distinct from arming a recording.
- In Layers, selecting a row sets the layer that Pads will focus on when the user chooses “Return to pads”. Show its name and existing hits clearly. Selecting or navigating never erases events, records hits or replaces a take.
- Returning to Pads is the entry point for working on that layer. Supported initial controls remain mute, volume, delete and re-record. Whether recording an existing layer adds hits (overdub), replaces the take, or offers both is still an explicit product decision. Single-hit deletion/timing correction is now part of the design exploration below; clip editing remains deferred.
- Record view dedicates a compact top region to Play/Stop/Record, elapsed/project time, selected/armed layer and its event overview. Pads retain most of the remaining space.
- A clearly labeled Layers/Expand action opens an expanded timeline view with aligned layer rows and one shared time ruler/playhead. Avoid a dropdown menu for inspecting 30–60 temporal rows. Compare an expanding panel against a full-height view in Figma before deciding.
- Use discrete hit markers at actual trigger times rather than a filled 60-second block or fabricated waveform. A layer with one hit at second 16 stays mostly empty; show the hit position and a readable summary such as “1 hit · 0:16”. Sound tails may outlast a trigger; any tail rendering must be visually distinct and based on actual audio duration.
- Selecting a layer reveals its pad/sound hit breakdown or inspector without expanding every layer at once. A layer can contain multiple pads; layer rows are not inherently one instrument or one color.
- Keep layer mute, volume, delete and re-record discoverable; distinguish selected, muted, playing and armed/recording states with labels/icons as well as color.
- Compare Studio focus mode (hide editing chrome but retain transport, timing, armed layer and exit) with the existing pad-only soundboard focus mode. Do not silently redefine the current mode; test the two contexts explicitly.
- Stress-test 30/60-layer scrolling, sparse events and dense event clusters; portrait and landscape must keep controls reachable and pad targets usable.

See [studio-figma-brief.md](studio-figma-brief.md) for the ready-to-use design prompt. These notes are design discovery only; the production UI is unchanged.

## Design preparation

Collect mobile music-making references and current Figma designs. A future Figma prompt should cover idle, count-in, recording, playback, layer management, recovery and export states, including portrait and landscape layouts. Do not build additional pages until the core recording model and layout are agreed.

## Next phases

Phase 3: accounts, richer user profiles, editable cloud-saved songs, community publishing, voting and highlights. Existing browser-local soundboard profiles are separate from user accounts. Phase 4 adds custom microphone-recorded/imported sounds that can be stored and reused in pads and Studio. Local versus cloud storage and editing details remain open. Guided play stays on hold and must follow custom sounds.
