# dsh-plugin-notify-sounds

[![awesome · DSH plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)
[![Listed on dsh-plugin.org](https://dsh-plugin.org/badges/listed.svg)](https://dsh-plugin.org/plugins/billcx330/dsh-plugin-notify-sounds)
[![DeepSeek Harness plugin](https://img.shields.io/badge/dsh-plugin-8b5cf6.svg)](https://github.com/deepseek-ai/deepseek-harness)
[![npm version](https://img.shields.io/npm/v/dsh-plugin-notify-sounds.svg)](https://www.npmjs.com/package/dsh-plugin-notify-sounds)
[![npm downloads](https://img.shields.io/npm/dm/dsh-plugin-notify-sounds.svg)](https://www.npmjs.com/package/dsh-plugin-notify-sounds)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

English | [中文](README.zh.md)

**A soft chime when the agent is waiting for you — or when it is done.**

Walk away from the window without missing anything: an OS notification whether the window is minimised, covered, or merely unfocused (**click it to jump back**), and — while the page is hidden — a "Waiting for you" / "Finished" mark on the window title (the taskbar on Windows; the Window menu, Mission Control and the Dock's window list on macOS). Once you have seen it, the plugin goes quiet — it will not nag you like an alarm clock.

**Install**: DSH → **Plugins** in the left sidebar → Add plugin, paste the line below (keep the version — a release younger than 24 hours is resolved back to the previous one by pnpm's `minimumReleaseAge`) and press **Install**:

```
dsh-plugin-notify-sounds@1.9.9
```

---

## 🎨 Consistent with DSH's design language

Every visual detail of the settings section comes from DSH's own design system: row geometry, dividers, type sizes and spacing use the official design tokens, the sound picker reproduces the official `Menu` dropdown's styling and keyboard behavior, the icons use the same artwork family, and the layout follows the native text-left, control-right row shape. The controls are implemented inside the plugin instead of importing DSH's unstable Client packages, so a DSH update cannot blank the section. Installing it does not introduce a visually disjoint third-party block into your settings.

## ✨ What it can do

| What | What you get |
|---|---|
| **Your decision is needed** | A chime when the agent raises an approval, a plan review, or a question — separate sounds for approvals and questions |
| **Task finished** | A chime when a session goes from running to idle |
| **Aware even when you are away** | An OS notification whenever the window is minimised, covered, or merely unfocused (body is the approval reason or the question itself; **click to return to the window**); while the page is hidden, a mark on the window title too (the taskbar on Windows; the Window menu, Mission Control and the Dock's window list on macOS) |
| **Missed it? It reminds again** | Unanswered decisions re-ping every 1/5/15/30 minutes — and **stop for good once you have seen them**, even if you switch away again |
| **Only what you care about** | Sub-agents (background tasks) are completely silent by default — only your own conversation is announced |
| **Quiet when it should be** | Quiet hours (e.g. 22:00–08:00, wrapping past midnight), notify-only-when-away, and a master switch |
| **Your sound, your way** | Nine built-in sounds, levelled to each other; **up to three of your own clips**, named and assignable to any alert (mp3 / wav / ogg / m4a / flac, up to 15s and 3 MB each); volume — each feature with its own toggle |
| **Update checks** | Checks npm and its mainland mirror in parallel for a newer version and gives the shortest route for your DSH version: **0.2.2 and later update in place from the Plugins panel**; 0.2.1 and earlier get the uninstall-and-add steps; a web profile gets the command line. A failed check lists what each source reported, and the row also flags when the running version differs from the one the profile's lockfile records |

## 💡 Why

DSH tells you things visually — status dots, sidebar marks. The moment you switch to another window, you can neither see nor hear anything, while the agent may be stuck waiting for one sentence from you.

This plugin turns "it is waiting for you" and "it is done" into sound. With system notifications and the title mark you know what happened even while away; and once you come back and see it, it goes quiet — the repeat reminder only chases decisions you have **never** seen.

## 🔔 Sounds

Bell · Chime · Ding · Drop · Pulse · Arc · Coin · Success · Knock — nine built-in sounds, all synthesized live with Web Audio: no audio files, no network requests.

Or upload your own audio (mp3 / wav / ogg / m4a / flac, up to 15s and 3 MB each, validated and loudness-normalized), or pick "None" for notifications only. Each trigger (approval / question / completion) gets its own sound, with preview right in the settings.

## ⚙️ Settings

Settings → **Sounds** (between General and Models). In DSH 0.4 the same settings page also appears directly on the **Plugins** page in this plugin's **Settings** tab (and via the component row's **Configure** page), all sharing one configuration. Every feature has its own toggle, styled exactly like DSH's own preference pages:

master switch and volume · per-trigger sounds with preview · sub-agent alerts · goal-final-only alerts · system notifications · window title alert · repeat interval · quiet hours · away-only mode · up to three named clips of your own · update checks (upgrades happen in the Plugins panel)

Out of the box only sounds are on: master switch on at volume 30, with Bell for approvals, Chime for questions and Ding for completion. System notifications, the window title alert, repeat reminders, quiet hours, away-only mode, goal-final-only alerts and sub-agent alerts are off by default; automatic update checks are on.

Everything applies immediately — no restart needed.

## 📦 Install

### 🖱️ Simplest: two clicks inside DSH (recommended)

1. In DSH open the **Plugins** panel in the left sidebar and press **Add plugin**;
2. Paste the package name **with a version** (this plugin is published on [npm](https://www.npmjs.com/package/dsh-plugin-notify-sounds)):

   ```
   dsh-plugin-notify-sounds@1.9.9
   ```

   Do not drop the version: pnpm's `minimumReleaseAge` policy keeps a release younger than 24 hours out of automatic resolution, so the bare name resolves to the previous one. The current version is on [npm](https://www.npmjs.com/package/dsh-plugin-notify-sounds?activeTab=versions) and in [Releases](https://github.com/BillCx330/dsh-plugin-notify-sounds/releases).
   (The GitHub repository address `https://github.com/BillCx330/dsh-plugin-notify-sounds` or a local directory path work too, but neither pins a version.)
3. Press **Install**, then **restart DSH** once.

The "install source" dropdown above the box picks the download mirror (mainland China mirror by default; leave it alone unless downloads are slow). DSH warns that a plugin runs with your permissions — this one only reads session state and plays sounds locally. Its only outbound requests are the update check, which asks npm and its mainland mirror in parallel (automatic checks run at most once a day and can be switched off in Settings; clicking **Check now** sends a request on demand); clicking a notification asks **your own DSH** to raise the window, and nothing else leaves the machine.

### ⬆️ Upgrading

**Upgrades are installed by the package manager**, so the profile's lockfile moves with the files — a DSH plugin cannot install its own update durably (the manager refuses a package that is already declared, and its remove-then-install step unloads the very code that would finish the install). The plugin therefore only *checks*, and tells you where to install:

- **0.2.2 and later**: **Plugins** in the sidebar → the row shows its version state, click update (no uninstall-and-add).
- **0.2.1 and earlier**: **Plugins** in the left sidebar → uninstall this plugin under *Installed plugins* → **Add plugin** → paste `dsh-plugin-notify-sounds@<version>` → Install → restart DSH. (Keep the version: pnpm's `minimumReleaseAge` policy keeps a freshly published version out of automatic resolution for its first 24 hours, so the bare name can resolve to the previous release.)
- **On a `web` profile**: `dsh plugin --profile <your profile> add dsh-plugin-notify-sounds@<version>`.

Uninstalling keeps your settings: preferences and uploaded audio live in the profile (`cordis.patch.yml` and `notify-sounds/sounds/`), so a reinstall restores them — including a clip migrated out of a pre-1.9.0 install. To reclaim the disk space instead, delete `notify-sounds/sounds/` from the profile yourself.

The update row also warns when the running version differs from the version recorded in the profile's lockfile — the state left behind by the pre-1.8.0 self-updater. One reinstall through the package manager fixes it for good.

### 🛠️ Other ways

**Command line** — one command against the profile you actually use:

```sh
dsh plugin --profile <your profile> add github:BillCx330/dsh-plugin-notify-sounds
```

(A Git install follows the repository's default branch and pins no version; use `package@version` above when the install has to be reproducible.)

**Release archive** — download the `.tgz` from [Releases](https://github.com/BillCx330/dsh-plugin-notify-sounds/releases) and install it by its **path on disk**:

```sh
dsh plugin --profile <your profile> add ./dsh-plugin-notify-sounds-1.9.9.tgz
```

(`dsh plugin add` hands its argument straight to the package manager, so it takes a local file path — a download URL will not work.)

**Local directory** — for development or trying unreleased changes:

```sh
dsh plugin --profile <your profile> add ./dsh-plugin-notify-sounds
```

**By hand** — add `"dsh-plugin-notify-sounds": "github:BillCx330/dsh-plugin-notify-sounds"` to `dependencies` in the profile's `package.json`, append `"dsh-plugin-notify-sounds"` to `dsh.profile.bundles`, then run a package install (e.g. `pnpm install`) in the profile directory so the dependency lands in `node_modules`.

The command line writes `dsh.profile.bundles` and installs the dependency for you. The package ships prebuilt artifacts and declares no lifecycle scripts, so nothing is built at install time. **Restart DSH** after installing (everyday upgrades that touch only the client half hot-reload).

## ⚠️ Known limitations

- **Where custom audio lives**: each file is stored by content hash under `profiles/<profile>/notify-sounds/sounds/<sha256>.<ext>`, and the config keeps only its name. **Back up (or move) the whole profile directory** — copying `cordis.patch.yml` alone does not carry the audio. Uninstalling does not delete saved preferences or custom audio (up to three files); delete `notify-sounds/sounds/` from the profile yourself to reclaim the space.
- **Hand-edited config**: preferences live in the profile's `cordis.patch.yml`; values must match the schema (volume 0–100, a preset id, `HH:MM` times) or the plugin declines to load — just fix the value. The settings UI only ever writes valid values.
- **Upgrades are installed by the package manager, not by the plugin**: 1.8.0 removed the self-installer (writing files in place never updated the profile's lockfile, so the next plugin install silently restored the old version). The update row still checks npm and its mainland mirror and reports a newer version, then gives the shortest route for your DSH version: **0.2.2 and later click Update in the Plugins panel**; 0.2.1 and earlier uninstall and add again; a web profile runs `dsh plugin add`.
- **Versions up to 1.7.0** reach 1.8.0 through their own updater (1.8.0 keeps the same seven filenames), but that arrival is not registered with pnpm: reinstall once through the package manager as above and every later upgrade stays in place. **Versions up to 1.6.9** cannot install a release that adds a file — their fixed seven-file whitelist refuses it safely. Since 1.9.9 ships `locale/`, `docs/` and `icon.svg` for the plugin page, those very old installs must reinstall once through the package manager instead of self-updating; the installed version keeps working until then.
- **Multiple windows** elect one page to speak (since 1.7.0): sounds, system notifications and repeat reminders therefore fire once for the whole GUI, not once per window. Title marks stay per-window, because each window has its own title. If the speaking page closes, another takes over immediately; after a crash, within about 15–20 seconds.
- **Where the macOS title mark shows up**: the Desktop hides the title-bar text by the platform's own convention (`titleBarStyle: "hiddenInset"`), so the mark is not drawn on the bar. It is still the window's real title, so it appears in the Window menu, the Mission Control / App Exposé window labels, and the Dock icon's window list ("Waiting for you <session> — DeepSeek Harness"). The switch works as usual, and the settings row says where to look; "Finished" is still unread news and retires when you return.
- **Click-to-return** is fully implemented and tested on Windows; macOS / Linux fall back to the system deep link and are unverified.
- **A click is slower when the window was closed to the tray**: that case goes through the deep link so Electron can `show()` the window itself (otherwise the frame comes back while the page stays paused) — about 0.5–1.5s slower. On the welcome screen the deep link may do nothing.
- **Third-party desktop wrappers** (e.g. DSH NEXT) register no `dsh://` protocol and expose no focus API, so clicking a notification cannot return you to the window there — the gap is on the host side, not something a plugin can close.
- **The window is found by its title** — deliberately without inspecting other processes (that trips security software). If DSH ever changes its title format, click-to-return silently stops working; sounds and notifications are unaffected.
- **Compatibility**: DSH 0.2.1 through 0.4.x (declared in `engines.dsh` as `>=0.2.1-0 <0.5.0-0`, which also admits prereleases such as 0.4.0-rc.2). The icon, localized title/description and Overview guide are read by DSH 0.4 without enabling the plugin; older shells ignore them.
- **The nav glyph** uses the `settings.section.icon` slot on 0.2.2 and later; on 0.2.1 (which has no such slot) it falls back to the official gear — cosmetic only.
- **Plugin page metadata**: `icon.svg`, `locale/en.json` and `locale/zh.json` provide the localized plugin title/description and icon; `docs/DETAIL.md` / `docs/DETAIL.zh.md` provide the quick-start guide shown in the plugin details page's Overview tab. None of it is available on shells older than 0.4.
- **Notification permission** is granted on the Desktop; under restrictive policies the row shows how to allow it manually, everything else keeps working.
- **macOS system notifications**: the desktop shell grants every permission request, so settings always say "granted" — whether a banner actually appears is up to macOS (System Settings → Notifications → DeepSeek Harness), and unsigned development builds may fail silently. "It says granted but nothing shows" is usually not this plugin.
- **Upgrading from v1.0.0**: since v1.1.0 approvals and questions are separate tracks, so questions default to "Chime" instead of "Bell" — change it back in settings if you prefer.

## 🧩 Design notes

For anyone hacking on the code (exact details live in the source comments):

- **Triggers never touch the event waterfall**: approval/question requests are waterfall events that a late listener can miss, so this plugin reads `uiSession.sessionStatus` (the same aggregated pending/running facts the sidebar status dots use) and just observes.
- **Repeat cadence**: unanswered decisions are checked every 15s; **seen means done** — appearing while you are at the window, or coming back to it, ends the reminders for good (switching away does not re-arm); a new question replacing an old one resets the timer. A reminder that comes due during quiet hours is dropped rather than deferred.
- **Click-to-return**: a renderer cannot raise an OS window, so a click POSTs to the Host's fenced `/notify-sounds/focus` route and the Host raises it. On Windows the Host calls `user32.dll` through DSH's own bundled `koffi` (no new dependency, window calls only, no PowerShell — that shape trips security software and gets blamed on DSH); Desktop vs browser is derived from the `Origin` header, so a browser click never drags the Desktop window forward.
- **Notification collapsing**: the `tag` is not handed to the platform (a superseded toast swallows clicks aimed at it); the plugin closes the old notification itself and holds every generation's object so a late click always has a handler.
- **Title mark**: prefix add/remove only, so DSH's own title management is untouched; the written prefix is remembered verbatim, so a language switch neither stacks nor leaks it. "Finished" is unread news — set by a finish that happens while the page is hidden, retired when you return — not a standing idle fact, so it does not reappear on every later switch-away. The macOS Desktop draws no title-bar text by the platform's convention, so the same mark is read from the Window menu, Mission Control and the Dock's window list (see Known limitations); the switch stays available there and only the row's copy says where to look.
- **Quiet hours mean forgotten, not queued**: a decision or finish that arrives during the quiet range is not recorded at all — no sound, no notification, no title mark — and nothing that was missed overnight is delivered when the window ends.
- **Cooldown and robustness**: the same trigger does not fire twice within 2s for the same session (a second conversation's decision still rings); volume is guarded with `Number.isFinite` (a hand-edited `.nan` falls back to the default); a refused write snaps the control back and shows an error row; toggles disable mid-write against double-tap races.
- **The volume slider** is uncontrolled: dragging paints one CSS custom property and only the release commits, so it never stutters or snaps back.
- **Theme and layout**: `--dsw-alias-*` tokens throughout, section and row geometry copied from the official preference pages; sound pickers implement the same compact dropdown locally so nothing scrolls sideways and no unstable Client package is imported.

## 🧪 Development

From a repository checkout, the test suite needs no DSH installation or network access — the Host suite uses the real schema library, and the Client suite runs against a stubbed Module Loader and DOM. CI runs it on Node.js 24 and 26:

```sh
npm install
npm test
```

## 📜 Changelog

- **v1.9.9** (2026-12-29) **DSH 0.4 compatibility, route/storage hardening, and plugin-convention cleanup.** (1) DSH 0.4 compatibility: the renamed session-status service (`uiSession:sessionStatus`) is requested alongside the old spelling with a single watcher; the goal-phase route reads the full Host goal state (including `failure`/error flags and released projection units) through the session's read-only view and falls back to `getProjections`/`stateOf`, so a failed replay or unloaded projection is no longer mistaken for an active goal; unreadable projections return HTTP 500; the Client polls a genuinely active goal on a stepped 2s / 10s / 30s backoff (with a 24-hour leak guard), gives up silently only after 30 minutes of consecutive failed reads instead of chiming a false completion, and re-checks immediately when you return to the page; the settings page also registers into `plugins.bundle.settings` (the Plugins page's Settings tab and the component row's Configure page) with duplicate DOM ids fixed and alias-aware row matching; closed picker lists carry `display:none`. (2) Security and Host robustness: all four routes require an owner Principal on 0.4 Peer admissions and fail closed on malformed or errored admissions; profile resolution uses `profileContext` (whose name takes precedence over env; a source checkout with a lockfile is no longer mistaken for a profile) and understands `file:` / `link:` installs including pnpm v9 importer blocks; sound storage is fully async, returns JSON errors with proper 413/415/500/503 statuses, writes unique temp files with cleanup and Windows retries, caps reads/uploads and serves `private, immutable` cache headers; update checks are single-flight with streamed size limits and cancel failed response bodies; the Windows window raise distinguishes not-attempted/failed/succeeded and only retries real failures; title reading retries growing titles and trims NUL padding; version parsing/comparison is strict; `volumeRev` is restricted to integers 0..1. (3) Client behavior: a suspended AudioContext drops triggers instead of queueing a delayed burst, while a preview clicked during a gesture's pending resume waits for it; preview playback is isolated from real alerts; turning sub-agent alerts off clears pending reminders, watchers and title marks; a visible-but-unfocused window no longer counts as seen (only a visible, focused window counts; an unfocused window stays unseen and keeps reminding); audio-engine construction failures are contained and retried on the next activation; leader election works without BroadcastChannel, falls back to self-leading when storage cannot be written, and cleans up; custom-audio migration rolls back on failure and stops after disposal, and removing a clip writes its resets atomically when supported or rolls them back; notification permission handles default/constructor failure, retries and updates its hint live; volume migration commits marker and value together; all switches share one async busy guard without dropping focus; stale rename responses no longer clobber newer edits; the update row announces status in one live region and ignores stale responses; the volume slider exposes value text and descriptions; custom-audio copy now lists the 3 MB limit and FLAC support, upload errors distinguish a missing profile from a malformed file, and pickers/custom clips have descriptive accessible names, live used-by hints and descriptions tied to their controls. (4) UI and packaging: buttons, switches, segmented controls, menus and icons are implemented locally with DSH design tokens (no unstable `@deepseek-ai/dsh-client-ui-primitives`); menu keyboard/focus/roving/positioning (including scroll/resize repositioning) and radio semantics (including a tab stop when the stored value is disabled) were rebuilt; stylesheets move to registration `meta.stylesheets` (renderer-owned) with a guarded fallback for older shells, and the old settings-panel DOM/MutationObserver hack is removed; `package.json` declares `engines.dsh` `>=0.2.1-0 <0.5.0-0`, `manifestVersion: 1`, `icon`, locale/icon exports and `npm test`; added `icon.svg`, `locale/en.json`, `locale/zh.json` and `docs/DETAIL*.md`, so installations ≤1.6.9 must reinstall once instead of self-updating; Host/Client tests expanded, CI added and `*.tgz` ignored. (5) Review fixes: DSH 0.4 read-only review cards (carrying `review`) no longer trigger a decision alert, and hiding/revealing the same request key no longer rings twice; a failed, stopped or released goal projection now answers HTTP 500 "unavailable" so the Client keeps polling and times out silently at the 30-minute cap instead of chiming a false completion; volume migration never raises 0 and fresh installs default to 30 without first being halved from 60, while an explicitly saved user-layer legacy value is still rescaled; custom-audio playback is dropped if its AudioContext suspends or the engine is released mid-decode (no delayed burst), teardown stops live sources, and preview fallbacks keep their token; leader election reads its claim back after writing and follows `storage` events for immediate handoff; adding a clip mutates both slot fields atomically and keeps an uploaded file when rollback fails while a slot still references it, and a failed name repair during migration no longer loses the old name; scrolling inside the menu no longer resets its position; each settings field tracks its own failure and ignores stale write outcomes, and dragging the volume back to the saved value still commits; the clip HEAD check treats only 404/400 as missing; Enter during IME composition no longer commits the name; unread title marks do not accumulate while the master switch is off; removing a clip asks for confirmation; update-check failure reasons are localized and join the single live status region; `icon.svg` is now a colored gradient legible on light and dark themes; README version counts and uninstall wording and the DETAIL docs were corrected; `docs/mac-title-flash.md` is no longer packed; the schemastery peer range covers prerelease builds; CI gained read-only permissions; third-party notices were added; the settings page now mirrors the official bordered-card layout with five titled groups (Sounds and volume, Custom audio, Alert behavior, Repeat and quiet hours, Updates), matching the title, spacing, stroke and fill of DSH's General settings page. (6) Second review pass: the custom-audio HEAD probe now uses `cache: "no-store"`, and the Host answers HEAD with `no-store` while only stat-ing the file instead of reading its bytes; an early 413 on POST now carries `Connection: close`; a goal watcher cancels immediately (and drops a late response) when the session starts running again, avoiding a false completion chime; turning the master switch off no longer starts goal polling; hiding/revealing a pending interaction keeps its seen state and the initial baseline pre-fills `announcedKeys`; read-only profiles skip volume/audio migrations without trying to write config or upload; the menu positions itself before scrolling the selected item into view; third-party notices now cover the play, chevron and check icons. It was also verified against the published DSH 0.2.3–0.3.x packages that `Peer.principal` with `owner` identity has existed since 0.2.1-alpha.3, so the strict owner check stays as-is.
- **v1.9.8** (2026-12-14) **Fix empty 403 on update check and focus / goal / sound routes under DSH 0.3.x; ask both registries for updates in parallel.** DSH 0.3's webServer already performs trust and credential checks before a route handler runs and passes the admitted Peer as the handler's third argument, so the plugin no longer repeats the `rejectionOf()` → `admit()` fence check: a request carrying a Peer proceeds directly, and only a Host without a Peer (0.2.x) falls back to the original check. All four routes (notification focus, update check, goal phase query, sound upload) use the new check. The update check now asks the npm official registry and the mainland mirror together and reports the newer answer, so a lagging mirror can no longer report a false "up to date". The per-source timeout rises from 10s to 15s; once one registry answers, the other gets at most 3 more seconds, after which its request is cancelled and recorded as `no answer in time`. When the check fails, the settings row lists each source's own reason (timeout / HTTP status / network error code) instead of one generic sentence, and the Host log records what each source returned.
- **v1.9.7** (2026-11-27) **Works with DSH 0.2.3-alpha again** ([#8](https://github.com/BillCx330/dsh-plugin-notify-sounds/issues/8), thanks @zuosus). Two APIs changed shape: (1) the session status table became a service of its own and Cordis now rejects an undeclared member read, so the plugin threw `cannot get property "uiSession.sessionStatus" without inject` while loading; (2) `connection.requestRejection` was removed in favour of `admit`, and all four routes (focus / update check / goal phase / sound upload) authorize through it, so the first request would have failed. Both are resolved at runtime: read the status member the old way and fall back to the service, and prefer the old trust check, calling `admit` only when it is gone. 0.2.2 and earlier take the same paths they always did.
- **v1.9.6** (2026-11-22) **"Only when away" now really means unfocused too, and the title alert works on macOS again** ([#6](https://github.com/BillCx330/dsh-plugin-notify-sounds/pull/6), [#7](https://github.com/BillCx330/dsh-plugin-notify-sounds/pull/7), thanks @jasonwentf). (1) That setting used to read visibility alone: a window sitting on screen while you typed in another app still counted as "visible" and stayed silent. It now shares the system notification's test — hidden **or** unfocused — and the row's own wording changed to "Only when you are away". (2) The macOS Desktop draws no title-bar text, so the title alert used to be disabled there outright; the window title still reaches the Window menu, Mission Control and the Dock's window list, so the switch is enabled again with a hint saying where to look. The macOS half was verified by the contributor; Windows behaviour is unchanged.

The other 40 versions are in [CHANGELOG.en.md](https://github.com/BillCx330/dsh-plugin-notify-sounds/blob/main/CHANGELOG.en.md).
