# Feature status

This inventory distinguishes working entry points seen in the source from capabilities covered by automated tests. For the test commands and their scope, see [TESTING.md](TESTING.md).

## Available in the editor

- Pastel landing page with an animated, skippable opening, scroll-linked filmstrip, reactive 3D mascots, runaway stars, pointer ripples and reduced-motion handling.
- Browser-local Studio and My Projects pages. The library supports thumbnails, source preview, exact duplicate detection, media renaming, folders and filtering.
- Rough cuts, editing presets, must-include clips, a story proposal and storyboard, alternate cuts, single-shot replacement and the Emotion Curve.
- Timeline scrubbing, drag and drop, split, trim and reorder. Undo and redo cover timeline, media, captions, audio and settings edits within the Studio session. Shot controls include transforms, speed presets, picture styling and photo motion.
- Straight cuts, fade, dissolve and wipe. The dissolve and wipe use a held outgoing image at a cut.
- Music upload, beat markers and snapping, voice-over, ducking, speech cleanup, subtitle generation and editing, and SRT/VTT delivery.
- Local projects, named versions, compare, restore, archive and duplicate. The foundation adds versioned snapshots, revision-checked edit recovery for saved sources and a project backup file containing original sources and saved versions.
- Video export in browser-supported MP4 or WebM, audio mix export as WAV, and PNG frame export. The current interface offers 480p, 720p and 1080p options.
- The Milestone 2 branch adds a separate multitrack cut initialized from the existing sequential cut. Editable video, photo, overlay, text, music and narration rows support overlapping clips, drag or numeric positioning, trim, split, row reorder, lock, mute, visibility, timeline zoom and synchronized scrubbing. The shared history, autosave, recovery, named versions and portable backups include multitrack edits.
- Multitrack playback, PNG and supported MP4/WebM export use the same frame renderer. Preview, video and WAV share audio timings, mute, gains and fades. Visual clips support picture-in-picture dragging, resize handles, rotation, layout presets, alignment guides and opacity. The inspector shows editable position, scale, rotation, opacity and volume keyframes with easing and hold interpolation.
- Multitrack clips support rectangle and ellipse masks with editing handles, position, size, rotation and feathering. Videos support reverse playback and editable speed ramps from 0.25× to 4×. These edits use the shared preview and export compositor.
- Preview Performance offers Auto, Original, Balanced and Performance. Studio can generate local 360p and 540p frame proxies for videos up to five minutes, using sparse samples after 60 seconds. It reuses decoded frames and shows cache size, generation progress and errors. Exports use the original footage.
- Multitrack transitions include cross-dissolve, dip to black, slide, push, zoom, blur, directional wipe and flash. The incoming clip inspector controls duration, easing, direction and optional source-audio crossfade.
- Multitrack color grading includes primary adjustments, RGB curves, three tonal color controls, built-in presets and local import of standard-domain 3D .cube LUTs up to 17³.
- The clip inspector offers measured photo enhancement, solid-color background keying and estimated quiet-range cuts on supported audio. Animated photo collages create editable keyframes on overlay tracks. Focused clips support boundary seeking, trim-to-playhead, and finer movement shortcuts.
- Local footage review estimates brightness, softness, global motion and scene changes from bounded samples. It can compare analyzed source fingerprints and feed cut-review suggestions. Short clips support sampled camera-motion stabilization, and source-time focus estimates can reframe photo and video layers.
- Milo Film Director adds guided local storyboards, editable order, source previews, confirmed timeline commands, and an optional capture-order draft. In Co-Pilot, “suggest B-roll” matches the current caption to unused sources by name and notes.
- Multitrack recordings add narration at the playhead. Clip audio review shows a seekable waveform and an optional volume correction. Captions support WebVTT import, fade and rise, estimated karaoke highlighting for Latin text, and installed local voice previews.
- Studio's crew reflects real import, analysis and rendering progress, opens an independent sample cut, and can preview a finished video.
- Multitrack cuts up to two minutes can export with explicit timestamps using VP8 and optional Opus in WebM, or H.264 and optional AAC in MP4. Studio reports codec or export failures and attempts real-time recording when the selected format supports it.
- Rendered-mix review reports sample clipping, estimated true peak in dBTP, and seek points for both peaks.
- Milo can render before/after frames for a multitrack proposal and resolve follow-up edits to its last edited clip in the same session.
- Footage review reports searchable light and palette estimates. Multitrack captioning can estimate word timings from speech in narration and clip audio on supported browsers.
- Milo can use consented visual tags in B-roll suggestions and estimate straight cuts or dips through black in short reference clips.
- Cut review can render the post-compressor audio mix locally, measure sample peaks and full-scale frames, and seek to the results.
- Milo can draft from sampled reference color and scene intervals, and remember accepted mood and frame preferences by opt-in. The Social Media Kit creates independent copies for different aspect ratios and exports editable publishing notes and the current frame.
- Optional visual tags use the existing local embedding model after download consent. Caption translation drafts use the installed browser Translator API when the selected language pair is supported. Supported WebVTT cue timestamps drive karaoke highlighting, and untimed words use an explicitly estimated animation.
- Multitrack title cards can insert an intro and outro as one edit. The intro preserves synchronization by moving clips, captions, and supplied word timing together. Named versions can open as independent local drafts.

## Partial implementations

- Scene and highlight analysis uses sampled frames and basic brightness, detail and frame-change metrics. Visual search uses image and text embeddings. Story planning ranks available metadata and clip descriptions. The editor has no general activity tagging, shake estimation or full quality audit.
- Milo supports guided story planning, confirmed proposals and a limited registry of edit commands. Persistent conversation, rendered proposal comparisons and provider integration remain open.
- Saved versions preserve project snapshots. Per-session edit history has a 30-step limit. A newly added file needs an IndexedDB commit before it can be recovered after an interruption.
- The homepage and Studio use the animated crew. More contextual lessons and richer character choreography remain open.
- Real-time exports can drop late frames, and available formats and audio decoding depend on browser codec support. Reversed and ramped video clips mute their source audio. Independent music and narration remain available. Sequential mode provides basic transitions, rough-cut tools and speech transcription.

## Planned

Advanced effects and encoding, broader footage understanding, guided Milo, reusable templates, cloud accounts, background rendering, collaboration and public-launch work are tracked in [ROADMAP.md](ROADMAP.md).
- Emotion Curve presets preview pacing, fades, and music intensity before applying the curve. The multitrack mixer follows the applied music curve. Cut review can point to near-full-scale source peaks, possible music masking over scanned narration, and estimated visual focus near frame edges.
