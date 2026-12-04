# Product Spec Addendum — v1.1 (2026-10-18)

This addendum records requirements added after the original spec (`product-spec.md`). Where they conflict, **this addendum wins**. Each item names its phase.

> **Studio implementation revision, 2026-12-02:** the user's latest approved scope and [runtime contract](studio-runtime.md) supersede conflicting Studio exploration below. New takes start on the next bar after count-in with layer offsets; pad defaults become individual-hit volume snapshots; layer and master listening levels remain distinct. Undo last take, count-in/metronome settings, independent pattern phases, recovery and WAV export are implemented. Timing correction stays secondary in Edit hits.

## A1. Visual direction — Phase 1

- The visual source of truth is the **published Figma file** (link in [figma-handoff.md](figma-handoff.md)).
- Baseline direction: **A + C Hybrid**.
  - From A (Neon Stage): the dark stage, glowing color-coded pads, and the top bar with profile switcher and preset chips.
  - From C (Rubber Keypad): the green LCD **sound display**.
- A darker **"Dark & Edgy"** alternative was explored in Figma. If the Figma file uses it, build that; layout and features are identical either way.
- Pads stay **color-coded by sound category** in every direction.

## A2. Sound display (LCD) — Phase 1

- A recessed panel between the profile row and the preset chips.
- It shows: preset name, pad position (`PAD 05/12`), the last sound played (large, caps), a category dot in the pad's color, and a 24-segment level meter.
- The meter follows actual output waveform peaks after master volume and limiting, with a short visual release. Idle state: `TAP A PAD` / `READY`.
- The display must never delay audio: it updates after `source.start()`, not before.

## A3. Focus mode — Phase 1

- A toggle hides all UI except the pad grid, which then fills the viewport (safe areas respected).
- Exit is a small, semi-transparent floating button in a corner; Esc also exits on desktop.
- Where the browser supports it (Android, desktop), focus mode also requests real fullscreen. iPhone Safari does not allow this for web pages, so there focus mode is in-page only.
- Optional: keep the screen awake while in focus mode, using the Screen Wake Lock API where available.
- Focus mode state is remembered per device in settings.

## A4. Version indicator — Phase 1

- A small `v0.1.0` chip in the footer.
- The version comes from `package.json` at build time (`NEXT_PUBLIC_APP_VERSION`), optionally with the short git commit.
- Tapping the chip opens a sheet with the version, build date, and a short "What's new" list (from `CHANGELOG.md`).

## A5. Live stats — Phase 1 (exception to the no-backend rule)

- The footer shows **visitors now** ("12 jamming now") and **total page visits** ("1,284 visits").
- These need a small external counter service. See [ADR 0006](decisions/0006-visitor-stats-and-version.md).
- The Next.js app itself stays static-exportable.
- Stats are non-essential. If the service is down or blocked, the footer shows an offline state and everything else works.
- No personal data is stored: no cookies for tracking, no IP storage beyond what the provider needs for counting.

## A6. Layer mixer, save and download — Phase 2

- Record pad hits as loop layers (up to 8), stacked on top of each other.
- Basic controls: tempo (BPM), loop length (1/2/4 bars), count-in, optional snap-to-beat. Per layer: mute, volume, delete.
- Save beats in the browser. Download as WAV (MP3 optional).
- Feasibility is confirmed: client-only, $0. See [ADR 0007](decisions/0007-layer-mixer-and-export.md).
- **Not built in Phase 1.** Phase 1 must not block it: the audio engine keeps `play(id, when)` scheduling.

## Updated Phase 1 definition of done (additions)

- Sound display works and stays in sync with hits.
- Focus mode toggles on and off and works on phone and desktop.
- The version chip shows the real build version.
- Stats show live numbers, or a graceful offline state.

## A7. Revised priorities and Studio scope — 2026-11-02

This section supersedes A6 and the original spec's Phase 2/3 ordering where they conflict.

- Phase 2 is a mobile-first Studio for loops of any positive duration up to 60 seconds, with up to 30 layers, local recovery and WAV download. See [studio.md](studio.md) for accepted scope and unresolved behavior.
- Accounts are not required for Studio. Existing profiles remain browser-local board configurations.
- Phase 3 covers accounts, editable cloud-saved songs, community sharing, voting and highlights.
- Guided play is on hold, with no scheduled phase.
- Existing soundboard design is the baseline; explore mobile Studio layouts in Figma before implementation. Missing historical Figma references are not a release blocker.
- Release readiness replaces the old handoff label. Setup verification and known limitations remain useful regardless of which assistant is used.

