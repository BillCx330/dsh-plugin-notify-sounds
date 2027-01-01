# dsh-plugin-notify-sounds

[![awesome · DSH plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)
[![Listed on dsh-plugin.org](https://dsh-plugin.org/badges/listed.svg)](https://dsh-plugin.org/plugins/billcx330/dsh-plugin-notify-sounds)
[![DeepSeek Harness plugin](https://img.shields.io/badge/dsh-plugin-8b5cf6.svg)](https://github.com/deepseek-ai/deepseek-harness)
[![npm version](https://img.shields.io/npm/v/dsh-plugin-notify-sounds.svg)](https://www.npmjs.com/package/dsh-plugin-notify-sounds)
[![npm downloads](https://img.shields.io/npm/dm/dsh-plugin-notify-sounds.svg)](https://www.npmjs.com/package/dsh-plugin-notify-sounds)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![test](https://github.com/BillCx330/dsh-plugin-notify-sounds/actions/workflows/test.yml/badge.svg)](https://github.com/BillCx330/dsh-plugin-notify-sounds/actions/workflows/test.yml)

English | [中文](README.zh.md)

**A soft chime when the agent is waiting for you — or when it is done.**

Walk away from the window without missing anything: an OS notification when the window is minimised, covered, or merely unfocused (**click it to jump back**); while the page is hidden, a "Waiting for you" / "Finished" mark on the window title (the taskbar on Windows; the Window menu, Mission Control and the Dock's window list on macOS); and on Windows Desktop an unread red dot on the DSH taskbar icon, with an optional count of the alerts collected while you were away. Once you have seen it, the plugin goes quiet — it will not nag you like an alarm clock.

**Quick start**

1. **Install**: DSH → **Plugins** in the left sidebar → **Add plugin** → paste `dsh-plugin-notify-sounds@1.10.0` → **Install** → restart DSH. (Keep the version: pnpm's `minimumReleaseAge` resolves a bare name to the previous release during the first 24 hours.)
2. **Tune**: open **Settings → Sounds** (or **Plugins → this plugin → Settings**), choose sounds and press **Preview**.
3. **Stay reachable**: enable **System notifications**, **Window title alert**, **Taskbar dot alert** or repeat reminders as needed.

**Contents**: [Features](#-what-it-can-do) · [Settings](#-settings) · [Install](#-install) · [Upgrading](#-upgrading) · [Compatibility & limits](#-compatibility--platform-behaviour) · [FAQ](#-faq) · [Development](#-development) · [Changelog](#-changelog)

## ✨ What it can do

| What | What you get |
|---|---|
| **Your decision is needed** | A chime when the agent raises an approval, a plan review, or a question — separate sounds for approvals and questions |
| **Task finished** | A chime when a session goes from running to idle |
| **Aware even when you are away** | An OS notification when the window is minimised, covered, or merely unfocused (body is the approval reason or the question itself; **click to return to the window**); while the page is hidden, a mark on the window title too (the taskbar on Windows; the Window menu, Mission Control and the Dock's window list on macOS) |
| **Windows taskbar dot** | While you are away from DSH, an unread red dot overlays the DSH icon in the Windows taskbar; adjust its size in Settings (Small / Medium / Large, default Medium); turn on **Show the unread count in the dot** to draw the alerts collected while away (9+ above nine); cleared when you return to a visible, focused window; Windows Desktop only |
| **Missed it? It reminds again** | Unanswered decisions re-ping every 1 / 5 / 15 / 30 minutes — and **stop for good once you have seen them**, even if you switch away again |
| **Only what you care about** | Sub-agents (background tasks) are silent by default — only your own conversation is announced; enable them per your needs |
| **Goal mode, only the final round** | Goals run several automatic rounds; optionally stay silent on intermediate rounds and chime once when the goal completes, pauses or is blocked. Long-running goals keep waiting (stepped backoff, up to 24 hours) instead of being dropped after 30 minutes |
| **Quiet when it should be** | Quiet hours (e.g. 22:00–08:00, wrapping past midnight), only-when-you-are-away mode, and a master switch |
| **Your sound, your way** | Nine built-in sounds, levelled to each other; **up to three of your own clips**, named and assignable to any alert (mp3 / wav / ogg / m4a / flac, up to 15s and 3 MB each); volume control — each feature with its own toggle |
| **Update checks** | Checks npm and its mainland mirror in parallel for a newer version; updates are installed from the Plugins panel (DSH 0.2.2+) or by command line. A failed check lists each source's own reason, and the row flags a mismatch with the profile lockfile |

## 🎨 Consistent with DSH's design language

The settings page follows DSH's own design system: rows use the official design tokens and geometry, and are grouped into six bordered cards with category headings — **Sounds and volume**, **Custom audio**, **Alert behavior**, **Taskbar dot**, **Repeat and quiet hours**, and **Updates** — matching the look of DSH's own settings pages. The sound picker follows the compact `Menu` styling and keyboard behavior, icons match the same artwork family, and controls are implemented inside the plugin rather than importing DSH's unstable Client packages, so a DSH update cannot blank the section.

![Notification sounds settings page](https://raw.githubusercontent.com/BillCx330/dsh-plugin-notify-sounds/main/docs/images/settings-v1.10.0-overview.png)

*The grouped settings page (Chinese UI shown; all labels are localized).*

More details about every feature live in the plugin's Overview: [DETAIL.md](docs/DETAIL.md).

## 💡 Why

DSH tells you things visually — status dots, sidebar marks. The moment you switch to another window, you can neither see nor hear anything, while the agent may be stuck waiting for one sentence from you.

This plugin turns "it is waiting for you" and "it is done" into sound. With system notifications and the title mark you know what happened even while away; and once you come back and see it, it goes quiet — the repeat reminder only chases decisions you have **never** seen.

## 🔔 Sounds

Bell · Chime · Ding · Drop · Pulse · Arc · Coin · Success · Knock — nine built-in sounds, all synthesized live with Web Audio: no audio files, no network requests.

Or upload your own audio (mp3 / wav / ogg / m4a / flac, up to 15s and 3 MB each, validated and loudness-normalized), or pick "None" for notifications only. Each trigger (approval / question / completion) gets its own sound, with preview right in the settings.

## ⚙️ Settings

Settings → **Sounds** (between General and Models). In DSH 0.4 the same settings page also appears directly on the **Plugins** page in this plugin's **Settings** tab (and via the component row's **Configure** page), all sharing one configuration. Features are grouped into bordered cards:

**Sounds and volume** · **Custom audio** · **Alert behavior** · **Taskbar dot** · **Repeat and quiet hours** · **Updates**

master switch and volume · per-trigger sounds with preview · sub-agent alerts · goal-final-only alerts · system notifications · window title alert · taskbar dot switch, unread count and dot size (Small / Medium / Large) · repeat interval · quiet hours · only-when-you-are-away mode · up to three named clips of your own · update checks (upgrades happen in the Plugins panel)

Out of the box only sounds are on: master switch on at volume 30, with Bell for approvals, Chime for questions and Ding for completion. System notifications, the window title alert, the taskbar dot, its count, repeat reminders, quiet hours, away-only mode, goal-final-only alerts and sub-agent alerts are off by default; the taskbar dot size defaults to Medium; automatic update checks are on.

Everything applies immediately — no restart needed.

## 📦 Install

### 🖱️ Simplest: two clicks inside DSH (recommended)

1. In DSH open the **Plugins** panel in the left sidebar and press **Add plugin**;
2. Paste the package name **with a version** (this plugin is published on [npm](https://www.npmjs.com/package/dsh-plugin-notify-sounds)):

   ```
   dsh-plugin-notify-sounds@1.10.0
   ```

   Do not drop the version: pnpm's `minimumReleaseAge` policy keeps a release younger than 24 hours out of automatic resolution, so the bare name resolves to the previous one. The current version is on [npm](https://www.npmjs.com/package/dsh-plugin-notify-sounds?activeTab=versions) and in [Releases](https://github.com/BillCx330/dsh-plugin-notify-sounds/releases).
   (The GitHub repository address `https://github.com/BillCx330/dsh-plugin-notify-sounds` or a local directory path work too, but neither pins a version.)
3. Press **Install**, then **restart DSH** once.

The "install source" dropdown above the box picks the download mirror (mainland China mirror by default; leave it alone unless downloads are slow). DSH warns that a plugin runs with your permissions — this one only reads session state and plays sounds locally. Its only outbound requests are the update check, which asks npm and its mainland mirror in parallel (automatic checks run at most once a day and can be switched off in Settings; clicking **Check now** sends a request on demand); clicking a notification asks **your own DSH** to raise the window, and nothing else leaves the machine.

### 🛠️ Other ways

**Command line** — one command against the profile you actually use:

```sh
dsh plugin --profile <your profile> add github:BillCx330/dsh-plugin-notify-sounds
```

(A Git install follows the repository's default branch and pins no version; use `package@version` above when the install has to be reproducible.)

**Release archive** — download the `.tgz` from [Releases](https://github.com/BillCx330/dsh-plugin-notify-sounds/releases) and install it by its **path on disk**:

```sh
dsh plugin --profile <your profile> add ./dsh-plugin-notify-sounds-1.10.0.tgz
```

(`dsh plugin add` hands its argument straight to the package manager, so it takes a local file path — a download URL will not work.)

**Local directory** — for development or trying unreleased changes:

```sh
dsh plugin --profile <your profile> add ./dsh-plugin-notify-sounds
```

**By hand** — add `"dsh-plugin-notify-sounds": "github:BillCx330/dsh-plugin-notify-sounds"` to `dependencies` in the profile's `package.json`, append `"dsh-plugin-notify-sounds"` to `dsh.profile.bundles`, then run a package install (e.g. `pnpm install`) in the profile directory so the dependency lands in `node_modules`.

The command line writes `dsh.profile.bundles` and installs the dependency for you. The package ships prebuilt artifacts and declares no lifecycle scripts, so nothing is built at install time. **Restart DSH** after installing or upgrading (Host-side changes need a restart; some Client-only changes hot-reload).

## ⬆️ Upgrading

**Upgrades are installed by the package manager**, so the profile's lockfile moves with the files — a DSH plugin cannot install its own update durably (the manager refuses a package that is already declared, and its remove-then-install step unloads the very code that would finish the install). The plugin therefore only *checks*, and tells you where to install:

- **0.2.2 and later** (npm/registry installs): **Plugins** in the sidebar → the row shows its version state, click update (no uninstall-and-add).
- **0.2.1 and earlier**: **Plugins** in the left sidebar → uninstall this plugin under *Installed plugins* → **Add plugin** → paste `dsh-plugin-notify-sounds@<version>` → Install → restart DSH. (Keep the version: pnpm's `minimumReleaseAge` policy keeps a freshly published version out of automatic resolution for its first 24 hours, so the bare name can resolve to the previous release.)
- **On a `web` profile**: `dsh plugin --profile <your profile> add dsh-plugin-notify-sounds@<version>`.

Uninstalling keeps your settings: preferences and uploaded audio live in the profile (`cordis.patch.yml` and `notify-sounds/sounds/`), so a reinstall restores them — including a clip migrated out of a pre-1.9.0 install. To reclaim the disk space instead, delete `notify-sounds/sounds/` from the profile yourself.

The update row also warns when the running version differs from the version recorded in the profile's lockfile — the state left behind by the pre-1.8.0 self-updater. One reinstall through the package manager fixes it for good.

## 🧩 Compatibility & platform behaviour

### Compatibility

DSH **0.2.1 through 0.4.x** is supported (`engines.dsh: >=0.2.1-0 <0.5.0-0`, including prereleases such as 0.4.0-rc.2).

| DSH version | What it supports |
|---|---|
| 0.2.1 | Sounds, settings page and alerts; legacy route auth; nav glyph falls back to the default gear |
| 0.2.2 | Adds the official `settings.section.icon` slot and in-place updates from the Plugins panel (registry installs) |
| 0.2.3–0.3.x | Route admission through `Peer` (`principal.kind === "owner"`); session status as its own service (legacy dot key) |
| 0.4.x | Full support: plugin page icon/title/description/Overview, Plugins-page Settings tab, `uiSession:sessionStatus`, owner-only route checks |

- **Plugin page metadata (DSH 0.4+)**: `icon.svg`, `locale/en.json` and `locale/zh.json` provide the localized title, description and icon; `docs/DETAIL.md` / `docs/DETAIL.zh.md` provide the Overview guide. Older shells ignore these files.
- **Upgrading from very old versions**: installations up to **1.6.9** cannot install a release that adds files (their fixed seven-file whitelist refuses it safely). Since 1.9.9 ships `locale/`, `docs/DETAIL*.md` and `icon.svg`, reinstall once through the package manager; the old version keeps working until then.

### Platform behaviour

- **Where the macOS title mark shows up**: the Desktop hides title-bar text by convention (`titleBarStyle: "hiddenInset"`), so the mark is not drawn on the bar. It is still the window's real title: it appears in the Window menu, Mission Control / App Exposé window labels, and the Dock icon's window list ("Waiting for you <session> — DeepSeek Harness"). The switch works as usual, and the settings row says where to look; "Finished" is still unread news and retires when you return.
- **Windows taskbar dot**: Windows Desktop only, drawn by the system taskbar overlay at the taskbar button. Its own settings card offers Small / Medium / Large sizes (default Medium, with the number scaling along). Only alerts that actually fire while the page is hidden or unfocused are counted (repeat reminders do not add another count, and quiet hours, filtered sub-agents or the master switch exclude them); returning to a visible, focused window clears the count. Counts above nine render as `9+`, and with **Show the unread count in the dot** off only a plain red dot shows. A window closed to the tray has no taskbar button, so no dot is visible; turning the switch, its master switch off or uninstalling clears the overlay. macOS, Linux and browsers show the card as unavailable and keep the title mark and system notifications.
- **Click-to-return**: fully implemented and tested on Windows; macOS / Linux fall back to the system deep link and are unverified.
- **Window closed to the tray**: clicking a notification goes through the deep link so Electron can `show()` the window itself (otherwise the frame returns while the page stays paused) — about 0.5–1.5s slower. On the welcome screen the deep link may do nothing.
- **Third-party desktop wrappers** (e.g. DSH NEXT) register no `dsh://` protocol and expose no focus API, so clicking a notification cannot return you to the window there — that gap is on the host side.
- **Window matching**: the window is found by its title, deliberately without inspecting other processes (that trips security software). If DSH ever changes its title format, click-to-return silently stops working; sounds and notifications are unaffected.
- **Notification permission**: granted on the Desktop; under restrictive policies the row shows how to allow it manually, and everything else keeps working.
- **macOS notifications**: the desktop shell grants every permission request, so settings say "granted" — whether a banner appears is up to macOS (System Settings → Notifications → DeepSeek Harness); unsigned development builds may fail silently.

### Data, config & other limits

- **Where custom audio lives**: each file is stored by content hash under `profiles/<profile>/notify-sounds/sounds/<sha256>.<ext>`, and the config keeps only its name. **Back up (or move) the whole profile directory** — copying `cordis.patch.yml` alone does not carry the audio. Uninstalling does not delete saved preferences or custom audio (up to three files); delete `notify-sounds/sounds/` from the profile yourself to reclaim the space.
- **Hand-edited config**: preferences live in the profile's `cordis.patch.yml`; values must match the schema (volume 0–100, a preset id, `HH:MM` times) or the plugin declines to load — fix the value. The settings UI only ever writes valid values.
- **Multiple windows** elect one page to speak (since 1.7.0): sounds, system notifications and repeat reminders fire once for the whole GUI, not once per window. Title marks stay per-window. If the speaking page closes, another takes over immediately; after a crash, within about 15–20 seconds.
- **Upgrading from v1.0.0**: since v1.1.0 approvals and questions are separate tracks, so questions default to "Chime" instead of "Bell" — change it back in settings if you prefer.

## ❓ FAQ

**No sound?**
Check the master switch and volume, quiet hours, and **Only when you are away** (a focused window stays quiet in that mode). If a custom clip cannot be read (deleted, or quarantined by antivirus), its alert falls back to the preset default — re-add the clip if needed. Also check the system output device.

**Clicking a notification does not return to the window?**
Click-to-return is verified on Windows. On macOS/Linux it uses the system deep link and is unverified; third-party wrappers such as DSH NEXT do not register `dsh://` or expose a focus API. A window hidden to the tray goes through the deep link and can take 0.5–1.5s; on the welcome screen the link may do nothing. See [Platform behaviour](#platform-behaviour).

**No red dot on the Windows taskbar?**
Check that you are on Windows Desktop and that both the master switch and **Taskbar dot alert** are on. The dot appears only while the page is hidden or the window is unfocused and an alert actually fires, and clears when you return to a visible, focused window; quiet hours temporarily hide it and restore a still-pending count afterwards. Adjust its size under Settings → Sounds → **Taskbar dot** (Small / Medium / Large). A window closed to the tray has no taskbar button, so there is nowhere to draw it.

**Why is there no Update button for this plugin?**
The in-place Update button applies to packages installed from npm/registry. A local-directory or Git install has no registry version to update; reinstall the desired version with `dsh plugin --profile <profile> add <package>@<version>`.

**I uninstalled it — are my settings and clips gone?**
No: preferences and the audio library live in the profile (`cordis.patch.yml` and `notify-sounds/sounds/`) and return on reinstall. Delete `notify-sounds/sounds/` yourself to free space.

**Why can't an old version (≤1.6.9) update itself?**
Those releases only recognise the original seven files; 1.9.9 adds `locale/`, `docs/DETAIL*.md` and `icon.svg`. Reinstall once through the package manager.

## 🧩 How it works

For anyone hacking on the code (exact details live in the source comments):

- **Reads session status, never intercepts events**: this plugin only reads `uiSession.sessionStatus` (the same aggregated pending/running facts the sidebar status dots use; the service key is `uiSession:sessionStatus` on DSH 0.4+ and the legacy dot key on older shells). It never intercepts, blocks or changes approval/question requests.
- **Repeat cadence**: unanswered decisions are checked every 15s; **seen means done** — appearing while you are at the window, or coming back to it, ends the reminders for good (switching away does not re-arm); a new question replacing an old one resets the timer. A reminder that comes due during quiet hours is dropped rather than deferred.
- **Click-to-return**: a renderer cannot raise an OS window, so a click POSTs to the Host's fenced `/notify-sounds/focus` route and the Host raises it. On Windows the Host calls `user32.dll` through DSH's own bundled `koffi` (no new dependency, window calls only, no PowerShell — that shape trips security software and gets blamed on DSH); Desktop vs browser is derived from the `Origin` header, so a browser click never drags the Desktop window forward.
- **Notification collapsing**: the `tag` is not handed to the platform (a superseded toast swallows clicks aimed at it); the plugin closes the old notification itself and holds every generation's object so a late click always has a handler.
- **Title mark**: prefix add/remove only, so DSH's own title management is untouched; the written prefix is remembered verbatim, so a language switch neither stacks nor leaks it. "Finished" is unread news — set by a finish that happens while the page is hidden, retired when you return — not a standing idle fact, so it does not reappear on every later switch-away.
- **Taskbar dot**: the Client accumulates an unread count only for alerts that actually fire (never repeat reminders) while the page is not visibly focused, clears it on return, and the elected leader page syncs it (including the chosen size) over the fenced `/notify-sounds/taskbar` route. The Host reuses DSH's bundled `koffi` to call `ole32` and `ITaskbarList3::SetOverlayIcon`, converting a 64×64 antialiased vector-digit PNG generated in memory into an `HICON` on the taskbar button; no Electron main process, PowerShell or helper process is involved, with icon caching across Small / Medium / Large sizes, window re-discovery, retry and graceful degradation.
- **Quiet hours mean forgotten, not queued**: a decision or finish that arrives during the quiet range is not recorded at all — no sound, no notification, no title mark — and nothing that was missed overnight is delivered when the window ends.
- **Cooldown and robustness**: the same trigger does not fire twice within 2s for the same session (a second conversation's decision still rings); volume is guarded with `Number.isFinite` (a hand-edited `.nan` falls back to the default); a refused write snaps the control back and shows an error row; toggles disable mid-write against double-tap races.
- **The volume slider** is uncontrolled: dragging paints one CSS custom property and only the release commits, so it never stutters or snaps back.
- **Theme and layout**: `--dsw-alias-*` tokens throughout; rows and cards follow the official settings geometry (six bordered groups, including the dedicated Taskbar dot card); sound pickers implement the same compact dropdown locally so nothing scrolls sideways and no unstable Client package is imported.

## 🧪 Development

From a repository checkout on Node.js 24 or 26, install dependencies once with `npm install`. The test suite itself needs no DSH installation or network access — the Host suite uses the real schema library, and the Client suite runs against a stubbed Module Loader and DOM. CI runs it on Node.js 24 and 26:

```sh
npm install
npm test
```

## 📜 Changelog

Latest release **v1.10.0** (2027-01-01):

- **Windows taskbar dot**: while you are away, overlay an unread red dot on the DSH taskbar icon, with its own settings card for the switch, optional unread count (`9+` above nine) and size (Small / Medium / Large, default Medium); counts real alerts and clears when you return.
- **Implementation**: the Host calls `ITaskbarList3::SetOverlayIcon` through DSH's bundled `koffi`, with no PowerShell, helper process or new dependency; 64×64 antialiased vector-digit icons are generated and cached in memory.
- **Platform**: Windows Desktop only, with unavailable hints elsewhere; copy, tests and docs updated.

Full history: [CHANGELOG.en.md](https://github.com/BillCx330/dsh-plugin-notify-sounds/blob/main/CHANGELOG.en.md).

## 📄 License

MIT © BillCx330. Icon artwork adapted from DSH is covered by its MIT notice in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
