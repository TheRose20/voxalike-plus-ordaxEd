# Voxalike+OrdaxEd — Project Guide

## Purpose

**Voxalike+OrdaxEd** is an unofficial client-side mod for the
[Voxalike](https://voxalike.com) browser dubbing game. It runs on top of the
original website, uses the original game servers, and extends browser UI,
recording, and audio processing.

It is a fork of Voxalike+ 1.3.0. Never send audio or user data to third-party
services. The sole exception is one user-triggered GitHub API request from the
popup to check for updates.

## Collaboration Workflow

- Read this file and [DEV.md](DEV.md) before editing. Work from the source
  repository, not an unpacked extension or release ZIP/XPI; generated build
  instructions are not a substitute for the source guide.
- First inspect `git status --short`, `git branch --show-current`, and
  `git log -1` (full commit SHA). If Git is unavailable, say so; do not infer
  a branch or commit from a folder name or version.
- Preserve staged, unstaged, and untracked work, including parallel edits.
  Do not reset, clean, overwrite, blindly pull/rebase, or switch an existing
  task to a new base. Ask when ownership or the intended starting point is unclear.
- For a new task, agree on the development base branch and starting commit,
  then create a separate task branch from that base in a clean workspace.
  Do not assume a branch named `dev` exists. Continue existing work on its
  agreed branch; do not recreate or discard it.
- Deliver reviewable sources via a branch/PR, plus a build when requested;
  a release archive alone is not a source handoff. Offline fallback: exact
  source snapshot plus a Git bundle, as described in DEV.md. Do not commit
  or push without authorization.
- Report actual checks, failures, and skipped browser tests honestly. A
  successful build is not proof of live-site integration.

## Stack and Constraints

- Vanilla JavaScript; no npm packages, package manager, or transpilation.
- Chromium 111+ uses Manifest V3 with `background.service_worker`; Firefox
  128+ uses a generated manifest with `background.scripts`. Keep these distinct.
- Game scripts run in the `MAIN` world at `document_start` on
  `https://voxalike.com/*` and `https://www.voxalike.com/*`; the extension
  storage bridge runs separately in the `ISOLATED` world.
- The mod relies on Voxalike internal DOM, React/Fiber data, and network
  requests. Game-site updates can break individual features.
- Audio stays local and uses Web Audio API, AudioWorklet,
  OfflineAudioContext, Typed Arrays, and WebAssembly.
- Maintain Chromium 111+ and Firefox 128+ compatibility.

## Layout

```text
src/
  vxp-main/                  Main module source fragments
    bootstrap.js              Global VXP, utilities, settings, themes, event bus
    brand-logo.js             ROSE × ORDAX logo as a data URI (source: src/vxp-brand-logo.png)
    audio-dsp.js              DSP, track rendering, EQ, dynamics, classic denoise
    smart-align.js            smart «Авто»: split on pauses, global offset, per-phrase alignment
    choir.js                  «Хор» (толпа): doubles with own delay/pitch/timbre/drift, controlled by Spread
    air-distance.js           «Воздух» (high shelf + exciter) and «Расстояние» (HF/bass loss, early reflections, room) DSP
    score-features.js         Site score features (same algorithm as the site), /api/score + round tracking for studio auto-submit
    automation.js             Advanced mode: per-take effect curves over time (params.auto), blended from pre-rendered parameter levels; VX_AUTO_ENABLED lists active params
    automation-ui.js          Advanced mode window under the track (ghost waveform + editable curve)
    results-top.js            «Топ актёров» (average line score) panel left of the results card
    results-player.js         Results-screen player: hooks site AudioBufferSource.start, pause/seek bar, video follows audio clock, audio waits when video stalls (settings resultsPlayer, keepPlaying); also replay mode for the site's recorded webm and ignoring site pauses right after room-socket messages (VXP.wsAt)
    game-audio.js             Game hooks, microphone, Web Audio, capture, player
    track-editor.js           Segment model and canvas track editor
    ui-controls.js            CSS, reusable controls, meters, toasts
    recording-queue.js        Native recording, IndexedDB queue, auto-submit
    main-panel.js             Mod panel on the game page
    fx-studio.js              Advanced FX studio: EQ, compressor, limiter
    recording-studio.js       Studio window and advance-line recording
    player-stats-api.js       Lobby player stats and public module API
  vxp-storage-host.js         Extension background settings/image storage host
  vxp-mod-library-settings.js Isolated-world storage bridge
  vxp-bg.js                   Custom site backgrounds (extension IndexedDB)
  vxp-fx.js                   Offline voice-effector module
  vxp-room.js                 Offline automatic dereverberation
  vxp-denoise.src.js          Neural-denoise template
  models/                     GTCRN and RNNoise WASM models
extension/
  manifest.json               Chrome MV3 manifest and content-script order
  popup.html, popup.js, popup.css  Shared settings, backgrounds, backup, about/updates
  icons/                      Extension icons
scripts/
  build-main.js               Concatenates src/vxp-main fragments
  embed-models.js             Embeds WASM models as base64 in vxp-denoise.js
  make-firefox-manifest.js    Creates Firefox manifest
build.sh                      Builds Chrome ZIP and Firefox XPI
dist/                         Generated release artifacts
extension-build/              Generated unpacked Chrome extension
```

## Execution Order

`extension/manifest.json` is the source of truth for script order. MAIN scripts:

```text
vxp-main.js → vxp-bg.js → vxp-fx.js → vxp-denoise.js → vxp-room.js
→ vxp-lobby-shared.js → vxp-lobby.js → vxp-lobby-roles.js
→ vxp-lobby-role-chat.js → vxp-mod-library.js
```

`vxp-mod-library-settings.js` is a separate ISOLATED content script. It bridges
page preference/image requests to `vxp-storage-host.js` via runtime messaging;
the host is the authoritative extension backend, not a site iframe.

`vxp-main.js` is generated from `src/vxp-main/`. The explicit `files` array in
`scripts/build-main.js` defines fragment order and is a build contract.
Fragments share one scope after concatenation; they are not ES modules. Do not
reorder them without checking dependencies.

`bootstrap.js` creates `window.__VXP__`. The last main fragment exposes
`VXP.api` and `VXP.registerModule`. External modules register through this API;
if loaded early, they queue in `window.__VXP_PLUGINS__`.

## Key Systems

### Track Model and Editing

A take contains source samples, sample rate, placement, and segments. Editing
is non-destructive: segments reference the source buffer. Rendering happens
before playback and upload.

Features include offset/alignment, cutting, multi-select, dragging, deletion,
undo, punch recording, and loop playback.

### Audio Processing

The base track chain includes gain, pitch, speed, low-cut, classic denoise,
space, EQ, compressor, de-esser, and limiter. External modules add voice FX,
neural denoise, and room-echo removal.

Heavy processing runs offline on the main thread. Avoid redundant renders,
unnecessary `Float32Array` allocation, and bypass existing render/spectrum
caches only when necessary.

### Neural Denoise

`vxp-denoise.src.js` is a template. `scripts/embed-models.js` replaces
`@@MODEL:<name>@@` markers with base64 WASM data to create build-only
`vxp-denoise.js`. Never commit or manually edit embedded model data.

GTCRN and RNNoise operate at 48 kHz; the module resamples input and compensates
for each model's fixed latency.

### Microphone and Recording

The mod hooks/augments game Web Audio and microphone acquisition. Do not enable
browser AGC, noise suppression, or echo cancellation without a deliberate
change and manual testing.

The advance-recording queue is persistent IndexedDB data. Do not change its
schema or keys without a migration path for existing recordings.

### Backgrounds

`vxp-bg.js` uses the extension background host to store images and previews in
extension-origin IndexedDB `vxp-bg`. Revoke every newly created object URL with
`URL.revokeObjectURL` following the existing pattern.

## Storage

| Storage | Purpose |
|---|---|
| Extension `storage.local` | Theme, language, background, main/DSP, FX preset, lobby and mod-size color preferences |
| Extension-origin IndexedDB `vxp-bg` | Original background images and previews, owned by the background host |
| Site recording-queue IndexedDB | Saved advance-recorded lines; excluded from popup backups |

Popup Settings and About tabs share preferences with the mod and notify open
Voxalike tabs. Old site `localStorage` and background IndexedDB are not migrated.
Keep current extension keys backward compatible and validate stored/imported data.

Same-ID updates retain extension data; uninstalling removes it. The public
Chromium manifest `key` fixes ID `ngieooojhcehbfhpancjbdenjmhffple`. The Firefox
generator removes that key and sets ID
`voxalike-plus-ordaxed-storage@ordax.community`. Moving from an old ID is a clean
settings install, not an automatic storage migration.

Popup backup export/import uses local JSON containing settings and all images,
not recordings or folder bindings. Import replaces settings and adds images
without deleting existing images. Export before uninstalling; a backup from the
new popup can be imported into another installation.

The popup community Discord link is https://discord.gg/MxfUPQnJYu.

## Build and Validation

A full build requires Node.js and `zip`:

```bash
./build.sh
```

The script:

1. Checks for `zip` before clearing prior artifacts.
2. Runs `node --check` on source modules.
3. Concatenates `src/vxp-main/` into `build/<target>/vxp-main.js`.
4. Embeds WASM into `vxp-denoise.js`.
5. Creates Chromium and generated Firefox builds with distinct background manifests.
6. Packages reproducible ZIP/XPI archives and refreshes `extension-build/`.

Only extension builds are supported.

Chrome and Firefox builds include a generated `AGENTS.md` (from
`scripts/build-agents.md`) and `BUILD-INFO.json`, written by
`scripts/write-build-info.js` through `build.sh`. Build metadata contains only
`repository` (constant official URL
`https://github.com/TheRose20/voxalike-plus-ordaxEd`), `version`, `commit`
(full SHA or `null`), and `dirty` (boolean or `null`); no timestamps, branch
names, or local paths. When Git is unavailable, `commit` and `dirty` are
`null`. If `dirty` is `true`, the SHA alone does not describe the build:
request the exact sources, including uncommitted changes. Metadata does not
replace a source handoff. See [DEV.md](DEV.md).

Focused popup/storage tests:

```bash
node scripts/test-extension-storage.js
node scripts/test-popup.js
```

Manual live-browser tests in Chromium 111+ and Firefox 128+ are still required:
popup/tab synchronization, settings and images across restart/same-ID update,
backup round-trip, clean new-ID install, and live Voxalike integration.

For a focused main-module check:

```bash
node scripts/build-main.js build-main-check.js
node --check build-main-check.js
```

Delete `build-main-check.js` after checking. For standalone modules, run
`node --check <file>`.

## Change Rules

- Edit source under `src/`, `extension/`, and `scripts/`; documentation changes
  may edit root Markdown files. Do not manually edit `dist/`,
  `build/`, `extension-build/`, or generated `vxp-denoise.js`.
- When adding an external module, add it to `content_scripts[0].js` in
  `extension/manifest.json` and copy it in `build.sh`. Firefox generation
  derives its script order from the manifest.
- Keep `vxp-main.js` before modules that use `VXP.api`.
- Avoid third-party dependencies; the project intentionally uses standard
  Node.js build scripts only.
- Never send audio, settings, or personal data to external services.
- Use existing `tr(ru, en)` for all new user-facing strings.
- Manually test Voxalike integration on the live site; DOM/Fiber/network hooks
  have no automated coverage.
- Do not alter game requests, line-upload formats, or queue keys without
  understanding network-compatibility consequences.

## Documentation

- `README.md`: user-facing features and installation.
- `DEV.md`: practical Russian collaboration, source handoff, and build guide.
- `CONTRIBUTING.md`: issue reporting and contribution entry point.
- `CHANGELOG.md`: release history and notes.
- This file: technical map and working rules for contributors and coding agents.
