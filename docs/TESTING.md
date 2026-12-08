# Testing ClipMochi

Use Node.js 24 and install the locked dependencies first.

```sh
npm ci --ignore-scripts
npm run check
npx playwright install chromium firefox webkit
npm run test:e2e
```

On a fresh Linux runner use `npx playwright install --with-deps chromium firefox webkit` to install the browser system libraries. The GitHub workflow runs unit checks, builds the site and exercises the three Playwright engines. It does not deploy the application.

## What the suites exercise

- Vitest covers the legacy snapshot adapter, future schema rejection, portable binary backups, corrupted files, project history, debounced-text recovery, source-time math, transition bounds, export dimensions, subtitle timing, and starred clips.
- Playwright runs against the Vite output. It exercises the actual file input, shot editing, undo and redo, closing and reopening with IndexedDB, PNG export, codec-gated video export, named history, backup round trips, text recovery and invalid imports. Its images are generated test data. It also simulates a quota failure and verifies that a stale browser tab cannot overwrite a newer saved edit.

## Foundation check

On Windows with Node.js 24.13.1, all 15 Vitest tests passed and the Vite build succeeded. Playwright passed 14 tests across Chromium, Firefox and WebKit. The video recording test was skipped on Windows WebKit because its runtime lacked a supported canvas recording format. The same workflow exported a real video file in Chromium and Firefox. The build retains a separate classic intro script and reports a chunk-size warning for the existing Three.js mascot bundle.

The project still needs a repeatable large-media load test, browser quota and device capacity checks, visual comparison between preview and video output, and long-running checks for AI model downloads and effects. Supported output depends on runtime browser capabilities and media availability.
