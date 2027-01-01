/**
 * Host half of `dsh-plugin-notify-sounds`.
 *
 * All behavior lives in the browser entry (`./client`): the sounds themselves
 * are Web Audio synthesis, and the triggers are the Client's own
 * `uiSession.sessionStatus` property (service key `uiSession:sessionStatus`
 * since 0.4): pending interactions and running→idle transitions. This Node
 * half owns the five things the browser cannot:
 *
 *   - the volatile Config schema below is what the Host Settings document
 *     serves under the `notify-sounds` namespace, so the Settings section the
 *     Client registers reads and writes through `configForms` exactly like
 *     DSH's own preference rows (locale, developer tools, web search);
 *   - `apply` registers the `/notify-sounds/focus` route the browser posts to
 *     when a system notification is clicked — the renderer cannot raise the
 *     OS window, but this process can: on Windows it calls `user32.dll`
 *     through the Desktop's own FFI binding and finds the window by title;
 *   - `/notify-sounds/update/check` asks npm for this package's newest
 *     release. It only reads: since 1.8.0 installation belongs to the package
 *     manager, so the row reports and points, and never writes a file;
 *   - `/notify-sounds/goal` answers one session's goal phase from the Host's
 *     authoritative projection. The browser only carries sessions it has
 *     opened, and a goal-mode completion edge can belong to one it has not;
 *   - `/notify-sounds/sound` is the uploaded-sound store: the page reads a
 *     stored clip by content hash, posts a new one, or deletes a clip nothing
 *     references. It is the only place this plugin writes a file, and it only
 *     ever touches its own directory under the profile.
 *
 * `apply` also asks the settings namespace to hold off any auto-generated
 * inventory page for this entry, because the Client contributes a dedicated
 * Settings section of its own. (Note: `autoGenerate` is not yet consumed by
 * any shipped client — the flag is correct and future-proof, but today the
 * effect is a no-op. Runtime README: "no shipped client does so yet".)
 *
 * @module dsh-plugin-notify-sounds
 */

