# Notification sounds

A gentle chime when the agent needs you — or when it's done. 🔔

Get a sound when the agent needs your decision (an approval, a plan review or a question) or finishes a task. Walk away without missing anything — system notifications, window-title marks and repeat reminders have your back. Once you have seen it, it goes quiet.

## ✨ What it does

- **✋ A decision is needed**: a chime when the agent raises an approval, a plan review or a question; approvals and questions can use separate sounds.
- **✅ Task finished**: a chime when a session goes from running to idle.
- **🔔 Nine built-in sounds**: Bell, Chime, Ding, Drop, Pulse, Arc, Coin, Success and Knock, all synthesized live with Web Audio — no audio files, no network requests.
- **🎵 Custom audio**: add up to three clips of your own (mp3 / wav / ogg / m4a / flac, at most 15 seconds and 3 MB each), rename them, preview them and assign them to any of the three alerts; if a clip cannot be read, that alert falls back to its default sound.
- **💬 System notifications**: shown while the page is hidden (minimized, covered or in a background tab) or the window has lost focus — usually titled with the conversation name, with the approval reason or question as the body. Click one to return to the DSH window.
- **🏷️ Window title alert**: while the page is hidden, prefixes the window title with "Waiting for you" or "Finished". On Windows it shows in the taskbar; on macOS, look in the Window menu, Mission Control or the Dock's window list. Cleared when you return.
- **🔴 Windows taskbar dot**: while you are away from DSH, shows an unread red dot on the bottom-right of the DSH icon in the Windows taskbar; turn on **Show the unread count in the dot** to draw the alerts accumulated while away (9+ above nine), and choose Small / Medium / Large for the dot size (default Medium). Only alerts that actually fire count, repeat reminders do not add another count, and returning to a visible, focused window clears it. Windows Desktop only.
- **🔁 Repeat unanswered decisions**: re-pings at 1 / 5 / 15 / 30 minute intervals while a decision stays unanswered; once you have seen it (it appeared while you were at the window, or you came back to it), it stops for good — even if you leave again.
- **🌙 Quiet hours**: silence every alert during a daily time range (may wrap past midnight, e.g. 22:00–08:00). Alerts that arrive during the range are forgotten, not delivered afterwards.
- **🚶 Only when you are away**: alerts only while the page is hidden or the window has lost focus, so a window you are working in stays quiet.
- **🎯 Only alert on the final goal round**: goals run several automatic rounds; with this on, intermediate rounds stay silent and one chime marks the end of the goal (complete, paused or blocked). Ordinary conversations are unaffected.
- **🤖 Sub-agent alerts**: off by default, so only your own conversations are announced; turn it on to hear sub-agent completions and decisions too.
- **🔄 Update checks**: asks npm and its mainland mirror in parallel and shows a newer version in Settings only (never as a system notification); upgrades are installed from the Plugins page in the sidebar.

## ⚙️ Where to configure it

- Open **Settings → Sounds**, or go to **Plugins → this plugin → Settings** in the left sidebar. Both edit the same preferences, and changes apply immediately — no restart needed.
- A master switch mutes everything, and the volume slider sets loudness in percent. Choose a sound for each of **Approval needed**, **Question asked** and **Task finished**; **Preview** lets you hear it first.
- System notifications, the window title alert, repeat reminders, quiet hours, only-when-away, goal-final-only and sub-agent alerts each have their own switch. The Windows taskbar dot lives in its own **Taskbar dot** settings card with the switch, unread count choice and Small / Medium / Large dot size; other platforms show an unavailable hint there.

## 🎵 Custom audio

- Press **Add audio** to choose a file: mp3 / wav / ogg / m4a / flac, up to three clips, each at most 15 seconds and 3 MB. Silent or near-empty files are refused.
- Every clip in the list can be renamed, previewed or removed (removal asks for confirmation); the three sound pickers list your clips by name. Removing a clip resets any alert using it to its default sound.
- Clips live under `notify-sounds/sounds/` in your DSH profile; the config keeps only the file name (`<sha256>.<ext>`) and display name. A missing file is flagged in the list and playback falls back to the default sound. Copy the whole profile directory to back it up or move it.

## 🔒 Privacy and network

- The plugin only observes DSH's session status: it adds no model requests and uploads none of your conversations or audio. Reopening a finished question in read-only review does not trigger an alert.
- Preferences and audio live in your DSH profile. Uninstalling does not delete saved preferences or custom audio (delete `notify-sounds/sounds/` in the profile yourself to reclaim the space).
- The only outbound requests belong to the optional automatic update check: at most once a day against npm and its mainland mirror; a manual **Check now** sends a request on demand. Clicking a system notification only asks your local DSH to focus its window — nothing is sent outside.
