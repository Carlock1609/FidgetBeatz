# Design System

> **Current source of truth:** the approved Studio reference and the owner's December 3, 2026 UI review (see [figma-handoff.md](figma-handoff.md)). Soundboard and Studio now share the Studio-style neutral visual language. The older A + C Hybrid sections below are retained as implementation history.
>
> **Historical baseline (2026-10-18):** tokens live in `app/globals.css` (`:root` variables → Tailwind `@theme`), and pad states are CSS driven by data attributes (`data-hit`, `data-selected`, `data-dragging`, `data-missing`, `data-color`). The shared workspace rules below supersede this baseline where they differ.

## Shared workspace UI — approved December 3, 2026

- Soundboard groups the profile dropdown, focus mode, Edit and listening slider in one row beneath the workspace tabs. Compact screens keep 44px action targets, truncate the visible profile name and use the labeled Edit icon rather than adding an empty toolbar row.

- One FidgetBeatz identity and the same prominent Soundboard / Studio switch on both surfaces. Both options are equal connected tabs with square center seams, rounded outside corners and exactly one selected highlight; there are no arrows or numbered steps. Workspace selection never arms recording or replaces a project.
- Soundboard manages saved profiles, pad editing and audition. It has no recording or layering. Its stage, profile controls, preset choices, meter and pads use the same neutral palette, typography, border treatment and pad geometry as Studio; pad colors remain expressive.
- Shared tokens live in `app/globals.css`: background `#0b0b0c`, surfaces `#151516` / `#222224`, border `#363638`, text `#f4f4f2`, muted text `#b1b1b4`, neutral accent `#e9e9e4`. Shared identity/navigation lives in `components/shell/workspace-header.tsx` and `workspace.css`.
- Play/Stop and Record/Add hits are the primary Studio actions, with at least 56 px height, visible labels and explicit active state. Recording uses the restrained functional red accent. Undo last take is a bordered action beside capture, enabling after a completed take. Metronome On/Off sits beside tempo; a speaker/mute icon and direct listening slider sit in the footer.
- Studio has one persistent connected Pads / Layers tab strip, sharing workspace-tab styling and keyboard activation. There are no duplicated Return to pads controls in the timeline and footer.
- The Studio preset row vertically centers its chip and Layer menu. The menu keeps a 44px hit target, consistent inset padding and a centered chevron icon; its arrow does not depend on a text glyph's baseline.
- Add a layer can explicitly copy a saved soundboard. Preserve its name, all pad slots/order, sounds, colors, layout and 0–200% pad gains as independent snapshots. Never overwrite existing takes on workspace navigation. Later soundboard edits do not rewrite the copy.
- Large imported profiles scroll without filtering pads or inventing waveform content. Existing keyboard, touch, focus, real output-metering and reduced-motion behavior remain required.

## Historical direction — November 2026 discovery

As of 2026-11-02, the owner wants predominantly black/white/neutral app chrome and expressive color primarily on individual pads, with selectable pad colors. Plan Studio and soundboard color updates together in Figma. The shipped tokens and green LCD described below remain implementation history until an approved design replaces them. Small functional record/playhead color and exact palette/contrast rules remain to be agreed. See [Studio Figma brief](studio-figma-brief.md).

## 1. Direction

FidgetBeatz is a **glowing instrument in a dark room**. The pads are the hero; everything else stays quiet.

- **From A (Neon Stage):** a dark stage, matte color-coded pads that light up and bloom on hit, and one accent per preset tinting the background.
- **From C (Rubber Keypad):** a recessed green **LCD sound display** with a segmented level meter.
- **Color-coded pads:** every sound category has its own color, so the board reads at a glance.
- **Alternative:** a "Dark & Edgy" skin (harder edges, harsher neon, grain/scanlines) may replace the hybrid if the Figma file uses it. Layout, components and behavior are unchanged.

## 2. Tokens (baseline)

| Token                                      | Value                                | Use                                          |
| ------------------------------------------ | ------------------------------------ | -------------------------------------------- |
| `--bg`                                     | `#0B0B12`                            | Stage                                        |
| `--surface-1` / `--surface-2`              | `#151522` / `#1E1E2E`                | Toolbars, sheets / inputs, cards             |
| `--border`                                 | `#2A2A3D`                            | Hairlines                                    |
| `--text` / `--text-muted`                  | `#F4F4F8` / `#9A9AB3`                | Text                                         |
| `--accent`                                 | per preset (Classic Drums `#FF8A1F`) | Active chip, Save, wordmark, background glow |
| `accent-text` (Tailwind color)             | `--accent` mixed 15% toward white    | Accent-colored text (wordmark, Edit badge)   |
| `--lcd-bg` / `--lcd-border` / `--lcd-text` | `#0F1411` / `#1E2A22` / `#9CFFB0`    | Sound display                                |
| `--focus`                                  | `#FFFFFF`                            | 2 px focus ring, 2 px offset                 |

### Pad colors (by category)

| Category        | Name    | Hex       |
| --------------- | ------- | --------- |
| Kick            | orange  | `#FF8A1F` |
| Snare           | magenta | `#FF3DCB` |
| Hi-hat          | yellow  | `#FFD60A` |
| Percussion      | lime    | `#9BFF3D` |
| Bass            | blue    | `#4D7CFF` |
| Keys            | violet  | `#A259FF` |
| Synth / FX      | cyan    | `#2EE6FF` |
| Vocal / Beatbox | pink    | `#FF6B8B` |