import z from "@deepseek-ai/schemastery";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { lstat, mkdir, open, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

/** Diagnostic name of this Host plugin. */
export const name = "notify-sounds";

/** Sound ids shared with the Client half's preset table (spelled, not imported: the browser bundle is self-contained). Exported so the tests can cross-check the two spellings. */
export const SOUND_IDS = ["bell", "chime", "ding", "drop", "pulse", "arc", "coin", "success", "knock", "custom1", "custom2", "custom3", "custom", "none"];

/** Taskbar badge size ids shared with the Client half. Exported for the cross-half contract test. */
export const TASKBAR_BADGE_SIZES = ["small", "medium", "large"];

/** Quiet-hours time-of-day pattern, "HH:MM". Exported for the same cross-check. */
export const TIME_OF_DAY = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** Deep link the packaged Desktop registers (`setAsDefaultProtocolClient`); the last-resort focus path. */
const FOCUS_DEEP_LINK = "dsh://open";

/**
 * The desktop app's bundle id, for raising it by identity on macOS.
 *
 * Taken from the packaged shell's own manifest (`dshDesktopAppId`), not
 * guessed: `open -b <id>` is the only raise that needs no URL scheme to have
 * been registered.
 */
const MACOS_BUNDLE_ID = "com.deepseek.dsh";

/** Route the browser half posts to when a system notification is clicked. Exported so the tests can cross-check the Client half's spelling. */
export const FOCUS_PATH = "/notify-sounds/focus";

/** Route the browser half posts its Windows taskbar badge state to. Exported for the cross-half contract test. */
export const TASKBAR_PATH = "/notify-sounds/taskbar";

/** App name the Desktop shell appends to its primary window's title. */
const DESKTOP_APP_TITLE = "DeepSeek Harness";

/** `ShowWindow` command: restore a minimized or maximized window to its prior size. */
const SW_RESTORE = 9;
/** `ShowWindow` command: show a window without asking for the foreground. */
const SW_SHOW = 5;

/** Virtual key and flag for the ALT tap that satisfies the foreground lock. */
const VK_MENU = 0x12;

/** The shell owns the window: this Host is its child process. */
const SHELL_PID = process.ppid;
const KEYEVENTF_KEYUP = 0x2;

//#region native window raise

/**
 * Locate the Desktop's own prebuilt `koffi` native module.
 *
 * The Desktop Host process already ships `koffi` as its own dependency (it is
 * what backs the PTY bindings), so borrowing it costs this plugin nothing. The
 * native binary is the one thing the app cannot pack into `app.asar`, so it
 * sits in `app.asar.unpacked` as a real filesystem path this process can load.
 *
 * The install root cannot be derived from this module's own location: the
 * plugin lives in the DSH profile (`~/.dsh/profiles/<name>/node_modules/…`),
 * which has nothing to do with where the app is installed. Two sources are
 * tried, because neither is guaranteed here:
 *
 *   - `process.resourcesPath`, which Electron injects — but this process runs
 *     as Electron's own binary in Node mode, where it is absent (measured:
 *     empty).
 *   - this process's own executable: the Host IS the Desktop binary, so
 *     `<exe dir>/resources` is the same directory. A `resources` candidate is
 *     only trusted when it actually holds the app.
 *
 * @returns the module path, or undefined when this build does not ship it.
 */
function resolveNativeModule() {
	if (process.platform !== "win32") return undefined;
	const resources = [];
	if (typeof process.resourcesPath === "string" && process.resourcesPath !== "") {
		resources.push(process.resourcesPath);
	}
	try {
		const beside = join(dirname(process.execPath), "resources");
		if (!resources.includes(beside) && existsSync(join(beside, "app.asar"))) resources.push(beside);
	} catch {
		// An unusable executable path simply leaves the other sources.
	}
	// Only the unpacked native binary is reachable: koffi's JavaScript wrapper
	// lives inside `app.asar`, while its `.node` is extracted beside it, so the
	// package directory itself never resolves from here. The unpacked location
	// has been one shape in every build examined; the second entry covers the
	// flat layout in case a build hoists it.
	const relatives = [
		["app.asar.unpacked", "dsh", "node_modules", "@deepseek-ai", "dsh-desktop-host", "node_modules", "@koromix", "koffi-win32-x64", "win32_x64", "koffi.node"],
		["app.asar.unpacked", "dsh", "node_modules", "@koromix", "koffi-win32-x64", "win32_x64", "koffi.node"],
		// A non-asar (development) install has no `app.asar.unpacked` wrapper.
		["dsh", "node_modules", "@koromix", "koffi-win32-x64", "win32_x64", "koffi.node"],
	];
	for (const base of resources) {
		for (const relative of relatives) {
			const candidate = join(base, ...relative);
			if (existsSync(candidate)) return candidate;
		}
	}
	return undefined;
}

/**
 * Load the Win32 entry points through the Desktop's own FFI binding.
 *
 * Deliberately narrow. Only `user32` window calls are bound: finding the window
 * by title means this never inspects another process, which is the behaviour
 * proactive defence exists to catch. An earlier version resolved the owning
 * executable with `OpenProcess`, and a security suite flagged the Desktop's
 * own executable on every click.
 *
 * Loaded once and cached; a failed load is remembered so it is not retried.
 *
 * @returns the bound calls, or undefined when FFI is unavailable here.
 */
function loadNativeRaise() {
	if (process.platform !== "win32") return undefined;
	if (nativeRaise !== undefined) return nativeRaise ?? undefined;
	let bound;
	try {
		const modulePath = resolveNativeModule();
		if (modulePath === undefined) throw new Error("koffi not found");
		// The `.node` is loaded directly: koffi's JavaScript wrapper sits inside
		// `app.asar` and cannot be required from here, but the binding exports
		// the whole API on its own. The base path only has to be a real
		// directory for module resolution, which the binary's own is.
		const koffi = createRequire(join(dirname(modulePath), "index.cjs"))(modulePath);
		const user32 = koffi.load("user32.dll");
		const kernel32 = koffi.load("kernel32.dll");
		const EnumWindowsProc = koffi.proto("bool __stdcall WNDENUMPROC(void *hWnd, intptr_t lParam)");
		bound = {
			koffi,
			EnumWindowsProc,
			EnumWindows: user32.func("bool __stdcall EnumWindows(void *cb, intptr_t param)"),
			IsWindowVisible: user32.func("bool __stdcall IsWindowVisible(void *h)"),
			// Minimised is a separate state from hidden: the page keeps rendering,
			// so restoring it needs nothing from Electron.
			IsIconic: user32.func("bool __stdcall IsIconic(void *h)"),
			GetWindowTextLengthW: user32.func("int __stdcall GetWindowTextLengthW(void *h)"),
			GetWindowTextW: user32.func("int __stdcall GetWindowTextW(void *h, _Out_ uint16 *buf, int max)"),
			ShowWindow: user32.func("bool __stdcall ShowWindow(void *h, int cmd)"),
			BringWindowToTop: user32.func("bool __stdcall BringWindowToTop(void *h)"),
			SetForegroundWindow: user32.func("bool __stdcall SetForegroundWindow(void *h)"),
			GetForegroundWindow: user32.func("void * __stdcall GetForegroundWindow()"),
			// Bound once, with the out-parameter shape callers actually use:
			// both sites pass a Uint32Array. An earlier build also bound the
			// same export a second time under a `void *` signature and passed
			// `null` there — two names for one API, one of them relying on the
			// binding layer to tolerate a null out-parameter.
			GetWindowThreadProcessId: user32.func("uint32 __stdcall GetWindowThreadProcessId(void *h, _Out_ uint32 *pid)"),
			AttachThreadInput: user32.func("bool __stdcall AttachThreadInput(uint32 attach, uint32 attachTo, bool attachFlag)"),
			keybd_event: user32.func("void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 flags, uintptr_t extra)"),
			GetCurrentThreadId: kernel32.func("uint32 __stdcall GetCurrentThreadId()"),
		};
	} catch (error) {
		// Remember the failure so it is not retried, but say so once: a user's
		// only symptom otherwise is "clicking did nothing".
		warn(`native raise unavailable: ${error?.message ?? error}`);
		bound = null;
	}
	nativeRaise = bound;
	return bound ?? undefined;
}

/** Cached FFI binding; `null` records a failed load so it is not retried. */
let nativeRaise;

/**
 * Read a window's title, or "" when it has none.
 *
 * @param native - the bound Win32 calls.
 * @param handle - the window to read.
 * @returns the title text.
 */
export function windowTitle(native, handle) {
	try {
		const initial = Number(native.GetWindowTextLengthW(handle));
		if (!Number.isFinite(initial) || initial <= 0) return "";
		const MAX_TITLE_UNITS = 65536;
		let length = Math.floor(initial);
		let capacity = Math.min(MAX_TITLE_UNITS, Math.max(2, length + 2));
		// The two calls are not atomic: between them the page can rewrite its
		// title (switching sessions is exactly when it does). A title that grew
		// past the first buffer is truncated by GetWindowTextW (which reports
		// at most capacity-1 characters), so retry with a larger buffer and the
		// freshly measured length instead of accepting the cut. A title that
		// shrank leaves NUL padding: trim trailing NULs and stop at any embedded
		// one (no real title contains NUL; one would break `endsWith` matching).
		for (let attempt = 0; attempt < 20; attempt += 1) {
			const buffer = new Uint16Array(capacity);
			const reported = Number(native.GetWindowTextW(handle, buffer, buffer.length));
			const fallback = Math.min(length, buffer.length - 1);
			const usable = Number.isFinite(reported) && reported >= 0
				? Math.min(Math.floor(reported), buffer.length - 1)
				: fallback;
			if (usable >= buffer.length - 1 && capacity < MAX_TITLE_UNITS) {
				const nextLength = Number(native.GetWindowTextLengthW(handle));
				const wanted = Number.isFinite(nextLength) && nextLength > 0 ? Math.floor(nextLength) + 2 : 0;
				capacity = Math.min(MAX_TITLE_UNITS, Math.max(capacity * 2, wanted));
				if (Number.isFinite(nextLength) && nextLength > 0) length = Math.floor(nextLength);
				continue;
			}
			let end = usable;
			while (end > 0 && buffer[end - 1] === 0) end -= 1;
			for (let index = 0; index < end; index += 1) {
				if (buffer[index] === 0) {
					end = index;
					break;
				}
			}
			if (end === 0) return "";
			return Buffer.from(buffer.buffer, buffer.byteOffset, end * 2).toString("utf16le");
		}
		return "";
	} catch {
		return "";
	}
}

/**
 * Titles that belong to a DevTools window rather than to the app.
 *
 * Chromium titles its inspector "<DevTools> - <inspected title>", and the
 * inspected title already ends with the app name — so a plain `endsWith`
 * check would treat the inspector as the main window. Only a PREFIX followed
 * by a separator counts: a conversation that merely talks about DevTools keeps
 * its own title and must still match.
 */
const DEVTOOLS_TITLE = /^(?:devtools|开发者工具)\s*[-–—:]/iu;

/**
 * Whether a window's title names the Desktop.
 *
 * The title is whatever the page last set — the shell only overrides it for
 * its own error screens — so it is `<session or screen title> — <app name>`
 * while a session is open, and may be just the app name on a blank screen.
 * Both shapes have to match, which is why the bare title is accepted too: a
 * prefix-only rule silently stops finding the window on a screen without a
 * session.
 *
 * @param title - the window's title.
 * @returns whether it names this app.
 *
 * Exported for the Host-half tests: the one pure piece of the Win32 search.
 */
export function isDesktopTitle(title) {
	if (DEVTOOLS_TITLE.test(title)) return false;
	return title === DESKTOP_APP_TITLE
		|| title.endsWith(`— ${DESKTOP_APP_TITLE}`)
		|| title.endsWith(`- ${DESKTOP_APP_TITLE}`);
}

/**
 * The HTTP status a route must answer with, or undefined to proceed.
 *
 * The trust check moved between shell lines: up to 0.2.2 `connection` exposed
 * `requestRejection(request)` — itself a two-line wrapper over `admit()` —
 * and 0.2.3 dropped the wrapper and kept `admit()`. Asking for the wrapper
 * first keeps older shells on exactly the call they always made, while a
 * newer one answers through the admission object, whose `rejection` field is
 * where the wrapper read the status from.
 *
 * A check that throws fails closed: these routes only raise a window or hand
 * back a version, so refusing one is a lost convenience, while letting an
 * exception escape turns every click into an HTTP 500 the user cannot read.
 *
 * @param connection - the connection service.
 * @param request - the route's request.
 * @returns the rejection status, or undefined when the request may proceed.
 */
export function rejectionOf(connection, request) {
	try {
		if (typeof connection.requestRejection === "function") {
			return connection.requestRejection(request);
		}
		if (typeof connection.admit !== "function") return 403;
		const admission = connection.admit(request);
		if (admission === null || typeof admission !== "object") return 403;
		if ("rejection" in admission) {
			return Number.isInteger(admission.rejection)
				&& admission.rejection >= 400
				&& admission.rejection <= 599
				? admission.rejection
				: 403;
		}
		// Fail closed: an admission object only proceeds when it names an owner
		// Peer. `{}`, `{ peer: null }`, or a missing/unknown value is a refusal.
		return isOwnerPeer(admission.peer) ? undefined : 403;
	} catch (error) {
		warn(`request authorization failed: ${error?.message ?? error}`);
		return 403;
	}
}

/**
 * Whether an admitted Peer belongs to the local owner, not a share viewer.
 *
 * @param peer - the Peer value the webServer (or connection admission) supplied.
 * @returns true only for a concrete object whose principal kind is `owner`.
 */
function isOwnerPeer(peer) {
	return peer !== null
		&& typeof peer === "object"
		&& !Array.isArray(peer)
		&& peer.principal !== null
		&& typeof peer.principal === "object"
		&& peer.principal.kind === "owner";
}

/**
 * The rejection a route answers with, given the Peer the webServer admitted the request for.
 *
 * A webServer route is authorized before its handler runs, and the Peer it admitted comes in as
 * the handler's third argument. On DSH 0.4 that Peer carries its caller identity in
 * `principal.kind`: only the local owner may reach these administrative routes; a share viewer
 * (or a malformed/absent principal on a supplied Peer) is refused with 403. A Host that passes
 * no Peer (0.2.x) keeps the check the route has always made.
 *
 * @param connection - the connection service.
 * @param request - the route's request.
 * @param peer - the Peer the webServer admitted, when it passed one.
 * @returns the rejection status, or undefined when the request may proceed.
 */
export function admittedRejection(connection, request, peer) {
	if (peer !== undefined) {
		try {
			return isOwnerPeer(peer) ? undefined : 403;
		} catch {
			return 403;
		}
	}
	return rejectionOf(connection, request);
}

/**
 * Find the Desktop's primary window.
 *
 * Two signals, deliberately ranked: a title that names the app is strong, "a
 * window owned by the shell process" is weak. The weak one only exists because
 * a repainting window can briefly answer with an empty title; it must never
 * outrank a title match, or the inspector — a visible window owned by the same
 * process — wins while the real window sits hidden in the tray.
 *
 * Every candidate has to belong to the shell process when that is known: a
 * second installation with the same title would otherwise be raised by
 * mistake.
 *
 * @param native - the bound Win32 calls.
 * @returns the window handle, or undefined.
 */
export function findDesktopWindow(native) {
	let byTitleVisible;
	let byTitleHidden;
	let byPidVisible;
	let byPidHidden;
	const pidBuffer = new Uint32Array(1);
	const ownedByShell = (handle) => {
		if (SHELL_PID === undefined || SHELL_PID === 0) return true;
		pidBuffer[0] = 0;
		native.GetWindowThreadProcessId(handle, pidBuffer);
		return pidBuffer[0] === SHELL_PID;
	};
	const visit = native.koffi.register((handle) => {
		try {
			if (!ownedByShell(handle)) return true;
			const visible = native.IsWindowVisible(handle);
			const title = windowTitle(native, handle);
			if (isDesktopTitle(title)) {
				if (visible) {
					byTitleVisible = handle;
					return false; // stop at the first visible title match
				}
				if (byTitleHidden === undefined) byTitleHidden = handle;
				return true;
			}
			// A DevTools window is never the one to raise.
			if (DEVTOOLS_TITLE.test(title)) return true;
			// An empty title is the transient case the last resort exists for:
			// it stays usable, but only as a HIDDEN candidate, so a visible
			// helper window cannot answer for the main one.
			if (title === "") {
				if (!visible && byPidHidden === undefined) byPidHidden = handle;
				return true;
			}
			if (visible) {
				if (byPidVisible === undefined) byPidVisible = handle;
			} else if (byPidHidden === undefined) {
				byPidHidden = handle;
			}
		} catch {
			// A window that cannot be inspected simply does not match.
		}
		return true;
	}, native.koffi.pointer(native.EnumWindowsProc));
	try {
		native.EnumWindows(visit, 0);
	} catch {
		// Enumeration failing means no window is found.
	} finally {
		try {
			native.koffi.unregister(visit);
		} catch {}
	}
	// Title before pid, and within each signal a visible window before a
	// hidden one: a stale hidden instance must not outrank the live window.
	return byTitleVisible ?? byTitleHidden ?? byPidVisible ?? byPidHidden;
}

//#region taskbar badge (Windows)

/** Largest taskbar-badge update body accepted by the Host route. */
const TASKBAR_BODY_LIMIT = 4096;
/** Largest count accepted from the page; the icon itself renders anything above 9 as "9+". */
const TASKBAR_COUNT_MAX = 9999;
/** Longest accessibility description accepted for the overlay icon. */
const TASKBAR_DESCRIPTION_MAX = 256;

/**
 * Validate one taskbar-badge update from the page.
 *
 * The route is owner-only already; keeping the shape strict here means a
 * malformed renderer request can never reach Win32 with a bogus count or
 * description.
 *
 * @param value - the parsed JSON body.
 * @returns the normalized state, or undefined when it is not valid.
 */
export function parseTaskbarRequest(value) {
	if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
	if (typeof value.shown !== "boolean" || typeof value.showCount !== "boolean") return undefined;
	if (!TASKBAR_BADGE_SIZES.includes(value.size)) return undefined;
	if (!Number.isInteger(value.count) || value.count < 0 || value.count > TASKBAR_COUNT_MAX) return undefined;
	if (typeof value.description !== "string" || value.description.length > TASKBAR_DESCRIPTION_MAX) return undefined;
	if (value.description.includes("\0")) return undefined;
	return {
		shown: value.shown,
		count: value.count,
		showCount: value.showCount,
		size: value.size,
		description: value.description,
	};
}

/**
 * The icon label for one badge state: `dot` for a count-less dot, `1`…`9`,
 * or `9+` above nine. The native taskbar overlay is tiny, so a single digit is
 * the most that stays legible there.
 *
 * @param count - unread count.
 * @param showCount - whether the number should be drawn at all.
 * @returns the icon key.
 */
export function taskbarBadgeLabel(count, showCount) {
	if (showCount !== true || !Number.isFinite(count) || count <= 0) return "dot";
	const whole = Math.floor(count);
	return whole > 9 ? "9+" : String(whole);
}

/**
 * Vector stroke glyphs for the digits and the plus sign drawn on the badge.
 *
 * Each glyph is a list of polylines in normalized 0..1 coordinates (x right,
 * y down). Rendering them as thick round-capped strokes lets the badge raster
 * be drawn at a higher resolution with smooth edges instead of chunky pixels.
 */
const TASKBAR_GLYPHS = {
	"1": [
		[[0.64, 0.05], [0.24, 0.25]],
		[[0.64, 0.05], [0.64, 0.95]],
		[[0.20, 0.95], [0.90, 0.95]],
	],
	"2": [
		[[0.14, 0.26], [0.30, 0.08], [0.62, 0.05], [0.86, 0.16], [0.88, 0.36], [0.72, 0.55], [0.12, 0.95], [0.92, 0.95]],
	],
	"3": [
		[[0.14, 0.16], [0.40, 0.05], [0.72, 0.08], [0.86, 0.24], [0.74, 0.44], [0.44, 0.50], [0.76, 0.56], [0.88, 0.74], [0.74, 0.90], [0.42, 0.95], [0.12, 0.84]],
	],
	"4": [
		[[0.68, 0.05], [0.10, 0.66], [0.94, 0.66]],
		[[0.68, 0.05], [0.68, 0.95]],
	],
	"5": [
		[[0.86, 0.06], [0.20, 0.06], [0.14, 0.46], [0.48, 0.40], [0.78, 0.48], [0.88, 0.68], [0.76, 0.88], [0.46, 0.95], [0.16, 0.86]],
	],
	"6": [
		[[0.82, 0.12], [0.52, 0.06], [0.24, 0.22], [0.12, 0.56], [0.20, 0.82], [0.46, 0.95], [0.76, 0.88], [0.88, 0.68], [0.76, 0.50], [0.48, 0.45], [0.22, 0.54]],
	],
	"7": [
		[[0.10, 0.08], [0.90, 0.08], [0.40, 0.95]],
	],
	"8": [
		[[0.50, 0.05], [0.22, 0.13], [0.16, 0.30], [0.34, 0.45], [0.66, 0.45], [0.84, 0.30], [0.78, 0.13], [0.50, 0.05]],
		[[0.66, 0.45], [0.86, 0.58], [0.88, 0.78], [0.68, 0.92], [0.50, 0.95], [0.32, 0.92], [0.12, 0.78], [0.14, 0.58], [0.34, 0.45]],
	],
	"9": [
		[[0.50, 0.05], [0.78, 0.12], [0.88, 0.32], [0.84, 0.54], [0.64, 0.64], [0.38, 0.58], [0.18, 0.42], [0.20, 0.20], [0.50, 0.05]],
		[[0.88, 0.32], [0.82, 0.68], [0.66, 0.88], [0.42, 0.95], [0.18, 0.88]],
	],
	"+": [
		[[0.50, 0.12], [0.50, 0.88]],
		[[0.12, 0.50], [0.88, 0.50]],
	],
};

/** CRC-32 table for PNG chunks. */
const CRC32_TABLE = (() => {
	const table = new Uint32Array(256);
	for (let index = 0; index < 256; index += 1) {
		let value = index;
		for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
		table[index] = value >>> 0;
	}
	return table;
})();

/**
 * CRC-32 over one buffer, for PNG chunk checksums.
 *
 * @param buffer - bytes to checksum.
 * @returns the unsigned CRC.
 */
function crc32(buffer) {
	let crc = 0xffffffff;
	for (const byte of buffer) crc = CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
	return (crc ^ 0xffffffff) >>> 0;
}

/**
 * One PNG chunk with its length, type, data and CRC.
 *
 * @param type - four-letter chunk type.
 * @param data - chunk payload.
 * @returns the encoded chunk.
 */
function pngChunk(type, data) {
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length, 0);
	const typed = Buffer.concat([Buffer.from(type, "ascii"), data]);
	const checksum = Buffer.alloc(4);
	checksum.writeUInt32BE(crc32(typed), 0);
	return Buffer.concat([length, typed, checksum]);
}

/**
 * Shortest distance from one point to a line segment.
 *
 * @param px - point x.
 * @param py - point y.
 * @param x1 - segment start x.
 * @param y1 - segment start y.
 * @param x2 - segment end x.
 * @param y2 - segment end y.
 * @returns the distance in pixels.
 */
function distanceToSegment(px, py, x1, y1, x2, y2) {
	const dx = x2 - x1;
	const dy = y2 - y1;
	const lengthSquared = dx * dx + dy * dy;
	const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSquared));
	const nearX = x1 + t * dx;
	const nearY = y1 + t * dy;
	return Math.hypot(px - nearX, py - nearY);
}

/** Circle radius in the 64×64 icon for each size id. */
const TASKBAR_BADGE_RADII = { small: 21, medium: 25, large: 29 };

/**
 * Render a 64×64 RGBA PNG for one taskbar badge label and size.
 *
 * A PNG icon is generated in memory and handed to `CreateIconFromResourceEx`,
 * which avoids keeping any image asset in the package and lets the count shape
 * be drawn on demand. The circle and the digits are drawn with analytic
 * antialiasing at twice the old raster size, so the badge stays smooth when
 * Windows scales it down for the taskbar overlay. The size id chooses the
 * circle radius (small 66%, medium 78%, large 91% of the canvas); its inner
 * glyph scales with it so every choice keeps the same proportions.
 *
 * @param label - `dot`, `1`…`9`, or `9+`.
 * @param sizeId - `small`, `medium` or `large`; unknown values fall back to medium.
 * @returns the PNG bytes.
 */
