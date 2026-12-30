# Local editor privacy

ClipMochi stores original files, edits, subtitles, audio settings and saved versions in IndexedDB on the current browser origin. Pending timeline, media metadata, titles, subtitles, and settings edits can also be held in local storage for recovery. The journal references saved sources by ID and contains no original file bytes. These stores are separate across browser profiles and site addresses.

The media analysis, caption, story and visual search paths in this build run on the device. AI workers may download libraries and model weights from their configured external hosts. The landing page and Studio can also request fonts. These network requests expose normal connection metadata to those hosts. The current code sends no project media, subtitle transcripts or search queries to those hosts for inference.

A `.clipmochi` backup contains original files, edits, captions, and saved versions when available. Keep it with the same care as the source media. Backup files are local downloads and use no encryption by default. Importing one creates a new local project.

The checked-in Sites manifest identifies the existing project and static directory. It contains no authentication credential. Keep credentials, private files and downloaded backups outside the repository. The GitHub test workflow uses generated sample images.

My Projects can archive a cut for later restoration. Permanent per-project deletion and cloud privacy controls are planned. Clearing the site's browser storage removes its local projects and pending text. Export a backup before clearing the browser data.

## Local color grading

Imported .cube LUTs are parsed on the device. Validated color table values become part of the project and travel with its portable backup and named versions.

Footage review transfers sampled pixels to a worker in the same browser. Quality metrics and visual fingerprints remain in a bounded session cache. Applied motion estimates are saved with project edits. Visual search asks for permission before it starts its model download.

Guided Milo proposals and B-roll matching run locally. Chronological drafts read JPEG date metadata only and label estimated ordering. Applied film direction becomes part of the project snapshot.

Editing preferences are opt-in. Only the preferred mood and frame are stored locally, and the profile can be deleted from Milo. Publishing copy and platform cuts stay local until the user chooses to share the exported files.

Microphone recording starts after browser permission and stays in the current project. Caption reading selects only voices reported by the browser as installed locally. The Studio sample uses images drawn on the device and creates an independent local project.

Caption translation checks the browser's on-device Translator API and asks for permission before downloading a language pack. Translation drafts remain in memory until accepted. [Chrome Translator documentation](https://developer.chrome.com/docs/ai/translator-api/)

A draft from a named version is a new local project containing that version's edits and source assets.

Timestamped export and mix peak analysis run in the browser. The MP4 muxer ships with the built app and needs no media uploads or encoder service.

Milo's follow-up clip ID and measured visual mood tags stay in browser memory for the current session. Speech recognition may download model files. Editing audio and generated caption text stay in the browser.
