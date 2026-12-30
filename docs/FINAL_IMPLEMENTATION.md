# ClipMochi Part 1 implementation

Work continues on `codex/milestone-2-multitrack` from verified baseline `03695ea`.

## 1 · Professional editing

- [x] Shared multitrack transitions with duration, easing, direction, overlap validation and optional source-audio crossfades.
- [x] Shared multitrack grade controls, RGB curves, tonal color controls, built-in reusable presets and supported 3D LUT import.
- [x] Local quiet-section suggestions, one-step non-ripple removal, photo enhancement, solid-color background keying, animated collages and additional clip keyboard shortcuts.
- [x] Sampled camera-motion stabilization for short sources and estimated visual-focus reframing, saved as source-time metadata.
- [ ] General semantic subject detection, longer stabilization and background segmentation.
- [x] Sparse five-minute proxies that retain the existing per-profile frame and byte budgets.
- [x] Opt-in timestamped WebM and MP4 export for supported cuts, with optional Opus or AAC audio from the offline mix and real-time fallback where available.
- [x] Indexed active-layer lookup and a synthetic large-cut benchmark.
- [ ] Full large-media-project profiling.

## 2 · Footage understanding

- [x] Local worker pipeline with quality, scenes, motion, estimated focus, highlight ranking, perceptual similarity, progress, cancellation and session caching.
- [x] Initial cut review with preview seeks and reversible exposure, repeat removal and splits.
- [x] Optional searchable visual tag estimates reuse the existing local embedding model and its download consent.
- [x] Cut review uses scanned source peaks, overlapping narration and music level estimates, and edge-of-frame focus estimates.
- [x] Rendered-mix sample and estimated true-peak analysis with full-scale frame counts and timeline seeks.
- [x] Searchable visual mood estimates using sampled brightness and palette. Caption generation recognizes likely speech from the cut.
- [ ] Source-level speech tags.

## 3 · Milo

- [x] Guided local storyboard drafting, reorderable scenes, source previews, supported conversational edits and persisted applied film direction.
- [x] Magic, Co-Pilot and Pro entry points, validated clip operations and explicit confirmation through shared undo history.
- [x] Session context for follow-up edits to the last clip Milo edited and rendered before/after frames for multitrack proposals.
- [ ] Persistent conversation history, richer timeline recommendations, full-cut comparisons and optional provider integration.

## 4 · Creative intelligence

- [x] Editable chronological drafts with JPEG capture metadata and labeled date estimates, plus caption-to-media B-roll suggestions.
- [x] Opt-in local mood and frame preferences with editing and deletion, sampled reference color/pacing, and a Social Media Kit with independent aspect-ratio copies, publishing notes and current-frame thumbnails.
- [x] Editable intro and outro cards with undo and caption synchronization, plus independent drafts from named versions.
- [x] Emotion Curve presets with a preview of pacing, automatic sequential fades and music levels. Multitrack preview and audio exports follow the applied music curve.
- [x] Short-reference estimates for straight cuts and dips through black, applied with storyboard approval. B-roll can reuse consented visual tags from the local model.
- [ ] General transition recognition, clip-to-caption embedding search and consent-based person grouping.

## 5 · Audio and captions

- [x] Record additional narration at the multitrack playhead on supported browsers. Audio review includes a seekable waveform, quiet sections, and a bounded RMS/peak level suggestion.
- [x] SRT and WebVTT import and export, caption fade/rise and estimated karaoke, keyword highlighting, and caption reading with installed local voices.
- [x] Browser-supported on-device translation drafts with language-pack consent and authored per-word timing from supported WebVTT cues.
- [x] Multitrack transcription of clip audio and narration, with optional speech-model word timing and segment fallback.
- [ ] Integrated narration synthesis, voice transformation, advanced noise/loudness processing and licensed catalogs.

## 6 · Character experience

- [x] Studio crew reactions driven by imports, analysis, story planning, music, captions and video rendering. Independent generated sample project, basic walkthrough and completed film preview.
- [x] Contextual crew tips link to the relevant editing control, with distinct progress and celebration animations.

## 7 · Verification

- [x] Updated product, architecture, privacy and test documentation, with cross-browser regressions for backup compatibility and editor workflows.
- [x] Native Chromium smoke tests with the speech and visual model weights installed.
- [ ] Full large-media stress testing and verification with installed translation language packs.