export function renderTaskbarBadgePng(label, sizeId = "medium") {
	const size = 64;
	const radius = TASKBAR_BADGE_RADII[sizeId] ?? TASKBAR_BADGE_RADII.medium;
	const scale = radius / TASKBAR_BADGE_RADII.small;
	const pixels = Buffer.alloc(size * size * 4);
	const text = label === "dot" ? "" : (label === "9+" ? "9+" : (/^[1-9]$/.test(String(label)) ? String(label) : "9"));
	const chars = text === "" ? [] : [...text];
	const single = chars.length <= 1;
	const glyphHeight = (single ? 21 : 16) * scale;
	const glyphWidth = glyphHeight * 0.58;
	const strokeHalf = (single ? 3 : 2.3) * scale;
	const gap = single ? 0 : 3.8 * scale;
	const totalWidth = chars.length === 0 ? 0 : chars.length * glyphWidth + (chars.length - 1) * gap;
	const startX = (size - totalWidth) / 2;
	const topY = (size - glyphHeight) / 2;
	const segments = [];
	for (let index = 0; index < chars.length; index += 1) {
		const glyph = TASKBAR_GLYPHS[chars[index]] ?? TASKBAR_GLYPHS["9"];
		const originX = startX + index * (glyphWidth + gap);
		for (const line of glyph) {
			for (let point = 0; point < line.length - 1; point += 1) {
				segments.push([
					originX + line[point][0] * glyphWidth,
					topY + line[point][1] * glyphHeight,
					originX + line[point + 1][0] * glyphWidth,
					topY + line[point + 1][1] * glyphHeight,
				]);
			}
		}
	}
	const center = size / 2;
	const red = [229, 72, 77];
	const white = [255, 255, 255];
	for (let y = 0; y < size; y += 1) {
		for (let x = 0; x < size; x += 1) {
			const px = x + 0.5;
			const py = y + 0.5;
			const circle = Math.max(0, Math.min(1, radius - Math.hypot(px - center, py - center) + 0.5));
			if (circle <= 0) continue;
			let glyph = 0;
			if (segments.length > 0) {
				let nearest = Number.POSITIVE_INFINITY;
				for (const [x1, y1, x2, y2] of segments) {
					const distance = distanceToSegment(px, py, x1, y1, x2, y2);
					if (distance < nearest) nearest = distance;
				}
				glyph = Math.max(0, Math.min(1, strokeHalf - nearest + 0.5)) * circle;
			}
			const offset = (y * size + x) * 4;
			pixels[offset] = Math.round(red[0] + (white[0] - red[0]) * glyph);
			pixels[offset + 1] = Math.round(red[1] + (white[1] - red[1]) * glyph);
			pixels[offset + 2] = Math.round(red[2] + (white[2] - red[2]) * glyph);
			pixels[offset + 3] = Math.round(circle * 255);
		}
	}
	const scanlines = Buffer.alloc((size * 4 + 1) * size);
	for (let y = 0; y < size; y += 1) {
		const rowStart = y * (size * 4 + 1);
		scanlines[rowStart] = 0;
		pixels.copy(scanlines, rowStart + 1, y * size * 4, (y + 1) * size * 4);
	}
	const header = Buffer.alloc(13);
	header.writeUInt32BE(size, 0);
	header.writeUInt32BE(size, 4);
	header[8] = 8;
	header[9] = 6;
	return Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		pngChunk("IHDR", header),
		pngChunk("IDAT", deflateSync(scanlines)),
		pngChunk("IEND", Buffer.alloc(0)),
	]);
}

/**
 * Encode a canonical GUID string as the 16 little-endian bytes COM expects.
 *
 * @param text - `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`.
 * @returns the GUID bytes.
 */
function guidBytes(text) {
	const match = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})$/i.exec(text);
	if (match === null) throw new Error(`invalid GUID: ${text}`);
	const bytes = Buffer.alloc(16);
	bytes.writeUInt32LE(parseInt(match[1], 16), 0);
	bytes.writeUInt16LE(parseInt(match[2], 16), 4);
	bytes.writeUInt16LE(parseInt(match[3], 16), 6);
	Buffer.from(match[4] + match[5], "hex").copy(bytes, 8);
	return bytes;
}

/** CLSID_TaskbarList, the shell's taskbar button controller. */
const CLSID_TASKBAR_LIST = "56FDF344-FD6D-11d0-958A-006097C9A090";
/** IID_ITaskbarList3, which carries SetOverlayIcon. */
const IID_TASKBAR_LIST_3 = "EA1AFB91-9E28-4B86-90E9-9E9F8A5EEFAF";
/** CoInitializeEx apartment: single-threaded, matching the shell COM objects. */
const COINIT_APARTMENTTHREADED = 0x2;
/** CLSCTX_INPROC_SERVER. */
const CLSCTX_INPROC_SERVER = 0x1;
/** RPC_E_CHANGED_MODE: already initialized on this thread with another model. */
const RPC_E_CHANGED_MODE = 0x80010106;
/** ITaskbarList3 vtable slots (IUnknown 0–2, ITaskbarList 3–7, ITaskbarList2 8, ITaskbarList3 9+). */
const TASKBAR_SLOT_RELEASE = 2;
const TASKBAR_SLOT_HR_INIT = 3;
const TASKBAR_SLOT_SET_OVERLAY_ICON = 18;

/** Cached high-level Win32 taskbar binding; `null` records a failed load. */
let nativeTaskbar;

/**
 * Load the Win32 taskbar entry points through the Desktop's own koffi.
 *
 * Everything stays in-process: the Desktop already ships koffi for its Win32
 * bindings, and `ITaskbarList3::SetOverlayIcon` accepts a window owned by
 * another process. No PowerShell or helper process is needed, matching the
 * focus path's deliberate avoidance of child processes.
 *
 * @returns the binding, or undefined when koffi/COM is unavailable.
 */
function loadNativeTaskbar() {
	if (process.platform !== "win32") return undefined;
	if (nativeTaskbar !== undefined) return nativeTaskbar ?? undefined;
	let bound;
	try {
		const modulePath = resolveNativeModule();
		if (modulePath === undefined) throw new Error("koffi not found");
		const koffi = createRequire(join(dirname(modulePath), "index.cjs"))(modulePath);
		const ole32 = koffi.load("ole32.dll");
		const user32 = koffi.load("user32.dll");
		const coInitializeEx = ole32.func("int32 __stdcall CoInitializeEx(void *reserved, uint32 coInit)");
		const coCreateInstance = ole32.func("int32 __stdcall CoCreateInstance(void *rclsid, void *punkOuter, uint32 context, void *riid, void *ppv)");
		const coUninitialize = ole32.func("void __stdcall CoUninitialize()");
		const createIconFromResourceEx = user32.func("void * __stdcall CreateIconFromResourceEx(void *presbits, uint32 size, bool fIcon, uint32 version, int cxDesired, int cyDesired, uint32 flags)");
		const destroyIcon = user32.func("bool __stdcall DestroyIcon(void *hIcon)");
		const protoHrInit = koffi.proto("int32 __stdcall DshTaskbarHrInit(void *self)");
		const protoSetOverlay = koffi.proto("int32 __stdcall DshTaskbarSetOverlay(void *self, void *hwnd, void *hicon, str16 description)");
		const protoRelease = koffi.proto("uint32 __stdcall DshComRelease(void *self)");
		const pointerSize = typeof koffi.sizeof === "function" ? koffi.sizeof("void *") : (process.arch === "ia32" ? 4 : 8);
		const method = (self, slot, proto, ...args) => {
			const vtable = koffi.decode(self, "void *");
			const fn = koffi.decode(vtable, slot * pointerSize, "void *");
			return koffi.call(fn, proto, self, ...args);
		};
		const clsid = guidBytes(CLSID_TASKBAR_LIST);
		const iid = guidBytes(IID_TASKBAR_LIST_3);
		let comUsable = false;
		let comNeedsUninitialize = false;
		let comChecked = false;
		const ensureCom = () => {
			if (comUsable) return true;
			if (comChecked) return false;
			comChecked = true;
			let result;
			try {
				result = coInitializeEx(null, COINIT_APARTMENTTHREADED);
			} catch (error) {
				warn(`taskbar COM init failed: ${error?.message ?? error}`);
				return false;
			}
			if (result === 0 || result === 1) {
				comUsable = true;
				comNeedsUninitialize = true;
				return true;
			}
			if ((result >>> 0) === RPC_E_CHANGED_MODE) {
				// Another model already initialized this thread; use that
				// apartment and do not pair it with CoUninitialize.
				comUsable = true;
				comNeedsUninitialize = false;
				return true;
			}
			warn(`taskbar COM init failed: HRESULT 0x${(result >>> 0).toString(16)}`);
			return false;
		};
		bound = {
			createIcon(png) {
				try {
					const icon = createIconFromResourceEx(png, png.length, true, 0x00030000, 0, 0, 0);
					return icon === undefined || icon === null ? undefined : icon;
				} catch (error) {
					warn(`taskbar icon creation failed: ${error?.message ?? error}`);
					return undefined;
				}
			},
			destroyIcon(icon) {
				try {
					destroyIcon(icon);
				} catch {}
			},
			createList() {
				if (!ensureCom()) return undefined;
				try {
					const out = Buffer.alloc(pointerSize);
					const created = coCreateInstance(clsid, null, CLSCTX_INPROC_SERVER, iid, out);
					if (created < 0) {
						warn(`taskbar list unavailable: HRESULT 0x${(created >>> 0).toString(16)}`);
						return undefined;
					}
					const self = koffi.decode(out, "void *");
					const initialized = method(self, TASKBAR_SLOT_HR_INIT, protoHrInit);
					if (initialized < 0) {
						try {
							method(self, TASKBAR_SLOT_RELEASE, protoRelease);
						} catch {}
						warn(`taskbar list init failed: HRESULT 0x${(initialized >>> 0).toString(16)}`);
						return undefined;
					}
					return {
						setOverlay(hwnd, icon, description) {
							try {
								const result = method(self, TASKBAR_SLOT_SET_OVERLAY_ICON, protoSetOverlay, hwnd, icon, description);
								if (result < 0) {
									warn(`taskbar overlay failed: HRESULT 0x${(result >>> 0).toString(16)}`);
									return false;
								}
								return true;
							} catch (error) {
								warn(`taskbar overlay failed: ${error?.message ?? error}`);
								return false;
							}
						},
						release() {
							try {
								method(self, TASKBAR_SLOT_RELEASE, protoRelease);
							} catch {}
						},
					};
				} catch (error) {
					warn(`taskbar list unavailable: ${error?.message ?? error}`);
					return undefined;
				}
			},
			dispose() {
				if (comNeedsUninitialize) {
					try {
						coUninitialize();
					} catch {}
					comNeedsUninitialize = false;
				}
				comUsable = false;
				comChecked = false;
			},
		};
	} catch (error) {
		warn(`native taskbar unavailable: ${error?.message ?? error}`);
		bound = null;
	}
	nativeTaskbar = bound;
	return bound ?? undefined;
}

/**
 * Own the taskbar overlay icon for one Host lifecycle.
 *
 * The controller keeps rendered HICONs cached by label, re-finds the Desktop
 * window on each update (so an Explorer restart or rebuilt window heals), and
 * clears the overlay on disposal. Any Win32 failure returns false instead of
 * throwing into the HTTP route.
 *
 * @param options - injectable platform/native/window hooks for tests.
 * @returns `{ apply, clear, dispose }`.
 */
export function createTaskbarBadgeController(options = {}) {
	const platform = options.platform ?? process.platform;
	const resolveNative = options.resolveNative ?? loadNativeTaskbar;
	const findWindow = options.findWindow ?? (() => {
		const native = loadNativeRaise();
		return native === undefined ? undefined : findDesktopWindow(native);
	});
	const onWarn = options.onWarn ?? warn;
	let native;
	let list;
	const icons = new Map();
	let disposed = false;

	const ensureNative = () => {
		if (platform !== "win32") return undefined;
		if (native !== undefined) return native ?? undefined;
		try {
			native = resolveNative() ?? null;
		} catch (error) {
			onWarn(`native taskbar unavailable: ${error?.message ?? error}`);
			native = null;
		}
		return native ?? undefined;
	};
	const ensureList = () => {
		if (list !== undefined) return list;
		const source = ensureNative();
		if (source === undefined) return undefined;
		const created = source.createList?.();
		if (created === undefined || created === null) return undefined;
		list = created;
		return list;
	};
	const dropList = () => {
		if (list === undefined) return;
		const previous = list;
		list = undefined;
		try {
			previous.release?.();
		} catch {}
	};
	const iconFor = (label, sizeId) => {
		const key = `${sizeId}:${label}`;
		if (icons.has(key)) return icons.get(key);
		const source = ensureNative();
		if (source === undefined) return undefined;
		let icon;
		try {
			icon = source.createIcon(renderTaskbarBadgePng(label, sizeId));
		} catch (error) {
			onWarn(`taskbar icon creation failed: ${error?.message ?? error}`);
			icon = undefined;
		}
		if (icon === undefined || icon === null) return undefined;
		icons.set(key, icon);
		return icon;
	};
	const sendOverlay = (state) => {
		if (disposed || platform !== "win32") return false;
		if (ensureNative() === undefined) return false;
		const handle = findWindow();
		if (handle === undefined || handle === null) return false;
		const active = state.shown === true && state.count > 0;
		const icon = active ? iconFor(taskbarBadgeLabel(state.count, state.showCount === true), state.size) : null;
		if (active && (icon === undefined || icon === null)) return false;
		const description = active ? state.description : "";
		let taskbar = ensureList();
		if (taskbar === undefined) return false;
		let applied = taskbar.setOverlay(handle, icon, description);
		if (applied !== true) {
			dropList();
			// The failure may mean the window was rebuilt; resolve it again
			// before retrying with a fresh taskbar object.
			const retryHandle = findWindow();
			if (retryHandle === undefined || retryHandle === null) return false;
			taskbar = ensureList();
			if (taskbar === undefined) return false;
			applied = taskbar.setOverlay(retryHandle, icon, description);
		}
		return applied === true;
	};
	return {
		apply(rawState) {
			const state = parseTaskbarRequest(rawState);
			if (state === undefined) return false;
			return sendOverlay(state);
		},
		clear() {
			return sendOverlay({ shown: false, count: 0, showCount: false, size: "medium", description: "" });
		},
		dispose() {
			if (disposed) return;
			// Only clean up what was actually initialized: loading koffi and
			// COM in an unused controller during plugin teardown would undo
			// the lazy-loading win for everyone who never enabled the badge.
			const source = platform === "win32" ? (native ?? undefined) : undefined;
			if (source !== undefined && list !== undefined) {
				try {
					const handle = findWindow();
					if (handle !== undefined && handle !== null) list.setOverlay(handle, null, "");
				} catch {}
			}
			for (const icon of icons.values()) {
				try {
					source?.destroyIcon?.(icon);
				} catch {}
			}
			icons.clear();
			dropList();
			try {
				source?.dispose?.();
			} catch {}
			native = undefined;
			disposed = true;
		},
	};
}

