# Studio Figma handoff

Status: the brief below preserves the design exploration. Implementation was subsequently authorized on 2026-12-02 using the [latest Figma Make prototype](https://www.figma.com/make/5q94zbDo3lSe0pVq3nDFgt/FidgetBeatz-Soundboard-Design). New requirements supersede cycle-start waiting: next-bar recording with layer offsets, default pad and individual-hit volume, Undo last take, metronome/count-in settings and master listening volume. Timing correction is secondary. See the [implemented runtime contract](studio-runtime.md) for resolved review questions and [Studio discovery](studio.md) for context.

## Paste into Figma

Design a mobile-first loop-recording Studio for FidgetBeatz, an existing tap-to-play web soundboard. Deliver editable design frames, reusable components and a clickable prototype. Keep the experience approachable: play pads, hear your loop, add another layer. Mixing and hit correction are one step away. Do not generate a production application.

### Visual direction

Use primarily black, white and neutral gray chrome, reserving expressive color for user-colorable sound pads. Avoid rainbow toolbars, preset-wide glows, glass effects and professional mixing-console clutter. Explore a restrained functional red recording/playhead accent and a neutral alternative. States must use labels/icons as well as color. Existing soundboard styling is a reference, not a requirement to retain its green LCD. Ableton Note is inspiration for the thin event strip above large pads, not a screen to copy.

### Agreed recording model

Each layer has its own repeating pattern length. A short drum pattern repeats while the user records a longer bass or melody take. Users do not manually duplicate clips or draw repeat regions. All layers align to one project tempo and time origin.

Example: at 120 BPM in 4/4, record a 2-bar drum loop, then record an 8-bar bass layer while those drums repeat four times. The song length grows automatically to fit the longest take. Editing the original drum pattern updates every repetition. The 4/4 example is a design baseline; do not add a time-signature editor to this scope.

First-use flow:

1. Empty Studio: show tempo, Record and large pads. Offer a count-in for an aligned start; use one bar in the prototype and annotate it as a proposed default.
2. Tap Record, play drums, then tap **Finish loop** during the final bar. Capture continues through that bar, then the completed loop immediately repeats. Show **Finishing at end of bar…** with visible progress.
3. Tap **+ Layer**, choose a soundboard preset and record bass while the drums repeat. Changing presets for a new take must not change recorded sounds.
4. New takes begin at the shared cycle's start after count-in. Show **Starts at beginning** and the wait/count-in explicitly; do not leave users guessing when capture begins. Exact waiting/audition behavior is a review question.
5. Finish the longer take. Both layers repeat, and the song length grows to fit it.

Default loop endings align to a bar. Optional hit snap is separate: do not silently quantize the player's individual hits. Free timing is a secondary design exploration; its repeat/alignment rules still need agreement. Avoid making users choose a project duration before they can play.

Initial release targets remain 30 layers and a 60-second maximum song, subject to device validation. In bar mode, show the available whole-bar limit at the chosen tempo. Annotate the cap behavior rather than showing a pattern longer than the maximum. Limits must be configurable for future expansion.

### One Studio, two main views

**Pads:** compact transport with Play/Stop, Record/Finish loop, elapsed/song time, selected/armed layer and a thin selected-layer progress strip. Show a summary such as **Drums · repeats every 2 bars**. Keep pads large and dominant. Include **+ Layer** and **Expand layer timeline**. Distinguish the selected pattern's progress from the overall song position. Recording an existing layer requires explicit Add hits or Replace take; show the proposed choice and a replacement safeguard.

**Layers:** expanded timeline with one shared ruler/playhead, aligned layer rows and persistent reachable transport. Show actual hit markers within the source pattern, then faint repeat copies with visible pattern boundaries. Repeated areas remain mostly empty for sparse patterns; do not fill silence or invent waveforms. Label the source/repeat relationship so color is not the only distinction. Selecting any repetition focuses its original pattern; editing that pattern changes every repetition. A layer may contain multiple pad sounds and is not inherently one instrument/color. Provide mute, volume, rename, delete, Edit hits and Return to pads for the selected layer. Compare a full-height view with an expanding panel; preserve explicit Expand/Return navigation in both alternatives. Selection/view changes never start recording, erase events or reset playback.

Show a 2-bar Drums pattern repeating four times under an 8-bar Bass pattern. Also show a sparse accent in an 8-bar pattern at 0:16, with **1 hit · 0:16**. Choose an example tempo/duration that actually contains that timestamp. Clarify **once per pattern**, since a short accent pattern would repeat more often.

**Recording focus:** maximize pads while retaining timing, armed layer, essential transport and a clear exit. Keep this distinct from the existing soundboard's pad-only focus mode.

### Mixing and correction

Keep mixing basic: per-layer mute and volume with clear states and an accessible numeric alternative to dragging. No effects rack, EQ, pan or automation in this release.

Provide a focused **Edit hits** view for one source pattern, using per-pad/sound lanes, zoom and a selectable hit list/inspector. Show selecting an off-time Snare at 0:02.230, then deleting it or correcting its time. Include horizontal dragging plus Earlier/Later and a precise time control, optional snap, audition and Undo. Distinguish overlapping hits, including identical sounds/timestamps. Do not require precise dragging on the thin overview. Timing edits affect that original hit and all its repetitions, not other layers. No cross-layer movement, pitch editing or clip trimming.

Distinguish Add hits, Replace take, Clear layer (keep name/settings) and Delete layer. Give destructive actions a confirmation or clearly recoverable undo. Clear project is separate and requires confirmation. Audition, selection and navigation never change recorded events. Propose disabling event mutations during recording; annotate playback-editing and undo scope for review rather than implying unlimited or cross-session history.

### Required screens and states

Build a connected happy-path prototype: empty Studio → count-in → first drum take → finishing at bar end → drum playback → add bass → aligned recording start → longer bass take → repeated layers → hit correction → WAV download.

Also include:

- Idle, playing, paused/stopped, armed and recording states, with selected versus armed distinctions.
- A sparse accent and a dense cluster, source versus repeat selection, muted layer, volume controls and safe replacement/clear/delete flows.
- Local draft recovery and recovery failure. Editable local recovery and finished WAV download are different actions; neither needs an account. Label local storage honestly, not cloud saving.
- WAV progress, success and failure, and interrupted recording/backgrounding. Flag unresolved handling rather than inventing guarantees.
- A 30-layer layout and a 60-layer stress layout with scrolling, plus a longer-song scale example. Stress examples demonstrate expansion, not increased release limits. Keep transport accessible; distinguish vertical layer scrolling from horizontal time navigation.
- Portrait phone around 390 × 844, landscape around 844 × 390, and desktop adaptations. Use safe areas, at least 44 px control targets, a 64 px pad target where possible, accessible focus/contrast and reduced-motion states. Never shrink all 30–60 rows onto one screen.

No accounts/community, microphone/import workflow, MP3, effects, independent tempos, manual clip arrangement or one-off edits to a repeated copy. Those are outside this Studio design scope.

### Deliverables

Deliver reusable Pad, Transport, Layer row, Pattern/repeat segment, Hit marker, Inspector, Mixer control and Sheet/Dialog components, with named states and shared tokens. Provide two mobile layout alternatives with concise space tradeoffs and one recommended happy-path prototype. Include an Open questions annotation page. Do not silently resolve the questions below through generated code.

## Questions for design review

These are edge cases to annotate and discuss after the first design, not blockers to starting frames:

1. What happens when a layer length does not divide the longest take (for example 3 bars under 8)? Compare allowing a truncated final repetition versus restricting lengths to compatible choices. Do not assume a seamless wrap.
2. How do Finish loop, immediate Stop and take completion differ? Does playback continue after later takes? How does a user cancel a take or a pending finish?
3. What is the new-layer start/wait behavior while playback is running? Can users audition while waiting, and can a late accent be recorded without waiting through a whole song?
4. What happens at the 60-second limit when a full bar will not fit? How are very slow tempos or unavailable bar lengths explained?
5. Can the user change tempo or pattern length after recording? What happens to event timing, an automatic song length after deleting the longest layer, and free-timed material?
6. What are the exact Add hits/Replace take defaults, undo scope, timing precision, boundary edits and edit-during-playback rules?
7. How do audio tails cross pattern/song boundaries? How many song cycles does WAV export contain, and how are tails, mix clipping and export level handled? Use one song cycle as a review proposal, not an approved rendering contract.
8. What happens on navigation, backgrounding, interrupted recording, local storage failure or draft recovery?

## Review when the Figma link or MCP access is shared

Verify the happy path and state transitions against this handoff, especially independently repeating lengths, source-versus-copy editing, automatic song length and aligned recording starts. Check that mobile pads remain usable and layer/mix/edit controls remain discoverable. Identify missing frames, inaccessible controls and any invented product behavior before implementation. Record approved decisions and the actual Figma link in [figma-handoff.md](figma-handoff.md).

## Prior references

The [saved HTML concept](design/studio/concepts/studio-views.html) and [archive notes](design/studio/concepts/README.md) preserve the earlier monochrome Pads/Layers navigation. They are silent visual references that predate independent pattern lengths and the hit editor; this handoff takes precedence. Keep production code unchanged until design review and implementation authorization.