### A7 recording clarification

Users choose the project duration upfront or establish it by stopping the first recording (60-second maximum). All layers share that duration. Later takes may contain sparse hits or stop early without shortening the project: a 30-second drumline can accompany a layer containing only one sound at second 16. The complete project repeats; short layers do not repeat independently. Thirty layers is the product target, subject to real-phone performance validation, not a promise of 30 simultaneous voices. See Studio discovery for capture-boundary behavior and remaining design questions.

### A7 expandable limits

The initial 30-layer and 60-second caps must be configurable release defaults. Build project data, validation, recovery, playback/export and UI around configurable limits rather than hardcoded assumptions. Design layer navigation to accommodate at least 60 layers and timelines to accommodate longer future songs without a structural redesign. Increasing shipped caps requires performance and compatibility validation, especially on phones. See [Studio discovery](studio.md#expandable-limits-and-layout).

## A8. Monochrome design exploration and custom sounds — 2026-11-02

- The next visual update should use predominantly black/white/neutral chrome, keeping expressive color primarily on user-colorable pads. This is a requested future direction; the implemented Phase 1 palette and category defaults remain documented as the shipped baseline until Figma approval and implementation.
- Explore a compact top transport/event strip above the pads and a separate expanded layer timeline within one Studio workspace. No mobile layout is approved yet. Sparse one-hit layers must show their actual timing; a layer may contain multiple pad sounds.
- Studio recording focus must retain essential recording state and controls; its precise relationship to existing pad-only focus mode needs design agreement.
- Phase 4 is custom sounds: record microphone audio, store it, optionally import audio, and reuse sounds on pads/in Studio. Discover permission, storage, dependency recovery and licensing behavior before implementation. Cloud/account sync is not implied.
- Phase order is Studio (2), accounts/community (3), custom sounds (4), then guided play when scheduled. Custom sounds must precede guided play.

### A8 navigation confirmation

The owner approved the Pads ↔ expanded layer timeline flow: Pads focuses on a specific selected layer; “Expand layer timeline” shows all layers; selecting a layer and choosing “Return to pads” focuses that layer for further work. Selection/view switching is non-destructive and does not start recording. Adding hits versus replacing an existing take remains to be finalized. Single-hit correction is now included in A9 design discovery; clip editing remains deferred. Exact Figma layout and recording-interruption behavior still need review.

## A9. Hit correction and saved design handoff — 2026-11-02

This supersedes earlier statements deferring all individual-hit editing. Include selecting/deleting an individual hit and correcting its timing in the Studio design scope. Explore horizontal dragging in a focused, zoomable layer editor, plus accessible Earlier/Later and precise-time alternatives. Include undo and safe Clear layer behavior. The overview should not require dragging tiny markers across a full-minute timeline. Do not automatically remove nearby hits when recording; Add hits versus Replace take must be explicit. Exact controls, timing precision, recording/playback edit rules and undo behavior require design agreement.

This PR is documentation and saved design references only. Figma will produce frames/prototypes before app implementation. The original silent HTML concept is preserved under `docs/design/studio/concepts/`; it predates the hit-editor exploration, so use the current Studio specification and Figma brief for later behavior.

## A10. Independently repeating Studio patterns — 2026-12-02

This supersedes A7's shared-duration recording clarification and earlier Studio timing proposals where they conflict. Each layer has its own repeating pattern length, so short drums repeat while a longer bass/melody take is recorded. Layers share a tempo and origin. Song length grows automatically to fit the longest take. Record endings align to a bar by default via Finish loop; individual hits are not silently quantized. New takes begin at the shared cycle start after count-in. Editing a source pattern updates every repetition without manual clip duplication.

Initial limits remain 30 layers and 60 seconds. Free timing is secondary exploration. Non-dividing lengths, tempo/length changes, immediate Stop, boundary/cap behavior and exact export/recovery rules remain open for review. See [Studio discovery](studio.md) and the updated [Figma handoff](studio-figma-brief.md) for agreed scope and explicit design questions. Design direction approval is not production implementation approval.