//#endregion

/** Returned when only Electron can bring the window back: see `raiseIntent`. */
export const RAISE_HIDDEN = "hidden";

/**
 * What a raise should do for a window in this state.
 *
 * Three states look alike over Win32 and are not:
 *
 *   - `iconic` — minimised. The page kept rendering, so restoring the frame is
 *     enough and Electron does not have to be involved.
 *   - `!visible` — hidden (closed to the tray). The frame is gone AND the page
 *     was told to stop; Win32 cannot undo the second half.
 *   - `pageHidden` on a visible window — either the window is covered by
 *     another app (Chromium marks it hidden) or a previous raise left it
 *     "fake visible": the frame is back but the page never resumed. Only
 *     Electron's own show() fixes the second case, and the host cannot tell
 *     the two apart, so both take the Electron path.
 *
 * Returning `"hidden"` is what keeps a frozen window from staying frozen: a
 * raw ShowWindow would re-show the frame while the page stays paused, and every
 * later click would look at a visible window and never try again.
 *
 * @param state - the window as Win32 and the page report it.
 * @returns `"restore"`, `"native"`, or `"hidden"`.
 */
export function raiseIntent({ iconic, visible, pageHidden }) {
	// Hidden beats minimised: a window that was minimised and then hidden to
	// the tray is not visible, so restoring its frame would leave the page
	// hidden and paused — Electron's own show() is the only safe path there.
	if (!visible) return "hidden";
	if (iconic) return "restore";
	if (pageHidden) return "hidden";
	return "native";
}

/**
 * Restore and focus the Desktop window from inside this process.
 *
 * @returns whether the window actually ended up in the foreground.
 */
function raiseDesktopWindowNative(pageHidden = false) {
	const native = loadNativeRaise();
	if (native === undefined) return undefined;
	const handle = findDesktopWindow(native);
	if (handle === undefined) return false;
	const intent = raiseIntent({
		iconic: native.IsIconic(handle),
		visible: native.IsWindowVisible(handle),
		pageHidden,
	});
	if (intent === "hidden") return RAISE_HIDDEN;
	// A minimised window restores with the frame alone; one that is simply
	// visible needs nothing shown at all.
	if (intent === "restore") native.ShowWindow(handle, SW_RESTORE);
	native.BringWindowToTop(handle);
	// The foreground request is the part Windows polices: a background process
	// may only take the foreground under some conditions, so on its own this is
	// not reliable. When it is refused, the window is lifted in Z-order but
	// stays unfocused, which the user reads as "nothing happened".
	//
	// Two documented ways to satisfy the lock are applied first. The ALT tap
	// makes Windows treat this as user activity (ALT is not delivered to any
	// window), and the thread attach makes the request appear to come from a
	// thread already connected to the active window. Together they cover the
	// case where the foreground grant the click carried has already lapsed.
	//
	// `AllowSetForegroundWindow` is deliberately absent: the documentation
	// grants the right to ANOTHER process, so calling it before our own request
	// buys nothing (measured: it returned false every time, while the request
	// that followed still succeeded). The retry that does help is one level up,
	// in the focus route, where the whole raise is repeated after a real pause.
	//
	// The attach/detach pair is guarded so a throw from the calls between them
	// cannot leave this thread attached to the other window's input queue.
	native.keybd_event(VK_MENU, 0, 0, 0); // ALT down
	native.keybd_event(VK_MENU, 0, KEYEVENTF_KEYUP, 0); // ALT up
	const threadId = new Uint32Array(1);
	const activate = () => {
		const foreground = native.GetForegroundWindow();
		threadId[0] = 0;
		const foregroundThread = foreground === null ? 0 : native.GetWindowThreadProcessId(foreground, threadId);
		const ownThread = native.GetCurrentThreadId();
		let attached = false;
		try {
			attached = foregroundThread !== 0 && foregroundThread !== ownThread
				&& native.AttachThreadInput(foregroundThread, ownThread, true);
			native.SetForegroundWindow(handle);
			native.BringWindowToTop(handle);
		} finally {
			if (attached) native.AttachThreadInput(foregroundThread, ownThread, false);
		}
	};
	activate();
	// One attempt per call. The retry that matters lives one level up, in the
	// focus route: it calls this whole raise up to three times with a real
	// pause between attempts, which is what gives the ALT tap time to land.
	// Repeating `activate()` back to back here bought nothing measurable.
	return native.GetForegroundWindow() === handle;
}

/**
 * Raise the Desktop window through the app's own deep link.
 *
 * Last resort, for a build that does not ship the FFI binding. The deep link
 * goes through Windows, and the second instance's foreground request can be
 * refused when the launch comes from a background process — which is why it is
 * the fallback and not the primary path.
 */
function raiseDesktopWindowDeepLink() {
	// `explorer.exe` hands the URL to the registered protocol handler and
	// exits. Its exit code is 1 even when the hand-off worked, so the code is
	// no verdict — only a spawn error is one. That is why this does not go
	// through `launcher()`, whose contract is "exit 0 means it worked".
	//
	// `cmd /c start "" <url>` was the original route and is kept only as a
	// fallback: measured on 0.2.1-rc.5 with the window hidden, it exits 0 and
	// the window stays hidden — a silent failure that looked like success.
	//
	// `spawn`, NOT `spawnSync`: this is the last resort, and blocking the
	// Host's event loop would stall every other HTTP request — including
	// streamed output — while the user waits on a click.
	try {
		const child = spawn("explorer.exe", [FOCUS_DEEP_LINK], { windowsHide: true, stdio: "ignore" });
		child.on("error", () => launcher("cmd.exe", ["/d", "/s", "/c", "start", "", FOCUS_DEEP_LINK]));
		child.unref();
	} catch {
		launcher("cmd.exe", ["/d", "/s", "/c", "start", "", FOCUS_DEEP_LINK]);
	}
}

/**
 * Start a short-lived launcher without blocking, reporting failures once.
 *
 * The exit code matters as much as the spawn: `open` exits non-zero when no
 * application handles the request (macOS: "Unable to find application for
 * URL"), and a launch that never happened must not look exactly like one
 * that did.
 *
 * @param command - the executable to run.
 * @param args - its arguments.
 * @param done - called with whether the launcher exited cleanly; optional,
 *   so a caller can chain a fallback.
 */
function launcher(command, args, done) {
	try {
		const child = spawn(command, args, { windowsHide: true, stdio: "ignore" });
		child.on("error", (error) => {
			warn(`could not launch ${command}: ${error?.message ?? error}`);
			done?.(false);
		});
		child.on("exit", (code) => {
			const ok = code === 0;
			if (!ok) warn(`${command} exited ${code}: ${args.join(" ")}`);
			done?.(ok);
		});
		child.unref();
	} catch (error) {
		warn(`could not launch ${command}: ${error?.message ?? error}`);
		done?.(false);
	}
}

/**
 * One line in the Host log.
 *
 * Unlike `warn`, deliberately NOT deduplicated: routine events are the point.
 * For a click that reports "nothing happened", one line per attempt answers
 * whether the request ever reached this process — `focus click` says it
 * arrived. The update check uses the same channel for its one-per-day
 * `asking <registry>` line, which is what a "why is the version stale?"
 * report needs.
 *
 * @param message - what happened.
 */
function log(message) {
	try {
		// eslint-disable-next-line no-console -- the Host has no logger on this context
		console.log(`notify-sounds: ${message}`);
	} catch {
		// Reporting must never become the failure.
	}
}

/**
 * Report a degraded path once, without failing the click.
 *
 * The raise has several ways to fall back silently, and a user's only symptom
 * is "clicking did nothing" — which cannot be diagnosed from the UI. One line
 * per distinct problem is enough to explain it from the Host log.
 *
 * @param message - what went wrong.
 */
function warn(message) {
	try {
		if (warned.has(message)) return;
		warned.add(message);
		// eslint-disable-next-line no-console -- the Host has no logger on this context
		console.warn(`notify-sounds: ${message}`);
	} catch {
		// Reporting must never become the failure.
	}
}

/** Messages already reported, so a repeated click does not repeat the warning. */
const warned = new Set();

//#endregion

/**
 * Raise the Desktop's primary window.
 *
 * The renderer cannot do this itself: `window.focus()` only focuses the page
 * inside the window, and the sandboxed preload bridge exposes no window
 * control. On Windows this process raises the window itself over FFI, falling
 * back to the app's deep link. macOS and Linux use the platform opener.
 *
 * Every failure mode leaves the click a harmless no-op.
 */
function tryRaiseNative(pageHidden = false) {
	// Outcomes: `true` = raised, `false` = Windows attempted and failed,
	// `undefined` = not attempted (other platform, or koffi unavailable),
	// `RAISE_HIDDEN` = only Electron can show the window.
	if (process.platform !== "win32") return undefined;
	try {
		return raiseDesktopWindowNative(pageHidden);
	} catch (error) {
		warn(`native raise failed: ${error?.message ?? error}`);
		return false;
	}
}

/** Raise the window through the app's own deep link; last resort. */
function focusDesktopWindowDeepLink() {
	try {
		if (process.platform === "win32") {
			raiseDesktopWindowDeepLink();
		} else if (process.platform === "darwin") {
			log("raising via open -b");
			launcher("open", ["-b", MACOS_BUNDLE_ID], (ok) => {
				if (!ok) launcher("open", [FOCUS_DEEP_LINK]);
			});
		} else {
			log("raising via xdg-open + deep link");
			launcher("xdg-open", [FOCUS_DEEP_LINK]);
		}
	} catch (error) {
		warn(`focus fallback failed: ${error?.message ?? error}`);
	}
}

//#region update check

/** Route the browser half reads the update check through. */
export const UPDATE_CHECK_PATH = "/notify-sounds/update/check";

/** Route the browser half reads a session's goal phase through. */
export const GOAL_PHASE_PATH = "/notify-sounds/goal";

/** The npm package this plugin publishes as — the only name the check ever asks for. */
const UPDATE_PACKAGE = "dsh-plugin-notify-sounds";

/**
 * Registries the update check consults, in order.
 *
 * HTTPS and hardcoded on purpose: this is the one place the plugin asks the
 * outside world for something it may later act on, so nothing about it is
 * configurable. The second entry is the mainland-China mirror, matching the
 * install source DSH itself offers.
 */
const UPDATE_REGISTRIES = ["https://registry.npmjs.org", "https://registry.npmmirror.com"];

/**
 * How long one successful check result is trusted before the next check runs.
 *
 * A FAILURE is not trusted this long — see `UPDATE_FAILURE_TTL_MS`.
 */
const UPDATE_CHECK_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * How long a failed check is cached.
 *
 * Deliberately short. A failure is usually a transient network or proxy
 * problem, and caching it for the full day meant one blip left the Settings
 * row reading "check failed" until tomorrow — the row looked broken long
 * after the cause was gone. A minute is long enough to collapse the pair of
 * callers a page load produces (the row's own mount plus a user click), and
 * short enough that the next look is a fresh answer.
 */
const UPDATE_FAILURE_TTL_MS = 60 * 1000;

/** Minimum spacing between real requests, so a held-down button cannot hammer a registry. */
const UPDATE_CHECK_SPACING_MS = 15 * 1000;

/**
 * Bound on each registry request. Both registries are asked at once, so this is
 * the wait for a dead source, not a sum: a cold connection on a slow route took
 * about 1s to resolve the name and up to about 7s to the first byte from the mirror.
 */
const UPDATE_FETCH_TIMEOUT_MS = 15 * 1000;

/** Once one registry has answered, the other gets this long before the check stops waiting for it. */
const UPDATE_GRACE_MS = 3 * 1000;
const UPDATE_MAX_RESPONSE_BYTES = 256 * 1024;

/** Result of the last check, and when the last real request went out. */
const updateCheck = { checkedAt: 0, requestedAt: 0, result: undefined };

/** The check currently in flight, if any — callers join it instead of starting a second one. */
let checkInFlight;

/**
 * Parse `major.minor.patch` with an optional prerelease tag.
 *
 * Anchored at both ends on purpose: this validates an answer that arrived
 * over the network, and `1.8.5-junk-here` or `1.8.5.9` must be rejected
 * rather than read as `1.8.5`. Build metadata (`+sha`) is accepted and
 * ignored, as semver says it must be for ordering.
 *
 * @returns the parts, or undefined when the text is not a version.
 */
export function parseVersion(text) {
	const parts = parseVersionParts(text);
	if (parts === undefined) return undefined;
	const major = Number(parts.major);
	const minor = Number(parts.minor);
	const patch = Number(parts.patch);
	// Reject components that cannot be represented exactly rather than
	// silently rounding a huge version into a different one.
	if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) return undefined;
	return [major, minor, patch, parts.prerelease];
}

