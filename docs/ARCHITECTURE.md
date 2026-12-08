# ClipMochi architecture

This audit starts from `c8a0598`, the last verified live Studio release when the roadmap began. The editor is a static, browser-local application with three HTML entry points. `dist/index.html` runs the mascot intro and landing page. `dist/studio.html` loads the editor. `dist/projects.html` opens the project library. `.openai/hosting.json` points Sites at `dist/`.

## Running the development build

`npm run dev` serves the existing entry points through Vite. `npm run build` creates an independent build in `outputs/web`. The separate output lets developers test the bundle without replacing the source tree or changing the live Site configuration. The build copies the classic intro script to keep its early page initialization and includes the vendored Three.js license.

## Runtime responsibilities

- `app.mjs` owns current UI orchestration, a single shot sequence, playhead, project options, and the save queue. `shot-timing.mjs`, `shot-appearance.mjs`, `shot-transitions.mjs`, and `editor-text.mjs` supply shared drawing and timeline rules. PNG stills, preview, and video export use the Canvas compositor. Video recording depends on the browser's Canvas capture and MediaRecorder support.
- `creative-cuts.mjs`, `story-director.mjs`, `cut-review.mjs`, and `emotion-curve.mjs` implement cut planning, supported editing commands, review, and pacing. Dedicated workers load models for visual search, story ranking, and captions. Other frame analysis uses sampled Canvas pixels.
- `narration.mjs`, `beat-sync.mjs`, and `audio-export.mjs` handle Web Audio mixing, beat analysis, and offline WAV rendering. The browser may decode a supported video for playback but fail to extract its audio for offline rendering or transcription.
- `projects-store.mjs` persists sources as IndexedDB File objects. When a browser reports a Blob/File persistence failure, the store retries the same operation atomically with file bytes and metadata and reconstructs File objects on read. It updates project and summary records in one transaction and checks revisions before accepting a write. Named versions have their own store. `project/schema.mjs` versions snapshots separately from the IndexedDB schema. An older unversioned snapshot opens as schema 1 in memory and is stamped on its next write.
- `project/cut-history.mjs` owns snapshots for undoable shot edits. `project/text-recovery.mjs` journals pending project title and direction changes locally. The recovery module checks the last saved text before replaying a draft. Large binary files and full timeline edits depend on successful IndexedDB commits.
- `project/backup.mjs` packages the current cut, saved versions, and original media into a local `.clipmochi` file. The archive consists of a versioned header, a bounded JSON manifest, and raw file bytes. It validates sizes and asset references before importing. Imports detach asset bytes from the backup file and create a fresh project and version IDs in one IndexedDB transaction.

## Engineering risks and boundaries

- Preview and export use browser decoders on the main thread. Large clips, many simultaneous decoders, and high-resolution canvases can exhaust memory. A proxy pipeline and an export-engine split are future work. Silent WebM recordings request video-only codecs, which avoids a Firefox recorder stall with a declared but absent audio track.
- Real-time recording can be interrupted when the tab becomes hidden. Supported MIME types are detected at runtime. A positive codec capability check alone cannot guarantee that a particular file is decodable.
- IndexedDB depends on browser storage policy and quota. Source files stay available when users reopen a successfully saved project in the same browser profile and origin. The byte-buffer fallback requires enough memory to read affected sources. Backups are the transfer and recovery mechanism for a different origin or profile.
- The Editor still owns a number of direct setting mutations. The extracted shot history is a first step toward validated editor commands and a shared state store across future modes. Track and keyframe fields should be introduced alongside the composition engine that uses them.
- Preserve original media and existing object-store records throughout migrations. Keep the static host aligned with a verified release until a deployment change has been approved.
