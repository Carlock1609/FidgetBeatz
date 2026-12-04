# Release readiness

This replaces the historical assistant-to-assistant handoff concept. It records reproducible setup, shipped behavior and known limitations.

## Studio merge checkpoint — December 3, 2026

Verified executable source: `699c66f` (Studio safety fixes in `7fba5c1`, followed by the Next.js patch). Later checkpoint documentation edits do not change executable source.

- `npm run check`: lint/TSDoc, TypeScript and all 205 unit/component tests passed. Formatting and diff checks passed.
- `npm run build`: default Next.js 16.4.5 Turbopack static export passed without the earlier version security reminder.
- Full Playwright suite against that build: **163 passed, 17 intentional skips, zero failures** across desktop Chromium, mobile Chromium and mobile WebKit (78 Soundboard and 85 Studio checks). Skips cover mobile keyboard/mouse-only cases, desktop phone-only cases and duplicate mobile screenshot captures. QA verified both compiled commit `699c66f` and build ID `kJjOc6Wtbex_EjAN3xnbC`.
- Stats service typecheck and all 22 tests passed.
- Developer/QA/Critic roles reviewed the checkpoint. The fixes invalidate stale take-undo snapshots after project history/tempo changes and keep hit audition from choking matching Studio voices. New regressions cover schema-valid persistence/reload and actual browser voice stops.
- Real-device Studio audio, interruption and export performance checks remain open. Follow [device-testing.md](device-testing.md) and the [next checkpoint tasks](roadmap.md#follow-up-after-the-studio-checkpoint); this is a functional checkpoint rather than a completed physical-device release qualification.

## Build pipeline

Tailwind now uses the Next.js-documented PostCSS plugin for both Turbopack and Webpack. The previous Turbopack-only loader prevented a correctly styled Webpack fallback; missing utilities caused misleading focus-ring and keyboard-grid failures. No design tokens or product colors changed.

- Default command remains `npm run build`; CI and Vercel continue to use Turbopack.
- Diagnostic alternative: `npm run build -- --webpack`, then `npx playwright test`.
- The shared pipeline passed the default local production build and the correctly styled Webpack browser suite (69 passed, 12 platform-specific skips).

## Studio checkpoint security assessment — December 3, 2026

Next.js and `eslint-config-next` are pinned to 16.4.5, the patch identified by the [official November security release](https://nextjs.org/blog/november-2026-security-release). This replaces the flagged 16.4.2 dependency; the lockfile records the resolved patch packages.

The described November exploit paths involve request-time Next.js services (cache components, server response handling, Edge routes or image optimization). FidgetBeatz exports static files (`output: "export"`), serves `out/`, has no application route handlers, and uses bundled local audio; those request-time paths are not part of its deployed artifact. This is a deployment-specific applicability assessment, not a claim that every dependency has been audited.

The [December advance notice](https://nextjs.org/blog/upcoming-nextjs-security-release-december-2026) schedules another release for December 15, with impacts and affected ranges still undisclosed as of this checkpoint. Reassess that release before future deployment; 16.4.5 addresses the published November set and does not claim to cover unpublished December issues.

## Fresh-clone verification — 2026-11-02

Verified source commit: `22fe7dd` on `codex/release-readiness`. A fresh clone at `/private/tmp/fidgetbeatz-release-check-20261102` had no reused node_modules or build output. Runtime: Node 24.22.2, matching `.nvmrc` major 24. Browser binaries were already installed on this machine, so browser installation itself was not reverified.

- Root `npm ci --no-audit --no-fund`: passed.
- `npm run check`: passed, 164 unit/component tests.
- `npm run format:check`: passed.
- Stats service `npm ci --no-audit --no-fund`, typecheck and tests: passed, 22 tests.
- `npm run test:e2e`: passed using the default Turbopack production build; 69 browser tests passed, 12 platform-specific skips.

For another machine: use Node 24, `npm ci`, `npm --prefix services/stats-counter ci`, `npx playwright install chromium webkit`, then the commands above and `npm run test:e2e`. Linux CI uses `npx playwright install --with-deps chromium webkit`.

## Shipped behavior

- Instant overlapping soundboard playback, 103 original bundled sounds, ten presets.
- Editable/reorderable pads and up to five browser-local soundboard profiles.
- Sound display, focus mode, keyboard shortcuts, reduced-motion support and accessible dialogs.
- Studio with next-bar capture, independent layer offsets/phases, layer/hit/pad gain, session Undo, metronome/count-in and mixed WAV export. See [studio-runtime.md](studio-runtime.md).
- Static app hosted on Vercel; optional Cloudflare stats service tracked separately.

## Known limitations

- Studio recording, layering, hit editing, local recovery and WAV export are implemented on the current PR. Accounts, cloud songs, voting and guided play remain future work.
- Saved profiles belong to one browser/device and can be lost if site storage is cleared.
- Physical Android audio and manual screen-reader checks remain pending; automated checks do not establish audible latency.
- Physical-device results and deployment status must be tracked in their separate task PRs; this setup check does not close them.
- Build fetches Google Fonts and needs network access. The 103-sound library is about 7.4 MB, over the original 5 MB target; only the active board loads initially.
- npm reported dependency audit findings during installation; resolving dependency advisories is separate from this CSS/setup change. No automated major-version audit fixes were applied.
