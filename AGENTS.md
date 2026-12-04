<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# FidgetBeatz agent constitution

These repository rules apply to every coding agent and contributor. Read this file and [the development guide](docs/development.md) before making changes. Follow the user's current instructions and approved scope; preserve existing work and the generated Next.js guidance above.

## Documentation is part of the implementation

- Use **TSDoc** (`/** ... */`) for TypeScript and React components/hooks. Use **JSDoc** for JavaScript. Ordinary `//` comments explain local decisions. Documentation is required, not optional cleanup.
- Document every new or changed exported component, hook, function, class and public domain interface. Document public class methods, callback contracts and non-obvious props. Keep useful existing explanations; do not remove them simply to shorten a file.
- Give React components a summary of their purpose and an `@remarks` section when needed for props/callback meaning, state ownership, side effects, accessibility and lifecycle/cleanup. Explain what a parent must provide and what user actions can change.
- Add comments around audio-clock timing, phase/boundary calculations, gain units, async cancellation, recovery/migrations, undo scope, browser workarounds and destructive-action safeguards. State the invariant or reason, rather than merely translating syntax into English.
- Prefer generous, useful explanations over leaving intent implicit. Use small examples for surprising behavior. Keep comments accurate when changing code; never promise behavior the implementation does not provide.
- Follow standard TSDoc tags: `@param name - description`, `@returns`, `@remarks`, `@example`, and `@throws` only for an exception the API actually exposes. TypeScript supplies types; do not duplicate them with JSDoc `{Type}` annotations in `.ts`/`.tsx` files. Format code/JSX examples in fenced code blocks.
- The official `@microsoft/tsdoc` parser and `eslint-plugin-tsdoc` are required development tooling. `tsdoc/syntax` is an ESLint error for TypeScript/TSX; fix failures instead of disabling the rule or weakening it. Syntax validation does not establish comment completeness or accuracy: reviewers and agents must check those too.
- Update the relevant `docs/` contract alongside behavioral changes. During review, inspect comments as carefully as code, including stale comments around changed behavior.

## Preserve behavior and verify honestly

- Read the relevant architecture, product and runtime docs. Studio behavior is defined in [studio-runtime.md](docs/studio-runtime.md); scope beyond it requires user direction.
- Preserve soundboard profiles, recorded data, approved visual behavior and other contributors' changes. Keep audio latency and static export constraints intact.
- Run `npm run check` and `npm run format:check`. Run build/browser checks when runtime behavior or user flows change. For comment-only changes, verify that executable TypeScript/JavaScript is unchanged rather than claiming an unperformed browser retest.
- Include documentation/tooling changes and actual validation in the PR. Describe remaining limitations candidly.
