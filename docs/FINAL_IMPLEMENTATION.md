# ClipMochi Part 1 implementation

Work continues on `codex/milestone-2-multitrack` from verified baseline `03695ea`.

## 1 · Professional editing

- [x] Shared multitrack transitions with duration, easing, direction, overlap validation and optional source-audio crossfades.
- [x] Shared multitrack grade controls, RGB curves, tonal color controls, built-in reusable presets and supported 3D LUT import.
- [x] Local quiet-section suggestions, one-step non-ripple removal, photo enhancement, solid-color background keying, animated collages and additional clip keyboard shortcuts.
- [x] Sampled camera-motion stabilization for short sources and estimated visual-focus reframing, saved as source-time metadata.
- [ ] General semantic subject detection, longer stabilization and background segmentation.
- [x] Sparse five-minute proxies that retain the existing per-profile frame and byte budgets.
- [x] Opt-in timestamped WebM export for supported cuts with VP8 video and optional Opus audio from the offline mix, with real-time fallback.
- [x] Indexed active-layer lookup and a synthetic large-cut benchmark.
- [ ] Full large-media-project profiling and timestamped MP4 export.

## 2 · Footage understanding

- [x] Local worker pipeline with quality, scenes, motion, estimated focus, highlight ranking, perceptual similarity, progress, cancellation and session caching.
- [x] Initial cut review with preview seeks and reversible exposure, repeat removal and splits.
- [x] Optional searchable visual tag estimates reuse the existing local embedding model and its download consent.
- [x] Cut review uses scanned source peaks, overlapping narration and music level estimates, and edge-of-frame focus estimates.
- [x] Rendered-mix sample peak analysis with full-scale frame counts and timeline seeks.
- [ ] Extend tagging and review for mood and speech, add true-peak measurement, and verify the native model with its weights installed.

## 3 · Milo

- [x] Guided local storyboard drafting, reorderable scenes, source previews, supported conversational edits and persisted applied film direction.
- [x] Magic, Co-Pilot and Pro entry points, validated clip operations and explicit confirmation through shared undo history.
- [ ] Contextual conversation memory, richer timeline recommendations, rendered proposal comparisons and optional provider integration.

## 4 · Creative intelligence

- [x] Editable chronological drafts with JPEG capture metadata and labeled date estimates, plus caption-to-media B-roll suggestions.
- [x] Opt-in local mood and frame preferences with editing and deletion, sampled reference color/pacing, and a Social Media Kit with independent aspect-ratio copies, publishing notes and current-frame thumbnails.
- [x] Editable intro and outro cards with undo and caption synchronization, plus independent drafts from named versions.
- [x] Emotion Curve presets with a preview of pacing, automatic sequential fades and music levels. Multitrack preview and audio exports follow the applied music curve.
- [ ] Richer reference transition analysis, semantic B-roll and consent-based person grouping.

## 5 · Audio and captions

- [x] Record additional narration at the multitrack playhead on supported browsers. Audio review includes a seekable waveform, quiet sections, and a bounded RMS/peak level suggestion.
- [x] SRT and WebVTT import and export, caption fade/rise and estimated karaoke, keyword highlighting, and caption reading with installed local voices.
- [x] Browser-supported on-device translation drafts with language-pack consent and authored per-word timing from supported WebVTT cues.
- [ ] Integrated narration synthesis, voice transformation, advanced noise/loudness processing, licensed catalogs and speech-aligned word timing generation.

## 6 · Character experience

- [x] Studio crew reactions driven by imports, analysis, story planning, music, captions and video rendering. Independent generated sample project, basic walkthrough and completed film preview.
- [ ] More contextual lessons and richer character choreography.

## 7 · Verification

- [x] Updated product, architecture, privacy and test documentation, with cross-browser regressions for backup compatibility and editor workflows.
- [ ] Full large-media stress testing and native model verification with installed language packs and visual weights.