/**
 * Parse a semver string into its canonical numeric text and prerelease.
 *
 * Numeric core components reject leading zeros; prerelease identifiers are
 * non-empty dot-separated ASCII alphanumerics/hyphens, and numeric identifiers
 * reject leading zeros. Build metadata is validated syntactically and ignored
 * for ordering. Keeping the core components as text lets {@link compareVersions}
 * compare arbitrarily large numbers without losing precision.
 *
 * @param text - candidate version.
 * @returns the raw parts, or undefined when the text is not a strict version.
 */
function parseVersionParts(text) {
	if (typeof text !== "string") return undefined;
	const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(text);
	if (match === null) return undefined;
	const prerelease = match[4] ?? "";
	for (const identifier of prerelease === "" ? [] : prerelease.split(".")) {
		if (/^\d+$/.test(identifier) && identifier.length > 1 && identifier.startsWith("0")) return undefined;
	}
	return { major: match[1], minor: match[2], patch: match[3], prerelease };
}

/**
 * Compare two canonical non-negative decimal strings without Number conversion.
 *
 * @param left - digits without leading zeros (except "0").
 * @param right - digits without leading zeros (except "0").
 * @returns negative, 0, or positive.
 */
function compareNumericText(left, right) {
	if (left.length !== right.length) return left.length < right.length ? -1 : 1;
	if (left === right) return 0;
	return left < right ? -1 : 1;
}

/**
 * Compare two versions the way an npm `latest` tag is meant to be compared.
 *
 * @returns negative when `a` sorts before `b`, 0 when they are the same
 *   release, positive when `a` sorts after; `NaN` when either is not a version.
 */
export function compareVersions(a, b) {
	const left = parseVersionParts(a);
	const right = parseVersionParts(b);
	if (left === undefined || right === undefined) return NaN;
	for (const key of ["major", "minor", "patch"]) {
		const order = compareNumericText(left[key], right[key]);
		if (order !== 0) return order;
	}
	return comparePrerelease(left.prerelease, right.prerelease);
}

/**
 * Compare two prerelease fields the way semver defines it, not as strings.
 *
 * Plain string order gets the common case wrong: `rc.10` sorts BEFORE `rc.9`
 * ("1" < "9"), so a registry whose `latest` points at a later release candidate
 * would look older than the one already installed and the update would never be
 * offered. The rules are: identifiers are compared field by field; a numeric
 * field compares numerically and ranks below an alphanumeric one; an
 * alphanumeric field compares in ASCII order; and when every shared field is
 * equal, the one with MORE fields wins (`1.0.0-rc.1` < `1.0.0-rc.1.1`).
 *
 * @param left - the prerelease field of the first version, "" for a release.
 * @param right - the prerelease field of the second version.
 * @returns negative, 0, or positive.
 */
function comparePrerelease(left, right) {
	if (left === right) return 0;
	// A release outranks any of its own prereleases (1.5.0 > 1.5.0-rc.1).
	if (left === "") return 1;
	if (right === "") return -1;
	const a = left.split(".");
	const b = right.split(".");
	for (let i = 0; i < Math.max(a.length, b.length); i++) {
		const x = a[i];
		const y = b[i];
		if (x === undefined) return -1;
		if (y === undefined) return 1;
		const numericX = /^\d+$/.test(x);
		const numericY = /^\d+$/.test(y);
		if (numericX && numericY) {
			const order = compareNumericText(x, y);
			if (order !== 0) return order;
			continue;
		}
		// A numeric identifier always ranks below an alphanumeric one.
		if (numericX !== numericY) return numericX ? -1 : 1;
		if (x !== y) return x < y ? -1 : 1;
	}
	return 0;
}

/**
 * The version this installation ships, read from the package's own manifest.
 *
 * @returns the version, or undefined when the manifest is unreadable.
 */
function readOwnVersion(root) {
	try {
		const manifest = root === undefined
			? new URL("../package.json", import.meta.url)
			: join(root, "package.json");
		const parsed = JSON.parse(readFileSync(manifest, "utf8"));
		return typeof parsed.version === "string" ? parsed.version : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Read a response body under a hard size cap.
 *
 * The check asks for one small JSON document; anything longer is either not
 * that document or is trying to be more than one, and neither is worth
 * buffering. Chunks are counted as they arrive and the read is abandoned at
 * the cap.
 */
async function readCappedBytes(response, cap) {
	const declared = Number(response.headers.get("content-length") ?? 0);
	if (Number.isFinite(declared) && declared > cap) {
		try {
			await response.body?.cancel?.();
		} catch {}
		throw new Error("response too large");
	}
	const reader = response.body?.getReader?.();
	if (reader === undefined) throw new Error("response has no body");
	const chunks = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > cap) {
			try {
				await reader.cancel();
			} catch {}
			throw new Error("response too large");
		}
		chunks.push(value);
	}
	const merged = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return merged;
}

/**
 * Route the page uses to read and write uploaded sounds. Exported so the
 * tests can cross-check the Client half's spelling.
 */
export const SOUND_PATH = "/notify-sounds/sound";

/** Largest uploaded sound accepted, in bytes. */
export const SOUND_MAX_BYTES = 3 * 1024 * 1024;

/**
 * Stable machine-readable failure codes of the sound store. They are returned
 * by `writeSoundFile`/`deleteSoundFile` and mirrored in the route's JSON error
 * body, so callers can tell a missing profile (503) or storage I/O failure
 * (500) from an unsupported/empty upload (415) or an oversized one (413).
 */
export const SOUND_ERROR_CODES = Object.freeze({
	NO_PROFILE: "no-profile",
	EMPTY: "empty",
	TOO_LARGE: "too-large",
	UNSUPPORTED_FORMAT: "unsupported-format",
	IO: "io-error",
});

/** HTTP status each sound-store failure code maps to. */
const SOUND_ERROR_STATUS = new Map([
	[SOUND_ERROR_CODES.NO_PROFILE, 503],
	[SOUND_ERROR_CODES.IO, 500],
	[SOUND_ERROR_CODES.EMPTY, 415],
	[SOUND_ERROR_CODES.UNSUPPORTED_FORMAT, 415],
	[SOUND_ERROR_CODES.TOO_LARGE, 413],
]);

/** Retry budget for transient Windows rename locks. */
const SOUND_RENAME_ATTEMPTS = 4;
const SOUND_RENAME_RETRY_MS = 25;

/**
 * The only file names the sound directory may contain: a lowercase sha256 and
 * a short extension. Anything else is refused outright rather than cleaned, so
 * a hand-edited configuration cannot walk out of the directory.
 */
const SOUND_FILE_PATTERN = /^[a-f0-9]{64}\.(?:mp3|wav|ogg|m4a|flac)$/;

/** Directory under the profile that holds uploaded sounds. */
const SOUND_DIRECTORY = "notify-sounds";

/** Default async filesystem used by the sound store (tests can inject a fake via options.fs). */
const SOUND_FS = { lstat, mkdir, open, rename, rm, stat, writeFile };