### Shape, space, type

| Token                           | Value                                                                                                             |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Pad radius                      | 22 px (phone) / 24 px (≥ md)                                                                                      |
| Control radius / display radius | 12 px / 16 px                                                                                                     |
| Grid gap / side padding         | 10 px / 16 px (phone); 14 px / 24 px (≥ md)                                                                       |
| Min pad / min touch target      | 64 px / 44 px                                                                                                     |
| Fonts                           | Sora 400/600/800 (UI) · JetBrains Mono 500 (captions, footer) · IBM Plex Mono 500 (LCD only), all via `next/font` |

## 3. Layout (phone portrait, 390 × 844)

| Zone          | Height   | Contents                                                            |
| ------------- | -------- | ------------------------------------------------------------------- |
| Top bar       | ~62 px   | Logo mark + wordmark · Focus toggle · Edit                          |
| Profile row   | 44 px    | Profile switcher · volume                                           |
| Sound display | ~92 px   | Preset + `PAD nn/nn` · last sound + category dot · 24-segment meter |
| Preset chips  | 36 px    | Horizontal scroll; active = accent fill                             |
| Pad grid      | flexible | 3 cols (12 pads) / 4 cols (16 pads)                                 |
| Footer        | ~40 px   | ● visitors now · page visits · version chip                         |

**Focus mode:** only the pad grid, edge to edge (safe areas respected), with a ghosted exit button bottom-right (44 px, 40% opacity, 100% on touch/hover).

**Landscape / tablet / desktop:** the grid is centered with a max width of 720–960 px; on landscape phones the toolbar becomes a side rail. Both workspaces show the assigned key on each playable pad at all screen sizes. Defaults are 1–0, Q–P, then A/S/D/F; profile/layer pad editors can assign another letter/digit or no shortcut.

## 4. Pad states

| State                | Visual                                                                                             |
| -------------------- | -------------------------------------------------------------------------------------------------- |
| Rest                 | Color 15% over `#12121C`, border 38%, label in pad color lifted 15% toward white, soft drop shadow |
| Hover (fine pointer) | Slightly brighter face                                                                             |
| Focus-visible        | 2 px white ring                                                                                    |
| Hit                  | Full color fill, dark label, white LED, 36 px glow, scale 0.96                                     |
| Selected (edit)      | Dashed 2 px white outline, lifted 3 px                                                             |
| Dragging             | Scale 1.05, deep shadow                                                                            |
| Missing sound        | Desaturated, striped overlay, warning icon, "Missing sound"                                        |
| Empty                | Dashed border, + icon                                                                              |

The hit flash is driven by a ref and CSS (data attribute), **not** React state.

## 5. Sound display (LCD)

- Line 1 (10 px, 70% opacity): preset name · `PAD 05/12`.
- Line 2: last sound in caps at 24 px · category dot (pad color) + category name.
- Line 3: 24 segments, 8 px tall, 3 px gap; lit at 95% opacity, unlit at 14%.
- On hit, the meter jumps to 18–24 segments, falls to ~9 by 140 ms and ~2 by 320 ms. Drive it with CSS or a rAF loop, off the audio path.
- Idle: `TAP A PAD` · `READY`. Hidden in Edit mode.

## 6. Footer

- Visitors now: green glowing dot + `12 jamming now`.
- Page visits: `1,284 visits`, compact above 10K (`12.4K`).
- Version: an outlined pill `v0.1.0` that opens the version sheet.
- Offline: grey dot, `— jamming now`, `— visits`.

## 7. Motion

| Interaction           | Timing                                                      |
| --------------------- | ----------------------------------------------------------- |
| Pad hit               | ~50 ms on, ~300 ms fade                                     |
| Preset/profile switch | 250–350 ms with a light stagger                             |
| Edit mode enter/exit  | 200 ms                                                      |
| Focus mode enter/exit | 200 ms (fade chrome out, grid expands via layout animation) |
| Sheets/dialogs        | ~150 ms                                                     |

**Reduced motion:** no scale, stagger or slide; keep a brief brightness flash on hit and the meter (functional feedback). The play grid's entrance fades only (no scale) under reduced motion.

### Contrast (Stage 7 accessibility pass)

Accessibility wins over the baseline, so these deviate from the original values:

- Pad labels and desktop key hints use the pad color mixed 15% toward white (pure blue `#4D7CFF` and violet `#A259FF` were 4.1–4.3:1 on the pad face). Key hints are full strength, not 50% opacity; the missing pad's small label is full strength, not 70%. Lowest now: violet 5.2:1 at rest, 4.8:1 on hover.
- Accent-colored text uses `text-accent-text`; the danger button's label is magenta mixed 20% toward white (was 4.2:1).
- The background accent glow is 14% (was 22%), so muted text in the top bar stays ≥ 5.3:1 on yellow and lime boards.
- `--text-muted` is unchanged: 7.1:1 on `--bg`, 6.6:1 on `--surface-1`, 6.0:1 on `--surface-2`.

## 8. Don'ts

- No default shadcn look or default fonts.
- No constant pulsing or looping animation.
- No heavy blur on many surfaces (it's expensive on phones).
- Never rely on color alone: pads always have labels.
