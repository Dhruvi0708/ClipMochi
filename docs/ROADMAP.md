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
- [x] Route current Studio edits through a single project history. Timeline, media, caption, audio and project settings support undo and redo within the editing session.
- [x] Recover pending document edits after an interrupted save when their source files are already committed. Request strict durability for IndexedDB writes.
- [x] Measure the save, reopen and backup workflow with a 32 MiB source across Chromium, Firefox and WebKit, and evaluate separate binary storage.

The local foundation is ready for review. Newly imported and recorded media become recoverable after IndexedDB commits them. A separate asset store can reduce snapshot write amplification, but it needs a migration and asset-retention policy for named versions and project copies. The review branch keeps the existing storage layout.

Deployment cutover is a separate approval. The current static Site still uses its existing release configuration.

## Milestone 2 · Professional editing engine

- [x] Phase A adds a schema 2 timeline with stable track, clip and source IDs, migration from sequential snapshots, source validation, and integration with backups, recovery and shared history.
- [x] Phase B adds editable video, photo, overlay, text, music and narration tracks, row controls, drag and numeric positioning, trim, split, keyboard editing, zoom and synchronized scrubbing.
- [x] Phase C defines ordering and source-time mapping and validates them with overlapping Canvas preview, audio audition and PNG export.
- [ ] Next batch adds the full preview/video/WAV compositor, picture-in-picture position and size controls, and keyframes for position, scale, opacity, rotation and volume.
- [ ] Later work adds masks, reverse and speed ramps, advanced transitions and grading, stabilization, smart reframing, expanded keyboard shortcuts, and proxy previews.

## Remaining milestones in implementation order

1. **Professional editing engine** — Finish multitrack video and WAV rendering, picture-in-picture and keyframes, then extend effects and proxy support.
2. **Intelligent footage understanding** — Isolate sampling and quality analysis. Add blur and shake analysis, perceptual near-duplicates and actionable review.
3. **Milo AI Director** — Add guided creation, validated edit proposals, previews, confirmation, and undo.
4. **Creative intelligence** — Extend the Emotion Curve and alternate cuts. Add timestamp-based Memory Reconstruction, reference-style analysis, Smart B-roll and opt-in preferences.
5. **Audio and caption intelligence** — Add multiple narration clips, translation, word-level timing and licensed audio.
6. **Character-driven experience** — Tie mascot actions to real editor and processing states.
7. **Accounts and cloud** — Propose account, storage, authorization and background render infrastructure for approval.
8. **Collaboration and ecosystem** — Add review links, permissions, timestamped feedback and templates before real-time collaboration or a plugin runtime.
9. **Public launch** — Validate performance, privacy, codecs and recovery across targets and obtain deployment approval.
