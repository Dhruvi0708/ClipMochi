# ClipMochi roadmap

Baseline `c8a0598` is preserved on the GitHub branch `codex/baseline-c8a0598`.

## Milestone 1 · Engineering foundation

- [x] Preserve a backup branch at the current baseline.
- [x] Audit and document the existing architecture, features, testing and privacy.
- [x] Add a lockfile, a Vite development server, and a reproducible three-page build.
- [x] Start a maintainable source structure by grouping storage-related modules under `dist/project/`.
- [x] Version the current project snapshot shape and cover legacy unversioned reads.
- [x] Retry failed native File writes with a binary storage representation and restore originals on read.
- [x] Extract shared undo and redo history for timeline edits.
- [x] Add portable backup import and export with original files and named versions.
- [x] Surface save state, storage failures, unsupported imports and local-only failure codes.
- [x] Add Vitest and Playwright regression coverage and configure GitHub Actions to run it.
- [ ] Centralize all document state and move meaningful media, caption, audio and project mutations to undoable commands. Existing history covers shot edits.
- [ ] Extend crash recovery beyond pending title and direction changes. The editor can reopen a successfully committed project and import an exported backup.
- [ ] Evaluate separate binary asset storage and transaction size on large projects. The current store retains originals inside snapshots.
- [ ] Extend the schema with tracks, clip positions, keyframes and related migrations as the composition model is implemented.
- [ ] Approve and verify a deployment cutover when the bundled build and any layout migration are ready.

The first regression gate covers importing supported files, editing a timeline, saving, closing and reopening, exporting and restoring a backup. The milestone stays open while persistence and command coverage are expanded.

## Remaining milestones in implementation order

1. **Professional editing engine** — Model multitrack composition, then add track controls, keyframes, overlays, masks, reverse and speed ramps, and proxy previews.
2. **Intelligent footage understanding** — Isolate sampling and quality analysis. Add blur and shake analysis, perceptual near-duplicates and actionable review.
3. **Milo AI Director** — Add guided creation, validated edit proposals, previews, confirmation, and undo.
4. **Creative intelligence** — Extend the Emotion Curve and alternate cuts. Add timestamp-based Memory Reconstruction, reference-style analysis, Smart B-roll and opt-in preferences.
5. **Audio and caption intelligence** — Add multiple narration clips, translation, word-level timing and licensed audio.
6. **Character-driven experience** — Tie mascot actions to real editor and processing states.
7. **Accounts and cloud** — Propose account, storage, authorization and background render infrastructure for approval.
8. **Collaboration and ecosystem** — Add review links, permissions, timestamped feedback and templates before real-time collaboration or a plugin runtime.
9. **Public launch** — Validate performance, privacy, codecs and recovery across targets and obtain deployment approval.
