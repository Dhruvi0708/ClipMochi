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
- [x] Phase D shares the multitrack composition planner across preview and PNG, adds real-time MP4/WebM export with capability detection and retry, and adds WAV rendering through the shared audio mix.
- [x] Phase E adds picture-in-picture transforms, selection handles, layout presets and alignment guides, plus schema 3 keyframes for position, scale, rotation, opacity and volume.
- [x] Phase F adds rectangle and ellipse masks with feathering, reverse video and speed ramps. It bounds browser export startup and recorder waits and verifies Linux Firefox against a virtual audio output in CI.
- [x] Phase G adds browser-local frame proxies, preview quality modes, a bounded decoded-frame cache and measured scrubbing and retiming benchmarks.
- [x] Phase H adds multitrack transitions with shared preview and export timing, duration, easing, overlap validation and optional source-audio crossfades.
- [x] Multitrack grading includes primary controls, RGB curves, tonal color controls, built-in presets and bounded 3D LUT import.
- [x] Add local quiet-section edits, measured photo enhancement, solid-color keying, animated photo collages and clip shortcuts.
- [x] Add sampled short-clip stabilization and edge-based visual-focus reframing.
- [x] Timestamp-driven WebM and MP4 for short cuts with optional offline audio and browser-dependent real-time fallback.
- [x] Rendered-mix sample clipping counts and estimated true peaks with timeline seeks.
- [ ] Semantic subject tracking remains open.

## Remaining milestones in implementation order

The implementation checklist records verified progress within the milestones below. Guided Milo proposals, capture-order drafts, and caption-matched B-roll are available in the local Studio. [Part 1 checklist](FINAL_IMPLEMENTATION.md)

1. **Professional editing engine** — Add shared preview and export transitions, then advance grading and deterministic export.
2. **Intelligent footage understanding** — Isolate sampling and quality analysis. Add blur and shake analysis, perceptual near-duplicates and actionable review.
3. **Milo AI Director** — Add guided creation, validated edit proposals, previews, confirmation, and undo.
4. **Creative intelligence** — Extend the Emotion Curve and alternate cuts. Add timestamp-based Memory Reconstruction, reference-style analysis, Smart B-roll and opt-in preferences.
5. **Audio and caption intelligence** — Add multiple narration clips, translation, word-level timing and licensed audio.
6. **Character-driven experience** — Tie mascot actions to real editor and processing states.
7. **Accounts and cloud** — Propose account, storage, authorization and background render infrastructure for approval.
8. **Collaboration and ecosystem** — Add review links, permissions, timestamped feedback and templates before real-time collaboration or a plugin runtime.
9. **Public launch** — Validate performance, privacy, codecs and recovery across targets and obtain deployment approval.