/** Container formats this store accepts, identified by magic bytes. */
const SOUND_FORMATS = [
	{ extension: "flac", mime: "audio/flac", matches: (b) => b[0] === 0x66 && b[1] === 0x4c && b[2] === 0x61 && b[3] === 0x43 },
	{ extension: "ogg", mime: "audio/ogg", matches: (b) => b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53 },
	{
		extension: "wav",
		mime: "audio/wav",
		matches: (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x41 && b[10] === 0x56 && b[11] === 0x45,
	},
	{ extension: "m4a", mime: "audio/mp4", matches: (b) => b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70 },
	{
		extension: "mp3",
		mime: "audio/mpeg",
		matches: (b) => (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0),
	},
];

/**
 * Normalize a profile-options argument so callers may pass either a profile
 * directory string or an options object.
 *
 * @param options - profile options, or a profile directory string.
 * @returns an options object.
 */
function profileOptionsOf(options) {
	return typeof options === "string" ? { profileDir: options } : options ?? {};
}

/**
 * The uploaded-sound directory for this installation, or undefined when there
 * is no profile (a development checkout): then nothing is stored and the page
 * keeps using the legacy inline payload.
 *
 * @param options - profile directory/context override.
 * @returns the absolute directory, or undefined.
 */
function soundsDirectory(options = {}) {
	const profile = profileDirectory(import.meta.url, options);
	return profile === undefined ? undefined : join(profile, SOUND_DIRECTORY, "sounds");
}

/**
 * Resolve one stored sound by name, refusing anything that is not a plain
 * digest-plus-extension inside the directory.
 *
 * @param fileName - the name the page asked for.
 * @param options - profile directory/context override.
 * @returns the absolute path, or undefined when the name is not one of ours.
 */
export function soundFilePath(fileName, options = {}) {
	if (typeof fileName !== "string" || !SOUND_FILE_PATTERN.test(fileName)) return undefined;
	const directory = soundsDirectory(profileOptionsOf(options));
	return directory === undefined ? undefined : join(directory, fileName);
}

/**
 * Whether one path currently names a file.
 *
 * @param fs - async filesystem implementation.
 * @param path - the path to inspect.
 * @returns whether stat succeeds and reports a regular file.
 */
async function isFile(fs, path) {
	try {
		// lstat when available: a symlink planted inside the sounds directory
		// must not count as one of our stored files (nor be served on read).
		const info = await (fs.lstat ?? fs.stat)(path);
		if (typeof info?.isSymbolicLink === "function" && info.isSymbolicLink()) return false;
		return typeof info?.isFile === "function" ? info.isFile() : true;
	} catch {
		return false;
	}
}

/**
 * Rename a finished temp file into place, retrying the transient lock errors
 * Windows reports as EPERM/EBUSY. Other failures (or exhausting the budget)
 * propagate to the caller.
 *
 * @param fs - async filesystem implementation.
 * @param from - temporary path.
 * @param to - destination path.
 */
async function renameWithRetry(fs, from, to) {
	for (let attempt = 0; ; attempt += 1) {
		try {
			await fs.rename(from, to);
			return;
		} catch (error) {
			const retryable = error?.code === "EPERM" || error?.code === "EBUSY";
			if (!retryable || attempt >= SOUND_RENAME_ATTEMPTS - 1) throw error;
			await new Promise((resolve) => setTimeout(resolve, SOUND_RENAME_RETRY_MS * (attempt + 1)));
		}
	}
}

/**
 * Write one uploaded sound and report a stable result.
 *
 * The name is the sha256 of the bytes, so the same audio uploaded twice — or
 * migrated twice — lands on the same file and nothing has to be reconciled.
 * A partially written file is never visible: the bytes go to a uniquely named
 * temp file (`<pid>` + random suffix) and are renamed into place, and the temp
 * file is always cleaned up. An existing target is left untouched because its
 * content is by definition already identical.
 *
 * @param bytes - the uploaded audio.
 * @param options - optional profile override (`profileDir`/`profileContext`)
 *   and an optional async `fs` implementation for tests.
 * @returns `{ ok: true, file }` or `{ ok: false, code }` with a stable
 *   {@link SOUND_ERROR_CODES} code.
 */
export async function writeSoundFile(bytes, options = {}) {
	const settings = profileOptionsOf(options);
	const fs = settings.fs ?? SOUND_FS;
	try {
		const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
		if (buffer.length === 0) return { ok: false, code: SOUND_ERROR_CODES.EMPTY };
		if (buffer.length > SOUND_MAX_BYTES) return { ok: false, code: SOUND_ERROR_CODES.TOO_LARGE };
		const format = SOUND_FORMATS.find((candidate) => candidate.matches(buffer));
		if (format === undefined) return { ok: false, code: SOUND_ERROR_CODES.UNSUPPORTED_FORMAT };
		const directory = soundsDirectory(settings);
		if (directory === undefined) return { ok: false, code: SOUND_ERROR_CODES.NO_PROFILE };
		const fileName = `${createHash("sha256").update(buffer).digest("hex")}.${format.extension}`;
		const target = join(directory, fileName);
		if (await isFile(fs, target)) return { ok: true, file: fileName };
		await fs.mkdir(directory, { recursive: true });
		const temporary = join(directory, `${fileName}.${process.pid}.${randomBytes(8).toString("hex")}.tmp`);
		try {
			await fs.writeFile(temporary, buffer);
			await renameWithRetry(fs, temporary, target);
		} catch (error) {
			// POSIX renames straight over an existing file; Windows refuses with
			// EPERM/EBUSY. Two windows uploading the same bytes race here: the
			// other one already wrote this exact content-addressed file, so a
			// refusal is the outcome we wanted, not a failure.
			if (await isFile(fs, target)) return { ok: true, file: fileName };
			throw error;
		} finally {
			try {
				await fs.rm(temporary, { force: true });
			} catch {}
		}
		return { ok: true, file: fileName };
	} catch (error) {
		// A read-only profile or a full disk must not take the route down: the
		// caller reports the I/O failure and the page keeps whatever it had.
		warn(`sound write failed: ${error?.message ?? error}`);
		return { ok: false, code: SOUND_ERROR_CODES.IO };
	}
}

/**
 * Delete one stored sound, ignoring a name that is not ours, a missing profile
 * and a file that is already gone.
 *
 * @param fileName - the name to remove.
 * @param options - optional profile override and async `fs` implementation.
 * @returns `{ ok: true }`, or `{ ok: false, code }` on an I/O failure.
 */
export async function deleteSoundFile(fileName, options = {}) {
	const settings = profileOptionsOf(options);
	if (typeof fileName !== "string" || !SOUND_FILE_PATTERN.test(fileName)) return { ok: true };
	const directory = soundsDirectory(settings);
	if (directory === undefined) return { ok: true };
	const fs = settings.fs ?? SOUND_FS;
	try {
		await fs.rm(join(directory, fileName), { force: true });
		return { ok: true };
	} catch (error) {
		warn(`sound delete failed: ${error?.message ?? error}`);
		return { ok: false, code: SOUND_ERROR_CODES.IO };
	}
}


/**
 * The MIME type for a stored name.
 *
 * @param fileName - a name already accepted by `soundFilePath`.
 * @returns the content type to serve it with.
 */
export function soundMimeType(fileName) {
	const extension = fileName.slice(fileName.lastIndexOf(".") + 1);
	return SOUND_FORMATS.find((format) => format.extension === extension)?.mime ?? "application/octet-stream";
}

/**
 * Read a request body no larger than `limit`.
 *
 * The stream is abandoned the moment the cap is crossed rather than read to
 * the end: an oversized upload is a mistake or an attack, and neither deserves
 * the bandwidth.
 *
 * @param req - the incoming request.
 * @param limit - the largest body accepted.
 * @returns the body, or undefined when it is too large.
 */
async function readRequestBytes(req, limit) {
	const chunks = [];
	let total = 0;
	for await (const chunk of req) {
		total += chunk.length;
		if (total > limit) return undefined;
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

/**
 * Read one stored sound asynchronously after checking its size first.
 *
 * The file is opened once and stat'd through the handle, so the size check and
 * the read describe the same file. Missing paths (and non-files) are reported
 * as not found; an oversize file is refused before its bytes are buffered.
 * With `headOnly`, the bytes are not read at all: the stat check is enough to
 * answer a HEAD request with an accurate content-length.
 *
 * @param file - absolute stored-file path.
 * @param options - `{ headOnly }` to skip reading the body.
 * @returns `{ ok: true, bytes }`, `{ ok: true, size }` for headOnly, `{ ok: false, notFound: true }`, or `{ ok: false, code }`.
 */
async function readStoredSound(file, { headOnly = false } = {}) {
	let handle;
	try {
		// Refuse a symlink before opening it: a planted link could otherwise
		// make the content-addressed route serve bytes from outside the store.
		const linkInfo = await lstat(file);
		if (typeof linkInfo.isSymbolicLink === "function" && linkInfo.isSymbolicLink()) return { ok: false, notFound: true };
		handle = await open(file, "r");
		const info = await handle.stat();
		if (typeof info.isFile === "function" && !info.isFile()) return { ok: false, notFound: true };
		if (info.size > SOUND_MAX_BYTES) return { ok: false, code: SOUND_ERROR_CODES.TOO_LARGE };
		if (headOnly) return { ok: true, size: info.size };
		const bytes = await handle.readFile();
		if (bytes.length > SOUND_MAX_BYTES) return { ok: false, code: SOUND_ERROR_CODES.TOO_LARGE };
		return { ok: true, bytes };
	} catch (error) {
		if (error?.code === "ENOENT" || error?.code === "ENOTDIR" || error?.code === "EISDIR" || error?.code === "EINVAL") {
			return { ok: false, notFound: true };
		}
		throw error;
	} finally {
		try {
			await handle?.close();
		} catch {}
	}
}

/**
 * Write a stable JSON error response for a sound-store failure code.
 *
 * @param res - the route response.
 * @param code - one of {@link SOUND_ERROR_CODES}.
 */
function sendSoundError(res, code) {
	res.statusCode = SOUND_ERROR_STATUS.get(code) ?? 500;
	res.setHeader("content-type", "application/json");
	res.end(JSON.stringify({ error: code }));
}

/**
 * Whether a directory looks like a DSH profile, not merely a repository with a
 * lockfile. DSH's profile init writes a `package.json` carrying
 * `dsh.profile` (and its bundle list); a plugin's own source checkout does not.
 *
 * @param dir - candidate directory.
 * @returns whether the directory holds a parsed profile manifest.
 */
function hasProfileManifest(dir) {
	try {
		const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
		if (manifest === null || typeof manifest !== "object" || Array.isArray(manifest)) return false;
		if (manifest.dsh !== null
			&& typeof manifest.dsh === "object"
			&& manifest.dsh.profile !== null
			&& typeof manifest.dsh.profile === "object"
			&& !Array.isArray(manifest.dsh.profile)) {
			return true;
		}
		return typeof manifest.name === "string" && manifest.name.startsWith("dsh-profile-");
	} catch {
		return false;
	}
}

/**
 * The profile directory that owns this installation, when there is one.
 *
 * Sources, in order:
 *
 *   - an explicit `options.profileDir` (tests/callers) or the launcher's
 *     `profileContext.dir` service (DSH 0.4). The plugin may be installed via
 *     `link:`/a symlink whose realpath lives outside the profile, so walking
 *     up from `import.meta.url` cannot find the profile in that layout — the
 *     Host context is authoritative.
 *   - `DSH_PROFILE_DIR`, when set. On the Host it normally is not (it is
 *     injected into the model's shell calls), so this is a bonus fallback.
 *   - the filesystem. A profile-installed plugin is
 *     `<profile>/node_modules/<name>` (a real directory in DSH's own
 *     installer, and `.pnpm/<name>@<version>/node_modules/<name>` under a
 *     plain pnpm install), so the nearest ancestor holding both
 *     `pnpm-lock.yaml` and a profile `package.json` is the profile. Requiring
 *     the profile manifest keeps a source checkout with its own lockfile from
 *     being mistaken for one.
 *
 * @param moduleUrl - this module's URL; the test passes a fixture's.
 * @param options - optional `{ profileDir, profileContext, env }` overrides.
 * @returns the profile directory, or undefined.
 */
export function profileDirectory(moduleUrl = import.meta.url, options = {}) {
	const settings = profileOptionsOf(options);
	if (typeof settings.profileDir === "string" && settings.profileDir !== "") return settings.profileDir;
	const contextDir = settings.profileContext?.dir;
	if (typeof contextDir === "string" && contextDir !== "") return contextDir;
	const env = settings.env ?? process.env;
	const fromEnv = env?.DSH_PROFILE_DIR;
	if (typeof fromEnv === "string" && fromEnv !== "") return fromEnv;
	try {
		let dir = fileURLToPath(new URL("..", moduleUrl));
		for (let level = 0; level < 6; level += 1) {
			const parent = dirname(dir);
			if (parent === dir) break;
			if (existsSync(join(parent, "pnpm-lock.yaml")) && hasProfileManifest(parent)) return parent;
			dir = parent;
		}
	} catch {
		// A URL that cannot be resolved simply reports no profile.
	}
	return undefined;
}

/**
 * Read DSH 0.4's `profileContext` service from a plugin Context without
 * requiring it as an injection (custom/non-profile launches do not have one).
 *
 * @param ctx - the plugin Context.
 * @returns the profile context when it names a directory, or undefined.
 */
function profileContextOf(ctx) {
	try {
		const context = typeof ctx?.get === "function" ? ctx.get("profileContext") : ctx?.profileContext;
		if (context === null || typeof context !== "object") return undefined;
		return typeof context.dir === "string" && context.dir !== "" ? context : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Find this package's entry in a pnpm lockfile.
 *
 * Supports the normal `name@<semver>` key (including a peer suffix after the
 * version) plus `name@file:...` and `name@link:...` local installs. Those local
 * installs are deliberately registered by the package manager, so they must
 * not be reported as an unregistered tree just because their spec is not a
 * version number.
 *
 * @param lock - decoded lockfile text.
 * @returns `{ kind: 'version', recorded }` or `{ kind: 'spec', recorded }`, or undefined.
 */
function lockfileInstallation(lock) {
	// Only the version segment, deliberately. Dependency keys in a pnpm
	// lockfile can carry a peer suffix — `name@1.8.4(@scope/peer@3.18.4)`
	// — and a looser `[^:\s]*` swallowed that whole parenthetical. The
	// comparison below then saw a "recorded" version that never existed
	// and told the user to reinstall a perfectly good installation.
	const match = new RegExp(
		`^\\s*['"]?${UPDATE_PACKAGE}@(?:(\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?)|((?:file|link):[^\\s'"]+))`,
		"m",
	).exec(lock);
	if (match !== null) {
		return match[1] !== undefined
			? { kind: "version", recorded: match[1] }
			: { kind: "spec", recorded: match[2].replace(/:$/, "") };
	}
	// pnpm 11 / lockfile v9 stores local file:/link: dependencies only in the
	// importer block (specifier + version), not as a package key:
	//
	//   importers:
	//     .:
	//       dependencies:
	//         dsh-plugin-notify-sounds:
	//           specifier: link:../plugin
	//           version: link:../plugin
	//
	// Read just that nested `version:` line for local specs; semver entries
	// still come from the normal `<name>@<version>` snapshot key above.
	const lines = lock.split(/\r?\n/u);
	const keyPattern = new RegExp(`^(\\s*)['"]?${UPDATE_PACKAGE}['"]?\\s*:\\s*$`);
	for (let index = 0; index < lines.length; index += 1) {
		const keyMatch = keyPattern.exec(lines[index]);
		if (keyMatch === null) continue;
		const keyIndent = keyMatch[1].length;
		for (let next = index + 1; next < lines.length; next += 1) {
			const line = lines[next];
			if (line.trim() === "") continue;
			const lineIndent = /^\s*/u.exec(line)[0].length;
			if (lineIndent <= keyIndent) break;
			const versionMatch = /^\s+version:\s*(.+?)\s*$/u.exec(line);
			if (versionMatch === null) continue;
			const recorded = versionMatch[1].replace(/^['"]|['"]$/gu, "");
			if (/^(?:file|link):/u.test(recorded)) return { kind: "spec", recorded };
		}
	}
	return undefined;
}

/**
 * How the running package relates to what the profile's package manager
 * recorded for it.
 *
 * This plugin no longer installs its own releases (as of 1.8.0): a release
 * reaches a profile through the package manager, which also owns the
 * lockfile. A tree that arrived by any other route looks identical on disk
 * while the lockfile still pins an older version — and the next
 * `pnpm install` in that profile silently restores the old one. Reading the
 * version the lockfile would restore lets the Settings row say so instead of
 * leaving the user to discover it after the next plugin operation.
 *
 * This is the prompt that turns a self-update into a permanent one: a
 * 1.7.0 install that updated itself to 1.8.6 has the new files but the old
 * record, and the row is where it says so.
 *
 * Every part is optional: no profile directory, no lockfile or an unreadable
 * one simply reports nothing, and the row keeps its normal wording.
 *
 * @param current - the version actually on disk.
 * @returns the fields the check payload mirrors to the row.
 */
export function installationProvenance(current, options = {}) {
	const settings = profileOptionsOf(options);
	let profileDir;
	try {
		profileDir = profileDirectory(import.meta.url, settings);
	} catch {
		return {};
	}
	if (profileDir === undefined) return {};
	// The profile name does not depend on the lockfile: even a profile with a
	// missing or unreadable lockfile still knows which profile it is, and the
	// CLI guidance must carry `--profile <name>` rather than falling back to
	// the default profile.
	const env = settings.env ?? process.env;
	const profile = typeof settings.profileContext?.name === "string" && settings.profileContext.name !== ""
		? settings.profileContext.name
		: typeof env?.DSH_PROFILE === "string" && env.DSH_PROFILE !== ""
			? env.DSH_PROFILE
			: basename(profileDir);
	let recorded;
	let unregistered = false;
	try {
		const lock = readFileSync(join(profileDir, "pnpm-lock.yaml"), "utf8");
		const entry = lockfileInstallation(lock);
		recorded = entry?.recorded;
		unregistered = entry?.kind === "version" && current !== undefined && recorded !== current;
	} catch {
		// No readable lockfile: report the profile name only.
	}
	return { recorded, unregistered, profile };
}

/**
 * Ask the registries for the newest published version of this plugin.
 *
 * Every failure mode — offline, refused, oversized, malformed — becomes a
 * result the UI can show, never a throw. This stage only reads: nothing is
 * written to disk and nothing is executed. Since 1.8.0 installation belongs
 * to the package manager, so the answer is a version number and nothing else:
 * no tarball URL is needed, and one is not asked for.
 *
 * A successful answer is cached for a day; a failure for one minute (see
 * `UPDATE_FAILURE_TTL_MS`) — a blip must not blank the row until tomorrow.
 *
 * @param options - `force` asks again inside the freshness window (the
 *   button); otherwise a recent result is returned as-is.
 * @returns `{ ok, current, latest, updateAvailable, checkedAt }`, or
 *   `{ ok: false, current, error }` when no registry answered.
 */
export async function checkForUpdate(options = {}) {
	// Two callers arriving together — a forced check landing on an automatic
	// one, or a refresh after TTL expiry — must not become two requests. Check
	// this BEFORE the freshness/spacing cache returns: while a refresh is in
	// flight the previous result is still cached (and the spacing timer was
	// just reset by the first caller), so a second caller must join the same
	// in-flight promise instead of taking the stale cache or starting another.
	if (checkInFlight !== undefined) return checkInFlight;
	const now = Date.now();
	const ttl = updateCheck.result?.ok === false ? UPDATE_FAILURE_TTL_MS : UPDATE_CHECK_TTL_MS;
	if (options.force !== true && updateCheck.result !== undefined && now - updateCheck.checkedAt < ttl) {
		return updateCheck.result;
	}
	// Spacing applies to real requests of every kind: a forced check may
	// refresh, it may not become a load generator.
	if (now - updateCheck.requestedAt < UPDATE_CHECK_SPACING_MS && updateCheck.result !== undefined) {
		return updateCheck.result;
	}
	updateCheck.requestedAt = now;
	checkInFlight = (async () => {
		const current = readOwnVersion(options.root);
		const answer = await fetchRegistryAnswer();
		if (answer.version === undefined) {
			const result = { ok: false, current, error: "no registry answered", sources: answer.sources, ...installationProvenance(current, options) };
			updateCheck.checkedAt = now;
			updateCheck.result = result;
			return result;
		}
		const ordering = current === undefined ? NaN : compareVersions(current, answer.version);
		const result = {
			ok: true,
			current,
			latest: answer.version,
			updateAvailable: Number.isFinite(ordering) && ordering < 0,
			checkedAt: now,
			sources: answer.sources,
			...installationProvenance(current, options),
		};
		updateCheck.checkedAt = now;
		updateCheck.result = result;
		return result;
	})();
	try {
		return await checkInFlight;
	} finally {
		checkInFlight = undefined;
	}
}

/**
 * Ask both registries for this plugin's newest release and believe only a
 * well-formed answer.
 *
 * Both are asked at once. The mirror syncs on its own schedule, so when both
 * answer the newer version is the one reported. A dead or slow registry costs
 * at most {@link UPDATE_GRACE_MS} after the other has answered, instead of a
 * full timeout before the other one is tried.
 *
 * The response is untrusted input, so the version has to parse as a version
 * (`parseVersion` is anchored). Anything else counts as a failed source.
 *
 * @returns `{ registry, version, sources }`, where `version` is undefined when
 *   no registry produced an answer worth believing, and `sources` records what
 *   each registry did for the row and the Host log.
 */
async function fetchRegistryAnswer() {
	const sources = UPDATE_REGISTRIES.map((registry) => ({ registry, version: undefined, error: undefined }));
	const controllers = sources.map(() => new AbortController());
	log(`update check: asking ${UPDATE_REGISTRIES.join(" and ")}`);
	const attempts = sources.map((source, index) => askRegistry(source.registry, controllers[index]).then(
		(version) => { source.version = version; },
		(error) => { if (source.error === undefined) source.error = describeFailure(error); },
	));
	let graceTimer;
	let settled = false;
	const grace = new Promise((resolve) => {
		const firstAnswer = new Promise((firstResolve) => {
			for (const attempt of attempts) {
				attempt.then(() => {
					if (sources.some((source) => source.version !== undefined)) firstResolve();
				});
			}
		});
		firstAnswer.then(() => {
			if (settled) return;
			graceTimer = setTimeout(resolve, UPDATE_GRACE_MS);
		});
	});
	await Promise.race([Promise.all(attempts), grace]);
	settled = true;
	if (graceTimer !== undefined) clearTimeout(graceTimer);
	for (let index = 0; index < sources.length; index += 1) {
		const source = sources[index];
		if (source.version === undefined && source.error === undefined) {
			source.error = "no answer in time";
			// Stop waiting on a request whose answer can no longer change the
			// result, instead of leaving its socket open until the full timeout.
			controllers[index].abort();
		}
	}
	// Snapshot before returning: a slow request's late rejection must not
	// mutate the result that has already been cached and handed to the row.
	const snapshot = sources.map((source) => ({ ...source }));
	log(`update check: ${snapshot.map((source) => `${source.registry} ${source.version ?? `failed (${source.error})`}`).join("; ")}`);
	const answered = snapshot.filter((source) => source.version !== undefined);
	if (answered.length === 0) return { version: undefined, sources: snapshot };
	const newest = answered.reduce((best, source) => (compareVersions(source.version, best.version) > 0 ? source : best));
	return { registry: newest.registry, version: newest.version, sources: snapshot };
}

/**
 * One registry's answer to this check: the version it reports.
 *
 * @param registry - the registry origin to ask.
 * @param controller - aborted on timeout, or once the check has stopped waiting.
 * @returns the version, once the answer has passed {@link parseVersion}.
 * @throws with the reason when the answer is not usable.
 */
async function askRegistry(registry, controller) {
	const timeout = setTimeout(() => controller.abort(), UPDATE_FETCH_TIMEOUT_MS);
	let response;
	try {
		response = await fetch(`${registry}/${UPDATE_PACKAGE}/latest`, {
			signal: controller.signal,
			redirect: "error",
			headers: { accept: "application/json" },
		});
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		const payload = JSON.parse(new TextDecoder().decode(await readCappedBytes(response, UPDATE_MAX_RESPONSE_BYTES)));
		const version = payload?.version;
		if (typeof version !== "string" || parseVersion(version) === undefined) throw new Error("no version in the answer");
		return version;
	} catch (error) {
		// Every failed attempt is terminal: abort the request and cancel any
		// unread body so a streaming error response cannot hold the socket open.
		try {
			controller.abort();
		} catch {}
		try {
			await response?.body?.cancel?.();
		} catch {}
		throw error;
	} finally {
		clearTimeout(timeout);
	}
}

/**
 * A short, non-sensitive reason for one failed registry, for the row and the Host log.
 *
 * @param error - whatever the request threw.
 * @returns a timeout, an HTTP status, a network error code, or the start of the message.
 */
function describeFailure(error) {
	if (error?.name === "TimeoutError" || error?.name === "AbortError") return "timed out";
	const message = String(error?.message ?? error);
	if (/^HTTP \d{3}$/u.test(message)) return message;
	const code = error?.cause?.code ?? error?.code;
	if (typeof code === "string" && code !== "") return code;
	return message.slice(0, 120);
}

//#endregion

/**
 * Live preferences projected to the browser. Every field is volatile: the
 * Settings document serves them, form edits reach them without restarting
 * this entry, and the Client mirrors them through `configForms`.
 */
export const Config = z.object({
	/** Master switch; `false` mutes every notification sound. */
	enabled: z.boolean().default(true).volatile(),
	/** Playback loudness in percent (new-scale default 30; 0 is silent). */
	volume: z.number().step(1).min(0).max(100).default(30).volatile(),
	/**
	 * Which loudness scale the stored `volume` speaks.
	 *
	 * 1.9.1 made every preset ~10 dB louder at the same number, so the page
	 * re-scales a stored value once and sets this to 1. A config without it has
	 * never been re-scaled, including one written by an older release.
	 */
	volumeRev: z.number().step(1).min(0).max(1).default(0).volatile(),
	/** Preset played when a Session gains a pending approval or plan review. */
	decisionSound: z.union(SOUND_IDS).default("bell").volatile(),
	/** Preset played when a Session gains a pending question. */
	questionSound: z.union(SOUND_IDS).default("chime").volatile(),
	/** Preset played when a Session's agent finishes (running → idle). */
	completionSound: z.union(SOUND_IDS).default("ding").volatile(),
	/** Also alert about sessions the agent spawned (sub-agents); off = only the user's own conversations. */
	subagentAlerts: z.boolean().default(false).volatile(),
	/** Check npm for a new version on its own (automatic checks at most once a day); off = only when the user asks. */
	updateAutoCheck: z.boolean().default(true).volatile(),
	/** Play only while the page is not visible (background tab or window). */
	onlyWhenHidden: z.boolean().default(false).volatile(),
	/**
	 * The user's own sounds: up to three, each a stored file plus the name it
	 * is shown under. A trigger picks one by slot id (`custom1`…`custom3`).
	 *
	 * Slots are FIXED, not compacted: deleting the second sound leaves slot 2
	 * empty rather than shifting slot 3 into it, so a trigger pointing at
	 * `custom3` keeps meaning the same recording.
	 */
	custom1File: z.string().default("").volatile(),
	custom1Name: z.string().default("").volatile(),
	custom2File: z.string().default("").volatile(),
	custom2Name: z.string().default("").volatile(),
	custom3File: z.string().default("").volatile(),
	custom3Name: z.string().default("").volatile(),
	/**
	 * Legacy inline audio (up to 1.8.6), base64; empty when none.
	 *
	 * Kept readable so an install that updated itself from an older release
	 * keeps its sound: the browser migrates it into slot 1 on first run and
	 * only then clears it. Nothing writes this field any more.
	 */
	customSound: z.string().default("").volatile(),
	/** Legacy display name that belonged to `customSound`. */
	customSoundName: z.string().default("").volatile(),
	/** Legacy per-trigger reference from 1.9.0, migrated into the list then cleared. */
	customDecisionFile: z.string().default("").volatile(),
	/** Legacy display name that belonged to `customDecisionFile`. */
	customDecisionName: z.string().default("").volatile(),
	/** Legacy per-trigger reference from 1.9.0. */
	customQuestionFile: z.string().default("").volatile(),
	/** Legacy display name that belonged to `customQuestionFile`. */
	customQuestionName: z.string().default("").volatile(),
	/** Legacy per-trigger reference from 1.9.0. */
	customCompletionFile: z.string().default("").volatile(),
	/** Legacy display name that belonged to `customCompletionFile`. */
	customCompletionName: z.string().default("").volatile(),
	/** Show an OS notification (when the page is hidden) in addition to the sound. */
	systemNotify: z.boolean().default(false).volatile(),
	/** Prefix the window title with a word (待处理 / 已完成) while the page is hidden. */
	titleFlash: z.boolean().default(false).volatile(),
	/** Show a red unread-dot overlay on the Windows taskbar button while the page is away. */
	taskbarBadge: z.boolean().default(false).volatile(),
	/** Draw the unread count inside the taskbar dot instead of a plain dot. */
	taskbarBadgeShowCount: z.boolean().default(false).volatile(),
	/** Taskbar dot size: small, medium or large. */
	taskbarBadgeSize: z.union(TASKBAR_BADGE_SIZES).default("medium").volatile(),
	/** Re-ping unanswered decisions at a fixed interval, until one is handled or seen. */
	renotify: z.boolean().default(false).volatile(),
	/** Re-ping interval in minutes. */
	renotifyMinutes: z.number().step(1).min(1).max(60).default(5).volatile(),
	/** Suppress every sound and notification during a daily time range. */
	quietHours: z.boolean().default(false).volatile(),
	/** Quiet range start, "HH:MM" 24-hour. */
	quietStart: z.string().pattern(TIME_OF_DAY).default("22:00").volatile(),
	/** Quiet range end, "HH:MM" 24-hour. */
	quietEnd: z.string().pattern(TIME_OF_DAY).default("08:00").volatile(),
	/** In goal mode, stay silent on intermediate rounds and chime once when the goal ends. */
	goalFinalOnly: z.boolean().default(false).volatile(),
});

/**
 * Error thrown when the goal projection's state cannot be trusted (replay
 * failure, stopped/released cell, snapshot error). Distinct from "no goal":
 * the route maps it to HTTP 500 so the Client keeps polling and times out
 * silently instead of chiming a false completion.
 */
function goalUnavailable(reason) {
	return new Error(`goal projection unavailable: ${reason}`);
}

/**
 * Read one Session's goal phase through the projection registry.
 *
 * On 0.4 the wire view from `getProjections(session, ['goal'])` is only
 * `GoalProjection | null`; it strips the Host-only `GoalProjectionState.failure`
 * flag, so a replay failure would make a stale active goal look healthy. Read
 * the Host state through the Session's read-only data view first (no
 * deprecation warning), and only fall back to the wire view or the legacy
 * keyed `stateOf` when that state is unavailable. A non-null `failure`, a
 * stopped/released unit, or a snapshot error THROWS (goalUnavailable) instead
 * of pretending there is no goal.
 *
 * @param projections - the `sessionProjections` service.
 * @param session - the live Session to inspect.
 * @returns the phase string, or undefined when there is genuinely no goal.
 * @throws when the projection state is unavailable or failed.
 */
export function readGoalPhase(projections, session) {
	let view;
	try {
		if (session !== null && typeof session === "object" && typeof session.readonlyView === "function") {
			view = session.readonlyView();
		}
	} catch {
		view = undefined;
	}
	if (view !== null && typeof view === "object" && typeof view.getState === "function") {
		const entry = view.getState("goal");
		if (entry !== undefined && entry !== null) {
			// A released projection cell keeps its last value with
			// `meta.registered === false`; we can no longer know whether the
			// goal is still running, so report unavailable rather than ended.
			if (entry.meta?.registered === false) throw goalUnavailable("projection released");
			if (entry.meta?.error === true || entry.error !== undefined) throw goalUnavailable("projection stopped");
			const state = entry.value;
			if (state === null || typeof state !== "object") return undefined;
			if (state.failure != null) throw goalUnavailable("replay failed");
			const phase = state.current?.goal?.phase ?? state.current?.phase ?? state.goal?.phase ?? state.phase;
			return typeof phase === "string" ? phase : undefined;
		}
	}
	if (typeof projections?.getProjections === "function") {
		const snapshot = projections.getProjections(session, ["goal"]);
		if (snapshot?.error !== undefined || snapshot?.meta?.goal?.error === true || snapshot?.meta?.goal?.registered === false) {
			throw goalUnavailable("snapshot error");
		}
		const projection = snapshot?.values?.goal;
		if (projection === null || projection === undefined) return undefined;
		const phase = projection?.goal?.phase ?? projection?.phase;
		return typeof phase === "string" ? phase : undefined;
	}
	const projection = projections?.stateOf?.(session, "goal");
	if (projection === undefined || projection === null) return undefined;
	if (projection.failure != null) throw goalUnavailable("legacy replay failed");
	const phase = projection.current?.goal?.phase ?? projection.current?.phase;
	return typeof phase === "string" ? phase : undefined;
}

/**
 * Host plugin body. Registers the page policy and the focus route; the
 * sounds and the Settings section exist in the browser entry.
 *
 * @param ctx - the Host plugin context.
 */
export function apply(ctx) {
	/** Profile context (DSH 0.4) forwarded to profile/sound/update helpers. */
	const profileOptions = () => {
		const profileContext = profileContextOf(ctx);
		return profileContext === undefined ? {} : { profileContext };
	};
	// The Client half registers a dedicated `settings.section` page; this asks
	// the plugin inventory to hold off an auto-generated form for the same
	// namespace so the preference is editable from exactly one place. Note:
	// `autoGenerate` is not yet consumed by any shipped client (runtime README
	// confirms), so this is a forward-compatible declaration rather than an
	// effect that is already in force.
	ctx.inject(["settings"], (child) => {
		child.effect(() => child.settings.configure({ auto: false }, ctx.fiber));
	});

	// The focus route: the browser half posts here when a system notification
	// is clicked. It carries the composition's connection fence — the same
	// Host/Origin checks plus login-token cookie the open-in-app routes rely
	// on — so only the authenticated GUI can trip it, and it answers before
	// raising so the click never waits.
	ctx.inject(["webServer", "connection"], (child) => {
		child.effect(() => child.webServer.register({
			kind: "exact",
			path: FOCUS_PATH,
			handler: async (req, res, peer) => {
				const rejection = admittedRejection(child.connection, req, peer);
				if (rejection !== undefined) {
					res.statusCode = rejection;
					res.end();
					return;
				}
				if (req.method !== "POST") {
					res.statusCode = 405;
					res.setHeader("allow", "POST");
					res.end();
					return;
				}
				// Which client asked? The Desktop's renderer fetches from its
				// own `dsh-app://app/` origin, and the shell STRIPS Origin and
				// Sec-Fetch-Site before forwarding to this server (the shell's
				// `forwardWebRequest` in `lib/main.js`), so a Desktop click
				// arrives with neither header while a real browser always sends
				// at least one. Checking BOTH keeps this working if the shell
				// ever stops stripping only one of them: the day it strips
				// neither, a Desktop click would silently start looking like a
				// browser one and clicks would stop raising the window — with no
				// other symptom to explain it.
				//
				// The two need opposite things, so the choice is derived here
				// rather than configured: a browser click needs no help, since
				// activating the notification raises the browser window itself
				// and raising the Desktop window instead would be the wrong
				// window entirely.
				const headers = req.headers ?? {};
				const fromBrowser = headers.origin !== undefined || headers["sec-fetch-site"] !== undefined;
				// The page knows something Win32 cannot see: whether its renderer
				// was told to stop. That is the difference between a window that
				// is merely behind another app and one left "fake visible" by an
				// earlier raise, which frames alone never recover from.
				const pageHidden = new URL(req.url ?? "/", "http://localhost").searchParams.get("vis") === "hidden";
				res.statusCode = 204;
				res.end();
				if (fromBrowser) {
					// A browser brings its own window forward; raising the Desktop
					// instead would be the wrong window entirely.
					log(`focus click (fromBrowser=true, pageHidden=${pageHidden}, outcome=browser)`);
					return;
				}
				// A hidden window is not a matter of retrying — the frame is not
				// the problem, so only Electron can show it. Retrying would just
				// stack 540ms in front of the same deep link.
				const attempts = pageHidden ? 1 : 3;
				let outcome;
				for (let attempt = 0; attempt < attempts; attempt += 1) {
					outcome = tryRaiseNative(pageHidden);
					// Retry only when Windows actually attempted a raise and failed:
					// another platform or an unavailable native module has nothing to
					// wait for, and should fall back immediately.
					if (outcome !== false) break;
					if (attempt < attempts - 1) await new Promise((resolve) => setTimeout(resolve, 180));
				}
				if (outcome !== true) {
					const reason = outcome === RAISE_HIDDEN
						? "window is hidden, Electron must show it"
						: outcome === false
							? "native raise failed"
							: "native raise unavailable";
					log(`focus: ${reason} (pageHidden=${pageHidden})`);
					focusDesktopWindowDeepLink();
				}
				log(`focus click (fromBrowser=false, pageHidden=${pageHidden}, outcome=${String(outcome)})`);
			},
		}), "notify-sounds: focus route");

		// The taskbar badge route: the Client reports its unread count while away
		// and clears it on return. Unlike focus clicks this route needs the
		// Desktop's own window and the shell's taskbar button. Fenced like every
		// other route here (owner only on 0.4 Peer admissions).
		ctx.inject(["webServer", "connection"], (child) => {
			const taskbarBadge = createTaskbarBadgeController();
			child.effect(() => () => taskbarBadge.dispose(), "notify-sounds: taskbar badge");
			child.effect(() => child.webServer.register({
				kind: "exact",
				path: TASKBAR_PATH,
				handler: async (req, res, peer) => {
					const rejection = admittedRejection(child.connection, req, peer);
					if (rejection !== undefined) {
						res.statusCode = rejection;
						res.end();
						return;
					}
					if (req.method !== "POST") {
						res.statusCode = 405;
						res.setHeader("allow", "POST");
						res.end();
						return;
					}
					const declared = Number(req.headers?.["content-length"]);
					if (Number.isFinite(declared) && declared > TASKBAR_BODY_LIMIT) {
						res.setHeader("connection", "close");
						res.statusCode = 413;
						res.end();
						return;
					}
					let bytes;
					try {
						bytes = await readRequestBytes(req, TASKBAR_BODY_LIMIT);
					} catch {
						res.statusCode = 400;
						res.end();
						return;
					}
					if (bytes === undefined) {
						res.setHeader("connection", "close");
						res.statusCode = 413;
						res.end();
						return;
					}
					let parsed;
					try {
						parsed = parseTaskbarRequest(JSON.parse(bytes.toString("utf8")));
					} catch {
						parsed = undefined;
					}
					if (parsed === undefined) {
						res.statusCode = 400;
						res.end();
						return;
					}
					if (process.platform !== "win32") {
						res.statusCode = 204;
						res.end();
						return;
					}
					res.statusCode = taskbarBadge.apply(parsed) ? 204 : 503;
					res.end();
				},
			}), "notify-sounds: taskbar badge route");
		});

		// The update check route: a fixed, read-only question about this
		// plugin's own npm package. Same fence as the focus route. It takes no
		// URL, package name or version from the caller — there is nothing here
		// to aim anywhere else.
		child.effect(() => child.webServer.register({
			kind: "exact",
			path: UPDATE_CHECK_PATH,
			handler: async (req, res, peer) => {
				const rejection = admittedRejection(child.connection, req, peer);
				if (rejection !== undefined) {
					res.statusCode = rejection;
					res.end();
					return;
				}
				if (req.method !== "GET") {
					res.statusCode = 405;
					res.setHeader("allow", "GET");
					res.end();
					return;
				}
				try {
					const force = new URL(req.url ?? "/", "http://localhost").searchParams.get("force") === "1";
					const result = await checkForUpdate({ force, ...profileOptions() });
					res.statusCode = 200;
					res.setHeader("content-type", "application/json");
					res.end(JSON.stringify(result));
				} catch (error) {
					warn(`update check failed: ${error?.message ?? error}`);
					res.statusCode = 502;
					res.end();
				}
			},
		}), "notify-sounds: update check route");

	});
	// The goal phase route (1.8.1): the browser cannot rely on its own
	// session projections for a session it never opened, so goal mode asks
	// the Host, whose projection store is authoritative. Read-only, one
	// session id, fenced like every other route here.
	ctx.inject(["webServer", "connection", "sessions", "sessionProjections"], (child) => {
		/**
		 * The goal phase for one session, or `{ unavailable: true }` when the
		 * projection API threw. A normal missing session or absent goal is
		 * `{ phase: undefined }`, which the route reports as `phase: null`.
		 */
		const phaseOf = (sessionId) => {
			try {
				const session = child.sessions.get(sessionId);
				if (session === undefined) return { phase: undefined };
				return { phase: readGoalPhase(child.sessionProjections, session) };
			} catch (error) {
				// The projection API is internal, and it has already changed
				// shape once (1.8.2). A throw must be distinguishable from a
				// normal "no goal": otherwise the browser treats a broken read
				// as a finished goal. Report 500 so the Client keeps waiting.
				warn(`goal projection unreadable: ${error?.message ?? error}`);
				return { unavailable: true };
			}
		};
		child.effect(() => child.webServer.register({
			kind: "exact",
			path: GOAL_PHASE_PATH,
			handler: (req, res, peer) => {
				const rejection = admittedRejection(child.connection, req, peer);
				if (rejection !== undefined) {
					res.statusCode = rejection;
					res.end();
					return;
				}
				if (req.method !== "GET") {
					res.statusCode = 405;
					res.setHeader("allow", "GET");
					res.end();
					return;
				}
				const sessionId = new URL(req.url ?? "/", "http://localhost").searchParams.get("session") ?? "";
				const result = sessionId === "" ? { phase: undefined } : phaseOf(sessionId);
				res.setHeader("content-type", "application/json");
				if (result.unavailable === true) {
					res.statusCode = 500;
					res.end(JSON.stringify({ error: "goal-unavailable" }));
					return;
				}
				res.statusCode = 200;
				res.end(JSON.stringify({ phase: result.phase ?? null }));
			},
		}), "notify-sounds: goal phase route");
	});

	// Uploaded sounds (1.9.0): the bytes live as files beside the profile, not
	// inside the configuration, and the page asks for them by content hash.
	//
	// This is deliberately STATELESS: the Host does not read its own config
	// here. Volatile config values are live cells rather than plain strings,
	// so a Host-side read would have to unwrap them — and the browser already
	// holds the authoritative snapshot. The page therefore names the file it
	// wants (`?file=<sha>.<ext>`), and the Host only ever touches the one
	// directory it owns, after checking the name against a hash pattern.
	ctx.inject(["webServer", "connection"], (child) => {
		child.effect(() => child.webServer.register({
			kind: "exact",
			path: SOUND_PATH,
			handler: async (req, res, peer) => {
				const rejection = admittedRejection(child.connection, req, peer);
				if (rejection !== undefined) {
					res.statusCode = rejection;
					res.end();
					return;
				}
				const url = new URL(req.url ?? "/", "http://localhost");
				const soundOptions = profileOptions();
				try {
					if (req.method === "GET" || req.method === "HEAD") {
						const headOnly = req.method === "HEAD";
						const name = url.searchParams.get("file") ?? "";
						const file = soundFilePath(name, soundOptions);
						if (file === undefined) {
							res.statusCode = 404;
							res.end();
							return;
						}
						const stored = await readStoredSound(file, { headOnly });
						if (!stored.ok) {
							if (stored.notFound === true) {
								res.statusCode = 404;
								res.end();
								return;
							}
							sendSoundError(res, stored.code);
							return;
						}
						res.statusCode = 200;
						// Content-addressed: the name IS the digest, so the bytes
						// behind it can never change. Private because the sound
						// store belongs to this user's profile, not a shared proxy.
						// HEAD must never be cached: the page polls it to notice a
						// deleted or quarantined clip, and an immutable GET entry
						// could otherwise satisfy it without reaching the Host.
						res.setHeader("cache-control", headOnly ? "no-store" : "private, max-age=31536000, immutable");
						res.setHeader("content-type", soundMimeType(name));
						res.setHeader("content-length", String(headOnly ? stored.size : stored.bytes.length));
						res.end(headOnly ? undefined : stored.bytes);
						return;
					}
					if (req.method === "POST") {
						const declared = Number(req.headers?.["content-length"]);
						if (Number.isFinite(declared) && declared > SOUND_MAX_BYTES) {
							// The body is left unread, so close the connection rather
							// than risk keep-alive desync on the next request.
							res.setHeader("connection", "close");
							sendSoundError(res, SOUND_ERROR_CODES.TOO_LARGE);
							return;
						}
						const bytes = await readRequestBytes(req, SOUND_MAX_BYTES);
						if (bytes === undefined) {
							// The stream was abandoned at the cap with bytes still in
							// flight; close the connection so the JSON error arrives.
							res.setHeader("connection", "close");
							sendSoundError(res, SOUND_ERROR_CODES.TOO_LARGE);
							return;
						}
						const result = await writeSoundFile(bytes, soundOptions);
						if (!result.ok) {
							sendSoundError(res, result.code);
							return;
						}
						res.statusCode = 200;
						res.setHeader("content-type", "application/json");
						res.end(JSON.stringify({ file: result.file }));
						return;
					}
					if (req.method === "DELETE") {
						const name = url.searchParams.get("file") ?? "";
						const result = await deleteSoundFile(name, soundOptions);
						if (!result.ok) {
							sendSoundError(res, result.code);
							return;
						}
						res.statusCode = 204;
						res.end();
						return;
					}
					res.statusCode = 405;
					res.setHeader("allow", "GET, HEAD, POST, DELETE");
					res.end();
				} catch (error) {
					warn(`sound store failed: ${error?.message ?? error}`);
					sendSoundError(res, SOUND_ERROR_CODES.IO);
				}
			},
		}), "notify-sounds: sound store route");
	});
}
