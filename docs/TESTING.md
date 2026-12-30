# Testing ClipMochi

Use Node.js 24 and install the locked dependencies first.

```sh
npm ci --ignore-scripts
npm run check
npx playwright install chromium firefox webkit
npm run test:e2e
```

On a fresh Linux runner use `npx playwright install --with-deps chromium firefox webkit` to install the browser system libraries. The GitHub workflow installs Node dependencies, runs unit checks and builds the site, then runs all three browser engines in the official Playwright container pinned to the package version and image digest. It mounts a virtual PulseAudio output for the real Firefox audio capture test and uploads Playwright traces on failure. [Playwright container documentation](https://playwright.dev/docs/docker)

## What the suites exercise

- Vitest covers the legacy snapshot adapter, future schema rejection, portable binary backups, corrupted files, project history, debounced-text recovery, source-time math, transition bounds, export dimensions, subtitle timing, and starred clips.
- Playwright runs against the Vite output. It exercises the actual file input, shot editing, undo and redo across media, captions and audio, closing and reopening with IndexedDB, PNG export, codec-gated video export, named history, backup round trips and invalid imports. It also simulates a quota failure and interrupted writes, verifies that a stale tab cannot overwrite a newer save, and measures a 32 MiB source round trip. Its test media is generated.

## Foundation check

On Windows with Node.js 24.13.1, all 17 Vitest tests passed and the Vite build succeeded. Playwright passed 23 tests across Chromium, Firefox and WebKit. The video recording test was skipped on Windows WebKit because its runtime lacked a supported canvas recording format. The same workflow exported a real video file in Chromium and Firefox. The build retains a separate classic intro script and reports a chunk-size warning for the existing Three.js mascot bundle.

### 32 MiB storage measurement

One Windows test run used a small PNG padded with random bytes to exactly 32 MiB. The timings are end-to-end observations for that fixture under the local test runner. They include browser UI and file I/O and do not measure video decoding throughput or a storage capacity limit. Each backup retained the full source length and sampled trailing bytes.

- Chromium took 656 ms to import and save, 109 ms to reopen, 561 ms to save a title change, and 330 ms to produce and check the backup.
- Firefox took 276 ms to import and save, 216 ms to reopen, 133 ms to save a title change, and 413 ms to produce and check the backup.
- WebKit took 1,121 ms to import and save, 897 ms to reopen, 388 ms to save a title change, and 471 ms to produce and check the backup.

Testing multi-gigabyte video projects, device-specific quotas, visual parity between preview and video output, and long-running AI model and effects jobs remains open.

## Multitrack checks

The multitrack unit suite checks deterministic migration, stable IDs, source bounds, overlap and layer order, trimming and splitting, locking and mute, shared history, WAV timing, validation, backup audio, and revision-checked recovery.

The browser suite checks real drag and drop across rows, track reordering and visibility using Canvas pixels, lock and mute controls, trim and split, undo and redo, autosave, zoom on a narrow viewport, playback, and PNG export. A separate scenario opens a stored schema 1 project, attaches independent music, recovers an interrupted edit, imports a portable backup as a new project, and restores its named version. All fixtures are generated in isolated browser contexts.

The Milestone 2 Windows run passed all 24 unit tests and the production build with `npm run check`. Playwright passed 29 cases with `npm run test:e2e -- --workers=3` across Chromium, Firefox and WebKit. Windows WebKit skipped the existing video recording case because its runtime reported no supported canvas recording format. A Chromium run exposed an empty recording in sequential mode. The exporter now requests a first frame and, in Auto mode, retries with another available format when the first recording is empty. The final run exported non-empty video in Chromium and Firefox.

## Multitrack export and animation checks

Unit tests exercise all five easing modes, migration from schema 2, independent animation data after splitting, stable source times and easing after a trim, key deletion and retiming, overlap limits, and audio gain. Browser tests use generated pictures and tones. They compare PNG samples to preview pixels at the same timeline timestamp, exercise drag and resize, undo, redo, reload and backed-up keyframes, and check the WAV header, duration, signal levels, and muted intervals. On browsers with Canvas recording, the suite records multitrack video with an audio track. Encoder mocks verify restart from the first frame, fallback after empty output or an encoder error, and track cleanup after cancellation or a visibility change.

On Windows with Node.js 24, `npm run check` passed 34 unit tests and the production build. `npm run test:e2e -- --workers=3 --timeout=90000` passed 39 cases across Chromium, Firefox and WebKit. Windows WebKit skipped two native video recording cases and one offline WAV case because its runtime lacked the required capabilities. Both Chromium and Firefox produced video with an audio stream and a non-silent WAV. The longer local deadline accommodated Firefox runs that exceeded the default deadline under browser load.

## Phase F checks

The initial Linux run timed out waiting for the Firefox export download. The pinned-container reproduction showed `AudioContext.resume()` still pending in the suspended state before the recorder was created. The isolation run with a virtual audio sink passed the real Firefox export and the new cancellation and startup deadline case. It passed 43 Playwright cases and skipped two codec-dependent cases. [Initial failure](https://github.com/Dhruvi0708/ClipMochi/actions/runs/49107565075) · [Instrumented reproduction](https://github.com/Dhruvi0708/ClipMochi/actions/runs/49109072119) · [Reliability check](https://github.com/Dhruvi0708/ClipMochi/actions/runs/49109646261)

Phase F uses a generated, silent VP9 fixture with red and blue frames to check native seeks and video export without private media. The browser test probes actual decoding because a reported codec capability can differ from runtime decoding. Mask tests compare preview and PNG pixels, check the feathered edge and verify a named version. Retiming tests check source-bound validation, curve integration, keyframe continuity through reverse trims and splits, and portable backup restoration.

The complete Phase F Windows run passed 40 unit tests and the production build with `npm run check`. Playwright passed 47 cases with `npm run test:e2e -- --workers=3 --timeout=90000`. Windows WebKit skipped two native video recording cases, one offline WAV case and the native VP9 fixture case. Chromium and Firefox verified the reversed clip's masked video export and restored the original media and edit data from a portable backup.

## Phase G preview benchmark

Measured on Windows build 26300 with an Intel Core i5-11400H, 12 logical processors and 15.7 GiB of RAM. The browser was headless Playwright Chromium 159.0.8154.6. The silent generated fixture is a four-second, 1280 × 720 VP9 WebM at 24 fps with a 48-frame keyframe interval. Its source size is 16,963,190 bytes. The two-layer case used the same fixture under two asset IDs. The generated 360p proxy sampled at 15 fps, took 10.44 seconds to build and occupied 2,405,855 bytes.

The harness timed sequential awaited calls into the same multitrack renderer on a 960 × 540 Canvas. Each scenario repeated its timestamp list four times from an empty decoded cache. Baseline used the original renderer at `05ce0c5`. The proxy run used a completed proxy and included frame decoding and cache hits. Timings measure renderer calls, not browser display or end-to-end playback FPS. A call over 33.3 ms exceeds one nominal 30 fps interval.

| Scenario | Samples | Median before → after | P95 before → after | Calls over 33.3 ms before → after | Original seeks before → after |
|---|---:|---:|---:|---:|---:|
| Nonlocal scrubs | 24 | 141.7 → 0.1 ms | 369.2 → 12.3 ms | 24 → 1 | 24 → 0 |
| Reverse | 32 | 266.6 → 0.1 ms | 402.9 → 3.7 ms | 32 → 0 | 32 → 0 |
| Speed ramp | 32 | 91.9 → <0.1 ms | 147.6 → 6.2 ms | 31 → 1 | 31 → 0 |
| Two overlapping layers | 32 | 193.2 → 0.1 ms | 333.9 → 6.0 ms | 31 → 1 | 62 → 0 |

The benchmark reflects repeat access to this fixture and its cached previews. Other codecs, longer timelines, cold storage loads and physical display latency need separate measurements. Browser tests verify real local proxy generation and persistence with generated video, reverse and ramp timing, mask preview and original PNG consistency, cancellation, storage quota fallback, and portable backups. Unit tests verify quality selection, sample timing, orientation, cache identity and eviction.

The initial Linux WebKit trace reached 100% generation and timed out before the IndexedDB save completed. The regression test checks that the store contains packed JPEG data with valid frame offsets, then verifies that Studio decodes a restored proxy frame after reloading. The test keeps its original generation deadline. [Initial WebKit failure](https://github.com/Dhruvi0708/ClipMochi/actions/runs/50236586273)

## Multitrack transitions and grading

Generated red and blue photos check dissolve and dip-to-black pixels, preview and PNG parity, undo and redo, and transition and grade metadata in portable backups. The focused Playwright test passed in Chromium, Firefox and WebKit. Unit tests cover transition timing, overlap invalidation, LUT interpolation and validation, color grading with alpha, and long-proxy sampling bounds.

The browser regression also adds an animated two-photo collage to the cut and undoes the operation. A generated PCM WAV with a known silent interval checks quiet-range detection, preview seeking, a reversible non-ripple cut, clip boundary shortcuts and preservation of the original audio in a portable backup.

Footage analysis tests measure synthetic image patterns and known translations. A browser regression analyzes a generated photo through the actual worker, applies a cut-review exposure suggestion and a focus estimate, and checks portable backup and undo behavior.

A guided-planning scenario verifies storyboard reordering, confirmation, undo and locked-track rejection. Unit coverage exercises safe command recognition, source matching and JPEG date metadata. On the local Windows machine, a Node-only synthetic microbenchmark across 12 trials measured a 5.35 ms p95 for 32 analysis frames and a 31.56 ms p95 for primary grading of a 720p pixel buffer. These measurements exclude browser decoding, Canvas transfers and presentation.

The sample walkthrough opens a separate project, checks reduced motion, imports and re-exports WebVTT, backs up caption style, and verifies that the original project still opens. The generated WAV regression checks waveform, level suggestion, cut boundaries and undo. Native microphone permission and installed voices depend on the device.

Timestamped video tests encode two generated color shots and check decoded pixels at both timestamps. The MP4 tests demux the downloaded file and decode its H.264 packets directly, which avoids depending on paused media element readback in headless WebKit. Native tests probe the required encoder configuration. The separate fallback scenario verifies real-time recording retains an audio track.

The timestamped audio tests export a generated narration clip with a known timeline offset. They decode both containers on supported browsers and measure opening and closing silence, active audio and duration. Chromium on Windows exercised H.264 with AAC. Firefox on Windows exercised both video formats and Opus audio. Unit tests cover stereo clipping counts and an intersample overload with no clipped samples.

The translation test stubs the browser provider to verify the model-download consent, draft confirmation and undo flow across all engines. Unit tests cover round trips of authored WebVTT word timing. Language-pack and visual-model inference depends on installed browser capabilities and is outside these tests.

The title-card regression verifies timeline and caption alignment, supplied word timing in portable backups, undo, and opening a separate draft from a saved version. On the local Windows machine, a synthetic Node benchmark scanned 2,000 playhead positions across four tracks with 12,000 total clips. Active-clip lookup p95 fell from 0.264 ms to 0.007 ms, with 7.43 ms of one-time index construction. Both samplers returned 7,219 active samples in total. The benchmark excludes media decoding, Canvas rendering and whole-project memory.

Two Linux Chromium runs retried the reverse scrub after clearing proxies. The reduced-resolution original fallback now observes video-frame presentation after seeking before it caches a decoded frame. Proxy hits use their existing image decoder path.

Pacing and audio-review regressions cover preset preview and undo, music gain at cut-relative positions, measured peak seek, and music-balance suggestions with track locks and mute.

Milo's regression samples both sides of a rendered proposal comparison and verifies that a follow-up command resolves the prior clip from session context. The footage and sample regressions cover mood search and contextual tip focus. The caption regression uses a generated tone and a controlled speech-worker response to verify offline audio input, VTT word timing, backups and undo. If offline audio is unavailable, it verifies the error and editor recovery. A separate Windows Chromium run loaded the actual Whisper weights, transcribed a generated English WAV and returned aligned word timings.

Reference transition fixtures exercise a dark dip, separated image changes and rejection of sparse samples. B-roll fixtures check matching with consented tags and preserve the same unused-source filter. In a native Windows Chromium smoke test, the consented CLIP model ranked a generated red circle ahead of a generated blue square for a matching text query.
