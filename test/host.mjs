/**
 * Host-half tests for `dsh-plugin-notify-sounds`.
 *
 * `test/smoke.mjs` covers the browser half against a stubbed Module Loader;
 * this file covers the Node half, which needs the real
 * `@deepseek-ai/schemastery` (a devDependency — run `npm install` once
 * first):
 *
 *   - the Config schema: defaults, and refusals for out-of-range volume,
 *     unknown preset ids, malformed `HH:MM`, and a zero reminder interval;
 *   - the window-title matcher the Win32 raise searches with;
 *   - the focus route: 405 with `allow` for non-POST, the connection fence's
 *     401/403, 204 for a browser click (no raise), and 204 plus a raise
 *     attempt for a Desktop click — observed through the Host log, with the
 *     platform mocked off Windows so no real window ever moves;
 *   - the update check: the pinned endpoints, what an answer has to contain
 *     (a parseable version, nothing else — installation is the package
 *     manager's job since 1.8.0), the cache windows for success and failure,
 *     and the lockfile comparison that reports an unregistered install;
 *   - the shared contracts across the two halves: the preset id list, the
 *     three route paths, and every `HH:MM` the schema can accept.
 *
 * Run: node test/host.mjs
 */

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import * as fsp from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as host from '../lib/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// --- Load the Client half for the cross-half contracts --------------------------
// A minimal version of smoke.mjs's loader stub: the factory only needs its
// two module-table requires to exist; nothing here renders.
let registration;
globalThis.window = {
	__ModuleLoader__: {
		load(reg) {
			registration = reg;
		},
	},
};
eval(readFileSync(join(root, 'lib/client.js'), 'utf8'));
const client = registration.factory((specifier) => {
	if (specifier === 'react') {
		return { createElement: () => {}, useCallback: () => {}, useEffect: () => {}, useRef: () => {}, useState: () => {} };
	}
	throw new Error('unexpected require: ' + specifier);
});

// --- Assertions: shared contracts ------------------------------------------------
assert.equal(host.name, 'notify-sounds', 'the Host entry id matches the Loader row');
assert.deepEqual([...client.SOUND_IDS], [...host.SOUND_IDS], 'the Client preset list matches the Host spelling');
for (const id of host.SOUND_IDS) {
	assert.equal(host.Config({ decisionSound: id }).decisionSound.get(), id, `the Config union accepts "${id}"`);
}
assert.equal(client.FOCUS_PATH, host.FOCUS_PATH, 'the focus route path matches between the halves');
assert.equal(client.UPDATE_CHECK_PATH, host.UPDATE_CHECK_PATH, 'the check route path matches between the halves');
// The goal route is the one that has already drifted once (1.8.1 added it,
// 1.8.2 changed what it reads). A silent mismatch would bring back the
// every-round chime, with nothing in the UI to explain it.
assert.equal(client.GOAL_PHASE_PATH, host.GOAL_PHASE_PATH, 'the goal route path matches between the halves');
assert.equal(client.TASKBAR_PATH, host.TASKBAR_PATH, 'the taskbar badge route path matches between the halves');
assert.deepEqual([...client.TASKBAR_BADGE_SIZES], [...host.TASKBAR_BADGE_SIZES], 'the taskbar badge size ids match between the halves');
// Every time the schema can accept, the Client parser must read correctly:
// the two spellings drift independently, and a value the Host accepts but
// the Client cannot parse would break quiet hours silently.
for (let hours = 0; hours < 24; hours += 1) {
	for (let minutes = 0; minutes < 60; minutes += 1) {
		const text = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
		assert.ok(host.TIME_OF_DAY.test(text), `the schema accepts ${text}`);
		assert.equal(client.timeOfDayToMinutes(text), hours * 60 + minutes, `the Client parser reads ${text}`);
	}
}
assert.ok(!host.TIME_OF_DAY.test('9:30'), 'single-digit hours are refused by the schema');
assert.ok(!host.TIME_OF_DAY.test('24:00'), 'hour 24 is refused by the schema');
assert.ok(!host.TIME_OF_DAY.test('12:60'), 'minute 60 is refused by the schema');

// --- Assertions: Config schema ---------------------------------------------------
// Every field is volatile, so resolved values arrive as cosmokit volatile
// cells — a `get()` reader plus a write channel, the same live-value shape
// the Host Settings document serves. Read them through `get()`.
const defaults = host.Config({});
assert.equal(defaults.enabled.get(), true, 'enabled defaults on');
assert.equal(defaults.volume.get(), 30, 'volume defaults to 30 (the new scale; 0 is silent)');
assert.equal(defaults.volumeRev.get(), 0, 'volumeRev defaults to 0');
assert.equal(defaults.decisionSound.get(), 'bell', 'decision defaults to bell');
assert.equal(defaults.questionSound.get(), 'chime', 'question defaults to chime');
assert.equal(defaults.completionSound.get(), 'ding', 'completion defaults to ding');
assert.equal(defaults.subagentAlerts.get(), false, 'sub-agent alerts default off');
assert.equal(defaults.onlyWhenHidden.get(), false, 'only-when-hidden defaults off');
assert.equal(defaults.systemNotify.get(), false, 'system notifications default off');
assert.equal(defaults.titleFlash.get(), false, 'the title mark defaults off');
assert.equal(defaults.taskbarBadge.get(), false, 'the taskbar badge defaults off');
assert.equal(defaults.taskbarBadgeShowCount.get(), false, 'the taskbar badge count defaults off');
assert.equal(defaults.taskbarBadgeSize.get(), 'medium', 'the taskbar badge size defaults to medium');
assert.equal(host.Config({ taskbarBadgeSize: 'large' }).taskbarBadgeSize.get(), 'large', 'the taskbar badge size accepts large');
assert.throws(() => host.Config({ taskbarBadgeSize: 'huge' }), /huge/, 'an unknown taskbar badge size is refused');
assert.equal(defaults.renotify.get(), false, 'repeat reminders default off');
assert.equal(defaults.renotifyMinutes.get(), 5, 'the repeat interval defaults to 5 minutes');
assert.equal(defaults.quietHours.get(), false, 'quiet hours default off');
assert.equal(defaults.quietStart.get(), '22:00', 'quiet start defaults to 22:00');
assert.equal(defaults.quietEnd.get(), '08:00', 'quiet end defaults to 08:00');
assert.equal(host.Config({ volume: 0, volumeRev: 1, quietStart: '00:00', quietEnd: '23:59' }).volume.get(), 0, 'boundary values are accepted');
assert.equal(host.Config({ volumeRev: 1 }).volumeRev.get(), 1, 'volumeRev accepts 1');
assert.throws(() => host.Config({ volume: 101 }), /<= 100/, 'volume above 100 is refused');
assert.throws(() => host.Config({ volume: 60.5 }), /multiple of/, 'fractional volume is refused');
for (const badRev of [Number.NaN, Infinity, -1, 1.5]) {
	assert.throws(() => host.Config({ volumeRev: badRev }), /volumeRev|number|multiple of|>=|<=/, `volumeRev ${String(badRev)} is refused`);
}
assert.throws(() => host.Config({ decisionSound: 'bogus' }), /bogus/, 'an unknown preset id is refused');
assert.throws(() => host.Config({ quietStart: '9:30' }), /regexp/, 'a single-digit hour is refused');
assert.throws(() => host.Config({ renotifyMinutes: 0 }), />= 1/, 'a zero repeat interval is refused');

// --- Assertions: window-title matching -------------------------------------------
/** A koffi-like fake exposing the Win32 calls `findDesktopWindow` uses. */
const windowNative = (windows) => ({
	koffi: { register: (fn) => fn, unregister: () => {}, pointer: () => ({}) },
	EnumWindows: (visit) => {
		for (const window of windows) if (visit(window.handle) === false) return;
	},
	IsWindowVisible: (handle) => windows.find((window) => window.handle === handle).visible === true,
	IsIconic: (handle) => windows.find((window) => window.handle === handle).iconic === true,
	GetWindowThreadProcessId: (handle, buffer) => {
		buffer[0] = windows.find((window) => window.handle === handle).pid ?? process.ppid;
		return 0;
	},
	GetWindowTextLengthW: (handle) => windows.find((window) => window.handle === handle).title.length,
	GetWindowTextW: (handle, buffer) => {
		const title = windows.find((window) => window.handle === handle).title;
		for (let index = 0; index < title.length; index += 1) buffer[index] = title.charCodeAt(index);
		return title.length;
	},
});
assert.equal(host.findDesktopWindow(windowNative([{ handle: 7, visible: false, title: '会话 — DeepSeek Harness' }])), 7, 'a window closed to the tray is still found');
assert.equal(host.findDesktopWindow(windowNative([
	{ handle: 7, visible: false, title: '会话 — DeepSeek Harness' },
	{ handle: 9, visible: true, title: '另一个 — DeepSeek Harness' },
])), 9, 'a visible window wins over a hidden one');

// The inspector is a visible window owned by the same process, and its title
// ends with the app name; a hidden main window must still win.
assert.equal(host.findDesktopWindow(windowNative([
	{ handle: 7, visible: false, title: '会话 — DeepSeek Harness' },
	{ handle: 8, visible: true, title: 'DevTools - 会话 — DeepSeek Harness' },
])), 7, 'a hidden main window outranks a visible DevTools window');

// Same title, another process: raising it would bring the wrong install.
assert.equal(host.findDesktopWindow(windowNative([
	{ handle: 7, visible: true, title: '会话 — DeepSeek Harness', pid: 4 },
])), undefined, 'a same-titled window of another process is not raised');

// An empty title is the transient case the last resort exists for: usable
// while hidden, never while visible (a visible blank window is a helper).
assert.equal(host.findDesktopWindow(windowNative([{ handle: 4, visible: false, title: '', pid: process.ppid }])), 4, 'a hidden shell window is found by process when the title is empty');
assert.equal(host.findDesktopWindow(windowNative([{ handle: 4, visible: true, title: '', pid: process.ppid }])), undefined, 'a visible blank-titled helper is not mistaken for the app');
assert.equal(host.findDesktopWindow(windowNative([{ handle: 7, visible: true, title: '别的窗口', pid: 4 }])), undefined, 'an unrelated window is not the app');

assert.ok(host.isDesktopTitle('DeepSeek Harness'), 'the bare app title matches');
assert.ok(host.isDesktopTitle('某会话 — DeepSeek Harness'), 'a session title matches (em dash)');
assert.ok(host.isDesktopTitle('Some Session - DeepSeek Harness'), 'a hyphen variant matches too');
assert.ok(host.isDesktopTitle('聊聊 DevTools 的会话 — DeepSeek Harness'), 'a conversation that mentions DevTools still matches');
assert.ok(!host.isDesktopTitle('DevTools - 某会话 — DeepSeek Harness'), 'the inspector window is not the app');
assert.ok(!host.isDesktopTitle('开发者工具 - 某会话 — DeepSeek Harness'), 'the localised inspector window is not the app either');
assert.ok(!host.isDesktopTitle('DeepSeek Harness — Another App'), 'a title that only starts with the name does not match');
assert.ok(!host.isDesktopTitle('Another App'), 'another app does not match');
assert.ok(!host.isDesktopTitle(''), 'an empty title does not match');

// What a raise decides, given what Win32 and the page each report.
assert.equal(host.raiseIntent({ iconic: false, visible: true, pageHidden: false }), 'native', 'a visible window is raised natively');
assert.equal(host.raiseIntent({ iconic: true, visible: true, pageHidden: false }), 'restore', 'a minimised window restores natively');
assert.equal(host.raiseIntent({ iconic: true, visible: true, pageHidden: true }), 'restore', 'minimised wins over a hidden page: restore is enough');
assert.equal(host.raiseIntent({ iconic: false, visible: true, pageHidden: true }), 'hidden', 'a visible window whose page is hidden needs Electron show');
assert.equal(host.raiseIntent({ iconic: false, visible: false, pageHidden: false }), 'hidden', 'a window closed to the tray needs Electron show');
assert.equal(host.raiseIntent({ iconic: true, visible: false, pageHidden: true }), 'hidden', 'a minimized-then-hidden window still needs Electron show');
assert.equal(host.raiseIntent({ iconic: true, visible: false, pageHidden: false }), 'hidden', 'visibility beats minimized even with a visible page report');

// Reading the title takes two Win32 calls, and the page can rewrite its title
// between them — switching sessions is exactly when it does. The second call
// then copies fewer characters than the first one counted, so the result has to
// be sliced by what actually came back. Slicing by the older count leaves NUL
// characters on the end, `endsWith('— DeepSeek Harness')` stops matching, and
// the click silently does nothing (it heals on the next click, which is what
// made it look random).
const titleNative = (declared, actual) => ({
	GetWindowTextLengthW: () => declared,
	// Emulate Win32 GetWindowTextW: copy up to maxCount-1 units, NUL-terminate,
	// and return the number of characters actually copied.
	GetWindowTextW: (handle, buffer, maxCount = buffer.length) => {
		const copied = Math.min(actual.length, Math.max(0, maxCount - 1));
		for (let index = 0; index < copied; index++) buffer[index] = actual.charCodeAt(index);
		if (copied < buffer.length) buffer[copied] = 0;
		return copied;
	},
});
const shrunken = host.windowTitle(titleNative(24, 'Ti'), 1);
assert.equal(shrunken, 'Ti', 'a title that shrank between the two calls is sliced by what was copied');
assert.ok(!shrunken.includes('\0'), 'and the result carries no NUL padding');
assert.equal(host.windowTitle(titleNative(3, 'abc'), 1), 'abc', 'an unchanged title reads back whole');
assert.equal(host.windowTitle(titleNative(3, 'abcd'), 1), 'abcd', 'a title that grew from 3 to 4 characters is read back whole');
assert.equal(host.windowTitle(titleNative(3, 'abcde — DeepSeek Harness'), 1), 'abcde — DeepSeek Harness', 'a title that grew well past the first buffer is retried with a larger buffer');
assert.equal(host.windowTitle(titleNative(24, '会话 — DeepSeek Harness'), 1), '会话 — DeepSeek Harness', 'a title that grew is not truncated either');
assert.equal(host.windowTitle({
	GetWindowTextLengthW: () => 10,
	GetWindowTextW: (handle, buffer) => {
		buffer[0] = 0x41;
		buffer[1] = 0;
		buffer[2] = 0x42;
		return 12;
	},
}, 1), 'A', 'a bogus copied count including a NUL stops at the first NUL');
assert.equal(host.windowTitle({ GetWindowTextLengthW: () => 0, GetWindowTextW: () => 0 }, 1), '', 'a window without a title reads as empty');

// --- Assertions: taskbar badge helpers and controller ---------------------------
assert.equal(host.taskbarBadgeLabel(1, true), '1', 'a small count is drawn as one digit');
assert.equal(host.taskbarBadgeLabel(9, true), '9', 'nine still fits');
assert.equal(host.taskbarBadgeLabel(10, true), '9+', 'above nine the tiny overlay shows 9+');
assert.equal(host.taskbarBadgeLabel(3, false), 'dot', 'count off draws the plain dot');
assert.equal(host.taskbarBadgeLabel(0, true), 'dot', 'zero count falls back to the plain dot');
const validTaskbarState = { shown: true, count: 3, showCount: true, size: 'medium', description: '3 条未读提醒' };
assert.deepEqual(host.parseTaskbarRequest(validTaskbarState), validTaskbarState, 'a valid badge update is accepted');
for (const invalid of [
	null,
	[],
	{},
	{ ...validTaskbarState, shown: 'yes' },
	{ ...validTaskbarState, showCount: 1 },
	{ ...validTaskbarState, size: 'huge' },
	{ ...validTaskbarState, count: -1 },
	{ ...validTaskbarState, count: 10000 },
	{ ...validTaskbarState, count: 1.5 },
	{ ...validTaskbarState, description: 'x'.repeat(257) },
	{ ...validTaskbarState, description: 'a\0b' },
]) {
	assert.equal(host.parseTaskbarRequest(invalid), undefined, `invalid taskbar state ${JSON.stringify(invalid)} is refused`);
}
const dotPng = host.renderTaskbarBadgePng('dot');
assert.ok(Buffer.isBuffer(dotPng) && dotPng.length > 0, 'the dot icon renders bytes');
assert.deepEqual([...dotPng.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'the icon is a PNG');
assert.equal(dotPng.readUInt32BE(16), 64, 'the PNG is 64px wide');
assert.equal(dotPng.readUInt32BE(20), 64, 'the PNG is 64px tall');
const onePng = host.renderTaskbarBadgePng('1');
const ninePlusPng = host.renderTaskbarBadgePng('9+');
assert.notDeepEqual(onePng, dotPng, 'the numbered icon differs from the plain dot');
assert.notDeepEqual(ninePlusPng, onePng, '9+ differs from a single digit');
assert.deepEqual(host.renderTaskbarBadgePng('9+'), ninePlusPng, 'icon rendering is deterministic');
const smallPng = host.renderTaskbarBadgePng('1', 'small');
const mediumPng = host.renderTaskbarBadgePng('1', 'medium');
const largePng = host.renderTaskbarBadgePng('1', 'large');
assert.deepEqual(host.renderTaskbarBadgePng('1'), mediumPng, 'the default size is medium');
assert.notDeepEqual(smallPng, mediumPng, 'small and medium render different icons');
assert.notDeepEqual(mediumPng, largePng, 'medium and large render different icons');
assert.deepEqual(host.renderTaskbarBadgePng('1', 'bogus'), mediumPng, 'an unknown size falls back to medium');

const badgeCalls = { icons: [], destroyed: [], overlays: [], lists: 0, released: 0, disposed: 0 };
let failNextOverlay = false;
let moveWindowOnFail = false;
const fakeTaskbarNative = {
	createIcon(png) {
		const icon = { id: badgeCalls.icons.length + 1, png };
		badgeCalls.icons.push(icon);
		return icon;
	},
	destroyIcon(icon) {
		badgeCalls.destroyed.push(icon);
	},
	createList() {
		badgeCalls.lists += 1;
		return {
			setOverlay(hwnd, icon, description) {
				if (failNextOverlay) {
					failNextOverlay = false;
					if (moveWindowOnFail) badgeWindow = 88;
					return false;
				}
				badgeCalls.overlays.push({ hwnd, icon, description, list: badgeCalls.lists });
				return true;
			},
			release() {
				badgeCalls.released += 1;
			},
		};
	},
	dispose() {
		badgeCalls.disposed += 1;
	},
};
let badgeWindow = 77;
const badgeController = host.createTaskbarBadgeController({
	platform: 'win32',
	resolveNative: () => fakeTaskbarNative,
	findWindow: () => badgeWindow,
	onWarn: () => {},
});
assert.equal(badgeController.apply(validTaskbarState), true, 'a badge update applies on Windows');
assert.equal(badgeCalls.overlays.at(-1).hwnd, 77, 'the Desktop window handle is used');
assert.equal(badgeCalls.overlays.at(-1).description, validTaskbarState.description, 'the description is forwarded');
assert.equal(badgeCalls.icons.length, 1, 'one numbered HICON is created');
assert.equal(badgeController.apply(validTaskbarState), true);
assert.equal(badgeCalls.icons.length, 1, 'the same label reuses its cached HICON');
assert.equal(badgeController.apply({ shown: true, count: 3, showCount: false, size: 'medium', description: '有未读提醒' }), true);
assert.equal(badgeCalls.icons.length, 2, 'the plain dot gets its own HICON');
assert.equal(badgeCalls.overlays.at(-1).icon, badgeCalls.icons.at(-1), 'the dot icon is attached');
assert.equal(badgeController.apply({ shown: true, count: 12, showCount: true, size: 'medium', description: '9+ 条未读提醒' }), true);
assert.equal(badgeCalls.icons.length, 3, 'counts above nine reuse the 9+ icon');
assert.ok(badgeCalls.icons.at(-1).png.equals(ninePlusPng), 'the 9+ label renders the 9+ PNG');
assert.equal(badgeController.apply({ ...validTaskbarState, size: 'large' }), true);
assert.equal(badgeCalls.icons.length, 4, 'changing the size creates its own cached HICON');
assert.ok(badgeCalls.icons.at(-1).png.equals(host.renderTaskbarBadgePng('3', 'large')), 'the large size uses the large render');
badgeWindow = undefined;
assert.equal(badgeController.apply(validTaskbarState), false, 'no window means no update');
badgeWindow = 77;
failNextOverlay = true;
moveWindowOnFail = true;
assert.equal(badgeController.apply({ shown: true, count: 1, showCount: true, size: 'medium', description: '1' }), true, 'a failed overlay attempt retries with a fresh taskbar object');
assert.equal(badgeCalls.overlays.at(-1).hwnd, 88, 'the retry re-resolves the window handle');
assert.equal(badgeCalls.overlays.at(-1).icon, badgeCalls.icons.at(-1), 'the retry still attaches the right icon');
assert.equal(badgeCalls.released >= 1, true, 'the failed taskbar object is released before retrying');
moveWindowOnFail = false;
badgeWindow = 77;
assert.equal(badgeController.apply({ shown: false, count: 0, showCount: false, size: 'medium', description: '' }), true, 'clearing sends an empty overlay');
assert.equal(badgeCalls.overlays.at(-1).icon, null, 'clearing passes a null HICON');
assert.equal(badgeCalls.overlays.at(-1).description, '', 'clearing passes an empty description');
assert.equal(badgeController.apply({ shown: 'no' }), false, 'invalid states are refused');
const iconCountBeforeDispose = badgeCalls.icons.length;
badgeController.dispose();
assert.equal(badgeCalls.overlays.at(-1).icon, null, 'disposing clears the overlay first');
assert.equal(badgeCalls.destroyed.length, iconCountBeforeDispose, 'disposing destroys every cached HICON');
assert.equal(badgeCalls.released >= 1, true, 'disposing releases the taskbar COM object');
assert.equal(badgeCalls.disposed, 1, 'disposing uninitializes the native binding');
assert.equal(badgeController.apply(validTaskbarState), false, 'applying after dispose is refused');
badgeController.dispose();
assert.equal(badgeCalls.disposed, 1, 'disposing twice is idempotent');
const linuxBadge = host.createTaskbarBadgeController({ platform: 'linux', resolveNative: () => fakeTaskbarNative, findWindow: () => 1 });
assert.equal(linuxBadge.apply(validTaskbarState), false, 'non-Windows platforms do nothing');
assert.equal(linuxBadge.clear(), false, 'non-Windows clear does nothing');
linuxBadge.dispose();
let unusedResolutions = 0;
const unusedBadge = host.createTaskbarBadgeController({
	platform: 'win32',
	resolveNative: () => {
		unusedResolutions += 1;
		return fakeTaskbarNative;
	},
	findWindow: () => 1,
});
unusedBadge.dispose();
assert.equal(unusedResolutions, 0, 'disposing a never-used controller does not load native bindings');
unusedBadge.dispose();

// --- Assertions: focus route -----------------------------------------------------
const configureCalls = [];
const registeredRoutes = [];
let rejectionFor = () => undefined;
/** Sessions the goal-phase route reads, keyed by id. */
const sessionById = new Map();

const makeCtx = (options = {}) => ({
	fiber: {},
	get(name) {
		return name === 'profileContext' ? options.profileContext : undefined;
	},
	inject(names, callback) {
		const child = {
			effect(fn) {
				const dispose = fn();
				return typeof dispose === 'function' ? dispose : () => {};
			},
			settings: {
				configure(options, fiber) {
					configureCalls.push({ options, fiber });
					return () => {};
				},
			},
			webServer: {
				register(route) {
					registeredRoutes.push(route);
					return () => {};
				},
			},
			connection: {
				requestRejection(req) {
					return rejectionFor(req);
				},
			},
			sessions: { get: (sessionId) => sessionById.get(sessionId) },
			sessionProjections: { stateOf: (session, key) => session.projections?.[key] },
		};
		callback(child);
	},
});

host.apply(makeCtx());
assert.deepEqual(configureCalls.map((call) => call.options), [{ auto: false }], 'the auto inventory page is suppressed');
assert.equal(registeredRoutes.length, 5, 'five routes are registered: focus, taskbar badge, update check, the goal phase read and the sound store');
const goalRoute = registeredRoutes.find((entry) => entry.path === host.GOAL_PHASE_PATH);
assert.ok(goalRoute, 'the goal phase route is registered');
assert.equal(goalRoute.kind, 'exact', 'the goal phase route is an exact match');
const callGoal = async (req, peer) => {
	const res = {
		statusCode: undefined,
		headers: {},
		body: undefined,
		setHeader(name, value) {
			this.headers[name] = value;
		},
		end(body) {
			this.body = body;
		},
	};
	await goalRoute.handler(req, res, peer);
	return res;
};
/** A 0.4 Session mock exposing the Host projection state via readonlyView().getState(). */
const goalHostSession = (state, options = {}) => ({
	id: options.id ?? 'goal-host',
	readonlyView: () => ({
		getState: (key) => {
			assert.equal(key, 'goal', 'the goal route reads the goal Host state unit');
			if (options.noEntry === true) return undefined;
			return {
				value: state,
				meta: { error: options.metaError === true, registered: options.registered !== false },
				...(options.metaError === true ? { error: new Error('stopped') } : {}),
			};
		},
	}),
});
sessionById.set('goal-active', { id: 'goal-active', projections: { goal: { failure: null, current: { goal: { phase: 'active' } } } } });
sessionById.set('goal-done', { id: 'goal-done', projections: { goal: { failure: null, current: { goal: { phase: 'complete' } } } } });
sessionById.set('goal-host-active', goalHostSession({ current: { goal: { phase: 'active' } }, seenGoalIds: ['goal-1'], failure: null }));
sessionById.set('goal-host-failed', goalHostSession({ current: { goal: { phase: 'active' } }, seenGoalIds: ['goal-1'], failure: 'goal replay failed at session event 3: invalid change' }));
sessionById.set('goal-host-stopped', goalHostSession({ current: { goal: { phase: 'active' } }, seenGoalIds: ['goal-1'], failure: null }, { metaError: true }));
sessionById.set('goal-host-released', goalHostSession({ current: { goal: { phase: 'active' } }, seenGoalIds: ['goal-1'], failure: null }, { registered: false }));
sessionById.set('goal-host-broken', {
	id: 'goal-host-broken',
	get projections() {
		throw new Error('projection store unavailable');
	},
});
rejectionFor = () => undefined;
assert.equal(JSON.parse((await callGoal({ method: 'GET', url: '/notify-sounds/goal?session=goal-active' })).body).phase, 'active', 'an active goal is reported');
assert.equal(JSON.parse((await callGoal({ method: 'GET', url: '/notify-sounds/goal?session=goal-done' })).body).phase, 'complete', 'a finished goal is reported');
assert.equal(JSON.parse((await callGoal({ method: 'GET', url: '/notify-sounds/goal?session=missing' })).body).phase, null, 'an unknown session reports no goal');
assert.equal((await callGoal({ method: 'POST', url: '/notify-sounds/goal?session=goal-active' })).statusCode, 405, 'a non-GET goal read is refused');
rejectionFor = () => 401;
assert.equal((await callGoal({ method: 'GET', url: '/notify-sounds/goal?session=goal-active' })).statusCode, 401, 'the goal route carries the connection fence');
rejectionFor = () => undefined;
// Real 0.4 Host state shape carries failure alongside current; the wire view
// strips failure, so the route must read Session.readonlyView().getState().
assert.equal(JSON.parse((await callGoal({ method: 'GET', url: '/notify-sounds/goal?session=goal-host-active' })).body).phase, 'active', '0.4 Host State: active goal is reported');
for (const [session, label] of [
	['goal-host-failed', 'replay failure'],
	['goal-host-stopped', 'stopped unit'],
	['goal-host-released', 'released projection cell'],
]) {
	const failedGoal = await callGoal({ method: 'GET', url: `/notify-sounds/goal?session=${session}` });
	assert.equal(failedGoal.statusCode, 500, `0.4 Host State: ${label} is unreadable, not "goal ended"`);
	assert.equal(JSON.parse(failedGoal.body).error, 'goal-unavailable');
}
const brokenGoal = await callGoal({ method: 'GET', url: '/notify-sounds/goal?session=goal-host-broken' });
assert.equal(brokenGoal.statusCode, 500, 'an unreadable projection is an error, not a normal no-goal answer');
assert.equal(JSON.parse(brokenGoal.body).error, 'goal-unavailable');

// 0.4's getProjections(session, keys) returns the wire view (GoalProjection |
// null); 0.3 also has the read-only view but not getProjections, 0.2.3 has
// readonlyView() without getState, and older shells only offer stateOf().
// All shapes resolve, and an unavailable/failed unit THROWS (HTTP 500 on the
// route) instead of pretending there is no goal, so the Client keeps polling
// and times out silently rather than chiming a false completion.
const wireHost = (value, options = {}) => ({
	getProjections: (session, keys) => {
		assert.deepEqual(keys, ['goal'], 'the goal route asks only for the goal unit');
		return {
			values: { goal: value },
			meta: { goal: { error: options.error === true, ...(options.registered === false ? { registered: false } : {}) } },
			...options.snapshotError === undefined ? {} : { error: options.snapshotError },
		};
	},
});
const goalHost = (state, options = {}) => goalHostSession(state, options);
const unavailable = (fn, label) => assert.throws(fn, /goal projection unavailable/u, label);
assert.equal(host.readGoalPhase(wireHost({ goal: { phase: 'active' } }), {}), 'active', '0.4 wire view: active goal phase');
assert.equal(host.readGoalPhase(wireHost({ goal: { phase: 'complete' } }), {}), 'complete', '0.4 wire view: finished goal phase');
assert.equal(host.readGoalPhase(wireHost({ phase: 'blocked' }), {}), 'blocked', '0.4 wire view: flat fallback shape still reads');
assert.equal(host.readGoalPhase(wireHost(null), {}), undefined, '0.4 wire view: null means no goal');
unavailable(() => host.readGoalPhase(wireHost({ goal: { phase: 'active' } }, { error: true }), {}), 'a stopped wire unit is unavailable');
unavailable(() => host.readGoalPhase(wireHost({ goal: { phase: 'active' } }, { registered: false }), {}), 'a released wire unit is unavailable');
unavailable(() => host.readGoalPhase(wireHost({ goal: { phase: 'active' } }, { snapshotError: new Error('boom') }), {}), 'a snapshot error is unavailable');
assert.equal(
	host.readGoalPhase({ getProjections: () => { throw new Error('wire view must not be consulted when Host state is readable'); } }, goalHost({ current: { goal: { phase: 'active' } }, seenGoalIds: ['goal-1'], failure: null })),
	'active',
	'0.4 Host state: active goal phase is read without the wire view',
);
unavailable(
	() => host.readGoalPhase(wireHost({ goal: { phase: 'active' } }), goalHost({ current: { goal: { phase: 'active' } }, seenGoalIds: ['goal-1'], failure: 'goal replay failed at session event 4: boom' })),
	'0.4 Host state: replay failure is unavailable',
);
unavailable(
	() => host.readGoalPhase(wireHost({ goal: { phase: 'active' } }), goalHost({ current: { goal: { phase: 'active' } }, seenGoalIds: ['goal-1'], failure: null }, { registered: false })),
	'0.4 Host state: a released projection cell is unavailable',
);
assert.equal(
	host.readGoalPhase({}, goalHost({ current: null, seenGoalIds: [], failure: null })),
	undefined,
	'0.4 Host state: no current goal reports no phase',
);
unavailable(
	() => host.readGoalPhase({}, goalHost({ current: { goal: { phase: 'paused' } }, seenGoalIds: ['goal-1'], failure: null }, { metaError: true })),
	'0.4 Host state: meta.error is unavailable',
);
assert.equal(host.readGoalPhase({ stateOf: () => ({ failure: null, current: { goal: { phase: 'paused' } } }) }, {}), 'paused', 'legacy stateOf view still works');
unavailable(() => host.readGoalPhase({ stateOf: () => ({ failure: 'bad', current: { goal: { phase: 'active' } } }) }, {}), 'legacy replay failure is unavailable');
assert.equal(host.readGoalPhase(undefined, {}), undefined, 'an absent projection registry reads as no goal');
const route = registeredRoutes.find((entry) => entry.path === host.FOCUS_PATH);
assert.ok(route, 'the focus route is registered');
assert.equal(route.kind, 'exact', 'the route is an exact match');
assert.equal(typeof route.handler, 'function', 'the route carries a handler');

/** Invoke the handler with a mock request and response. */
const call = async (req, peer) => {
	const res = {
		statusCode: undefined,
		headers: {},
		ended: false,
		setHeader(name, value) {
			this.headers[name] = value;
		},
		end() {
			this.ended = true;
		},
	};
	await route.handler(req, res, peer);
	return res;
};
/** Run a body with console.log/warn captured, so route decisions are observable. */
const captureConsole = async (body) => {
	const lines = [];
	const realLog = console.log;
	const realWarn = console.warn;
	console.log = (message) => lines.push(String(message));
	console.warn = (message) => lines.push(String(message));
	try {
		await body();
	} finally {
		console.log = realLog;
		console.warn = realWarn;
	}
	return lines;
};

// The connection fence: a rejected request never reaches the raise.
rejectionFor = () => 403;
assert.equal((await call({ method: 'POST', headers: {} })).statusCode, 403, 'a fenced request is refused with 403');
rejectionFor = () => 401;
assert.equal((await call({ method: 'POST', headers: {} })).statusCode, 401, 'an unauthorized request is refused with 401');

// Method gate: only POST is served.
rejectionFor = () => undefined;
const methodRes = await call({ method: 'GET', headers: {} });
assert.equal(methodRes.statusCode, 405, 'a GET is refused with 405');
assert.equal(methodRes.headers.allow, 'POST', 'the 405 advertises POST');
assert.ok(methodRes.ended, 'the 405 response is ended');

// A browser click (Origin present) is answered and never raises the window.
let browserRes;
const browserLines = await captureConsole(async () => {
	browserRes = await call({ method: 'POST', headers: { origin: 'https://example.com' } });
});
assert.equal(browserRes.statusCode, 204, 'a browser click is answered 204');
assert.ok(browserRes.ended, 'the 204 response is ended');
assert.ok(browserLines.some((line) => line.includes('focus click (fromBrowser=true')), 'the browser click is logged');
assert.ok(!browserLines.some((line) => line.includes('raising')), 'a browser click never raises the Desktop window');

// A Desktop click (no Origin — the shell strips it) raises the window. The
// platform is mocked off Windows so the raise takes the launcher branch with
// a command this machine does not have: the attempt is observable in the log
// without any real window moving. `process.platform` is not writable, but it
// is configurable, so defineProperty is the one way through.
const realPlatform = process.platform;
let desktopRes;
let desktopLines;
const platformTimerDelays = [];
const realSetTimeout = globalThis.setTimeout;
try {
	Object.defineProperty(process, 'platform', { value: 'linux' });
	desktopLines = await captureConsole(async () => {
		globalThis.setTimeout = (fn, ms, ...args) => {
			platformTimerDelays.push(ms);
			return realSetTimeout(fn, ms, ...args);
		};
		try {
			desktopRes = await call({ method: 'POST', headers: {} });
		} finally {
			globalThis.setTimeout = realSetTimeout;
		}
		// Let the failed launcher report while the console is still captured.
		await new Promise((resolve) => {
			realSetTimeout(resolve, 50);
		});
	});
} finally {
	globalThis.setTimeout = realSetTimeout;
	Object.defineProperty(process, 'platform', { value: realPlatform });
}
assert.equal(desktopRes.statusCode, 204, 'a Desktop click is answered 204 before the raise');
assert.ok(desktopRes.ended, 'the 204 response is ended');
assert.ok(desktopLines.some((line) => line.includes('focus click (fromBrowser=false')), 'the Desktop click is logged');
assert.ok(desktopLines.some((line) => line.includes('raising via xdg-open')), 'a Desktop click attempts the raise');
assert.ok(!platformTimerDelays.includes(180), 'a non-Windows platform falls back without the 180ms native-retry waits');
assert.ok(desktopLines.some((line) => line.includes('native raise unavailable')), 'the non-Windows fallback is logged as not attempted');
assert.equal(process.platform, realPlatform, 'the platform mock is restored');

// --- Assertions: taskbar badge route ---------------------------------------------
const taskbarRoute = registeredRoutes.find((entry) => entry.path === host.TASKBAR_PATH);
assert.ok(taskbarRoute, 'the taskbar badge route is registered');
assert.equal(taskbarRoute.kind, 'exact', 'the taskbar badge route is an exact match');
assert.equal(typeof taskbarRoute.handler, 'function', 'the taskbar badge route carries a handler');
const callTaskbar = async (method, payload, peer, headers = {}) => {
	const res = {
		statusCode: undefined,
		headers: {},
		ended: false,
		setHeader(name, value) {
			this.headers[name] = value;
		},
		end() {
			this.ended = true;
		},
	};
	const req = {
		method,
		url: host.TASKBAR_PATH,
		headers,
		async *[Symbol.asyncIterator]() {
			if (payload === undefined) return;
			yield Buffer.isBuffer(payload) ? payload : Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload));
		},
	};
	await taskbarRoute.handler(req, res, peer);
	return res;
};
{
	const previousRejection = rejectionFor;
	rejectionFor = () => 403;
	assert.equal((await callTaskbar('POST', validTaskbarState)).statusCode, 403, 'the taskbar route carries the connection fence');
	rejectionFor = () => 401;
	assert.equal((await callTaskbar('POST', validTaskbarState)).statusCode, 401, 'unauthorized taskbar updates are refused');
	rejectionFor = () => undefined;
	assert.equal(
		(await callTaskbar('POST', validTaskbarState, { principal: { kind: 'share-viewer' } })).statusCode,
		403,
		'a share viewer cannot paint the taskbar badge',
	);
	const getRes = await callTaskbar('GET');
	assert.equal(getRes.statusCode, 405, 'a non-POST taskbar request is refused');
	assert.equal(getRes.headers.allow, 'POST', 'and advertises POST');
	assert.equal((await callTaskbar('POST', 'not-json')).statusCode, 400, 'malformed JSON is refused');
	assert.equal((await callTaskbar('POST', { shown: 'yes' })).statusCode, 400, 'an invalid badge state is refused');
	assert.equal((await callTaskbar('POST', 'x'.repeat(5000))).statusCode, 413, 'an oversized body is refused');
	const declared = await callTaskbar('POST', '{}', undefined, { 'content-length': '9999' });
	assert.equal(declared.statusCode, 413, 'a declared oversized body is refused before reading');
	assert.equal(declared.headers.connection, 'close', 'and closes the connection');
	const realPlatform = process.platform;
	try {
		Object.defineProperty(process, 'platform', { value: 'linux' });
		const accepted = await callTaskbar('POST', validTaskbarState, { principal: { kind: 'owner' } });
		assert.equal(accepted.statusCode, 204, 'a valid update on a non-Windows host is accepted as a no-op');
		assert.ok(accepted.ended, 'the accepted update ends its response');
		Object.defineProperty(process, 'platform', { value: 'win32' });
		const failed = await callTaskbar('POST', validTaskbarState, { principal: { kind: 'owner' } });
		assert.equal(failed.statusCode, 503, 'Windows reports 503 when the badge cannot be applied');
	} finally {
		Object.defineProperty(process, 'platform', { value: realPlatform });
	}
	rejectionFor = previousRejection;
}

// --- Assertions: update check ----------------------------------------------------
// The check is the one place the plugin asks the outside world for something it
// may later act on, so these assertions pin that conversation down: which hosts
// may be asked, what an answer must contain before it is believed, and that
// this stage is a query and nothing more.
assert.ok(Number.isNaN(host.compareVersions('1.0.0', 'not a version')), 'a non-version compares as unknown');
assert.ok(host.compareVersions('1.4.9', '1.5.0') < 0, '1.4.9 sorts before 1.5.0');
assert.ok(host.compareVersions('1.10.0', '1.9.9') > 0, '1.10.0 sorts after 1.9.9');
assert.equal(host.compareVersions('1.5.0', '1.5.0'), 0, 'equal versions compare equal');
assert.ok(host.compareVersions('1.5.0-rc.1', '1.5.0') < 0, 'a prerelease sorts before its release');
assert.ok(host.compareVersions('1.5.0', '1.5.0-rc.1') > 0, 'a release sorts after its prerelease');
assert.ok(host.compareVersions('2.0.0', '1.99.99') > 0, 'the major part decides first');

// Prerelease identifiers compare by semver's rules, not as strings. The string
// order gets the common case backwards — "rc.10" < "rc.9" letter by letter —
// so a registry answering with a later release candidate would look OLDER than
// what is installed and the update would never be offered.
assert.ok(host.compareVersions('1.5.0-rc.9', '1.5.0-rc.10') < 0, 'rc.9 sorts before rc.10 (numeric identifiers compare as numbers)');
assert.ok(host.compareVersions('1.5.0-rc.10', '1.5.0-rc.9') > 0, 'and rc.10 sorts after rc.9');
assert.ok(host.compareVersions('1.5.0-alpha', '1.5.0-beta') < 0, 'alphanumeric identifiers compare in ASCII order');
assert.ok(host.compareVersions('1.5.0-1', '1.5.0-alpha') < 0, 'a numeric identifier ranks below an alphanumeric one');
assert.ok(host.compareVersions('1.5.0-alpha', '1.5.0-alpha.1') < 0, 'more fields win when every shared field is equal');
assert.ok(host.compareVersions('1.5.0-rc.1', '1.5.0') < 0, 'a prerelease still sorts before its own release');
assert.equal(host.compareVersions('1.5.0-rc.1', '1.5.0-rc.1'), 0, 'identical prereleases compare equal');

// A version string has to be a version string, start to finish. The answer
// arrives over the network, and a loose prefix match would read `1.8.5foo` or
// `1.8.5.9` as `1.8.5` — a number that then drives the whole row.
assert.equal(host.parseVersion('1.8.5')[3], '', 'a plain release parses');
assert.equal(host.parseVersion('1.8.5-rc.1')[3], 'rc.1', 'a prerelease parses');
assert.ok(host.parseVersion('1.8.5+build.7'), 'build metadata is accepted');
assert.ok(host.parseVersion('1.8.5-0'), 'a zero prerelease identifier parses');
assert.ok(host.parseVersion('1.8.5-0a'), 'an alphanumeric identifier starting with zero parses');
assert.ok(host.parseVersion('1.8.5+001'), 'build metadata may carry leading zeros');
assert.equal(host.parseVersion('1.8.5foo'), undefined, 'trailing junk is not a version');
assert.equal(host.parseVersion('1.8.5.9'), undefined, 'a fourth component is not a version');
assert.equal(host.parseVersion('v1.8.5'), undefined, 'a display prefix is not a version');
assert.equal(host.parseVersion('not a version'), undefined, 'prose is not a version');
for (const invalid of [
	'01.0.0',
	'1.02.0',
	'1.0.003',
	'1.0.0-01',
	'1.0.0-rc.01',
	'1.0.0-',
	'1.0.0-rc..1',
	'1.0.0-.rc',
	'1.0.0-rc.',
	'1.0.0+',
	'1.0.0+build..1',
	'1.0.0+meta.',
	'',
]) {
	assert.equal(host.parseVersion(invalid), undefined, `malformed version ${JSON.stringify(invalid)} is refused`);
}
// Numeric comparison must not overflow through Number: both core segments and
// prerelease identifiers compare by digit length and then lexicographically.
assert.ok(host.compareVersions('9007199254740993.0.0', '9007199254740992.0.0') > 0, 'large core numbers compare exactly');
assert.ok(host.compareVersions('99999999999999999999.0.0', '9999999999999999999.0.0') > 0, 'longer numeric core wins by length');
assert.ok(host.compareVersions('1.0.0-rc.9007199254740993', '1.0.0-rc.9007199254740992') > 0, 'large prerelease numbers compare exactly');
assert.ok(host.compareVersions('1.0.0-rc.99999999999999999999', '1.0.0-rc.10000000000000000000') > 0, 'longer numeric prerelease wins by length');
assert.ok(Number.isNaN(host.compareVersions('1.0.0', '1.0.0-01')), 'an invalid prerelease makes the comparison unknown');
assert.equal(host.parseVersion('9007199254740993.0.0'), undefined, 'parseVersion rejects a component outside the safe-integer range instead of rounding it');
assert.equal(host.parseVersion('1.0.0-rc.9007199254740993')[3], 'rc.9007199254740993', 'prerelease identifiers stay textual and exact');

// The check itself, against a scripted registry and a travelling clock.
const fetchLog = [];
const scripts = [];
const realFetch = globalThis.fetch;
const realDateNow = Date.now;
let clock = 1_000_000_000_000;
Date.now = () => clock;
globalThis.fetch = async (url, options) => {
	fetchLog.push({ url: String(url), options });
	const script = scripts.shift();
	if (script === undefined) throw new Error('no scripted response left');
	if (typeof script === 'function') return script();
	if (script instanceof Error) throw script;
	return script;
};
/** A fetch response stub carrying exactly the pieces the check reads. */
const registryResponse = (payload, status = 200) => {
	const bytes = payload instanceof Uint8Array ? payload : new TextEncoder().encode(JSON.stringify(payload));
	let sent = false;
	let cancelled = false;
	return {
		ok: status >= 200 && status < 300,
		status,
		headers: { get: (name) => (name === 'content-length' ? String(bytes.byteLength) : null) },
		body: {
			getReader: () => ({
				read: async () => {
					if (sent) return { done: true };
					sent = true;
					return { done: false, value: bytes };
				},
				cancel: async () => {
					cancelled = true;
				},
			}),
			cancel: async () => {
				cancelled = true;
			},
		},
		get cancelled() {
			return cancelled;
		},
	};
};
/** A response stub whose body arrives as multiple chunks without a content-length header. */
const chunkedRegistryResponse = (chunks, declared) => {
	let index = 0;
	let cancelled = false;
	return {
		ok: true,
		status: 200,
		headers: { get: (name) => (name === 'content-length' ? (declared ?? null) : null) },
		body: {
			getReader: () => ({
				read: async () => {
					if (cancelled || index >= chunks.length) return { done: true };
					const value = new Uint8Array(chunks[index]);
					index += 1;
					return { done: false, value };
				},
				cancel: async () => {
					cancelled = true;
				},
			}),
		},
		get cancelled() {
			return cancelled;
		},
	};
};
/** One plausible registry answer. This check reads the version and nothing else. */
const registrySays = (version) => registryResponse({ version });
const updateRoute = registeredRoutes.find((entry) => entry.path === host.UPDATE_CHECK_PATH);
assert.ok(updateRoute, 'the update check route is registered');
assert.equal(updateRoute.kind, 'exact', 'the update check route is an exact match');
assert.equal(client.UPDATE_CHECK_PATH, host.UPDATE_CHECK_PATH, 'the check route path matches between the halves');
const callUpdate = async (req, peer) => {
	const res = {
		statusCode: undefined,
		headers: {},
		ended: false,
		setHeader(name, value) {
			this.headers[name] = value;
		},
		end() {
			this.ended = true;
		},
	};
	await updateRoute.handler(req, res, peer);
	return res;
};

try {
	// Both registries are asked at once; the reported version is the newer answer.
	scripts.push(registrySays('9.9.9'), registrySays('9.9.9'));
	fetchLog.length = 0;
	const fresh = await host.checkForUpdate({ force: true });
	assert.equal(fresh.ok, true, 'a good answer is accepted');
	assert.equal(fresh.latest, '9.9.9', 'the reported version is surfaced');
	assert.equal(fresh.updateAvailable, true, 'a newer version marks updateAvailable');
	assert.equal(fetchLog.length, 2, 'both registries were asked');
	assert.equal(fetchLog[0].url, 'https://registry.npmjs.org/dsh-plugin-notify-sounds/latest', 'the request goes to the pinned npm endpoint');
	assert.equal(fetchLog[0].options.redirect, 'error', 'redirects are refused rather than followed');
	assert.equal(fetchLog[1].url, 'https://registry.npmmirror.com/dsh-plugin-notify-sounds/latest', 'the mirror is asked alongside it');

	// A fresh result is answered from memory.
	fetchLog.length = 0;
	assert.equal(await host.checkForUpdate(), fresh, 'the cached result is returned as-is');
	assert.equal(fetchLog.length, 0, 'a cached answer costs no request');

	// Spacing: even a forced check may not hammer inside the spacing window.
	fetchLog.length = 0;
	assert.equal(await host.checkForUpdate({ force: true }), fresh, 'a forced check inside the spacing window answers from cache');
	assert.equal(fetchLog.length, 0, 'and makes no request');

	// Past the freshness window, a forced check asks again.
	clock += 25 * 60 * 60 * 1000;
	scripts.push(registrySays('9.9.9'), registrySays('9.9.9'));
	fetchLog.length = 0;
	await host.checkForUpdate({ force: true });
	assert.equal(fetchLog.length, 2, 'a forced check after the window asks again');

	// A failing registry falls through to the mirror.
	clock += 25 * 60 * 60 * 1000;
	scripts.push(new Error('network down'));
	scripts.push(registrySays('9.9.9'));
	fetchLog.length = 0;
	const mirrored = await host.checkForUpdate({ force: true });
	assert.equal(mirrored.ok, true, 'the mirror answers when the first registry fails');
	assert.equal(fetchLog.length, 2, 'both registries were tried');
	assert.equal(fetchLog[1].url, 'https://registry.npmmirror.com/dsh-plugin-notify-sounds/latest', 'the second request goes to the pinned mirror');

	// The newer answer is reported even when it comes from the mirror, which syncs on its own schedule.
	clock += 25 * 60 * 60 * 1000;
	scripts.push(registrySays('9.9.8'), registrySays('9.9.9'));
	assert.equal((await host.checkForUpdate({ force: true })).latest, '9.9.9', 'the newest of the two answers is reported');

	// A registry that never answers gets only the grace period once the other has answered.
	clock += 25 * 60 * 60 * 1000;
	fetchLog.length = 0;
	let rejectSlow;
	scripts.push(() => new Promise((_, reject) => { rejectSlow = reject; }), registrySays('9.9.9'));
	const graced = await host.checkForUpdate({ force: true });
	assert.equal(graced.ok, true, 'the answering registry is enough');
	assert.equal(graced.sources[0].error, 'no answer in time', 'the silent registry is named as such');
	assert.ok(fetchLog[0].options.signal instanceof AbortSignal, 'each registry request carries an abort signal');
	assert.equal(fetchLog[0].options.signal.aborted, true, 'the slow registry request is aborted once grace expires');
	// Its late rejection after the grace period must not rewrite the cached result.
	rejectSlow(new Error('too late'));
	await new Promise((resolve) => setImmediate(resolve));
	assert.equal(graced.sources[0].error, 'no answer in time', 'a late failure does not rewrite the result');

	// The response cap applies both to a declared content-length and to chunks
	// that only cross the 256KB bound as they accumulate; crossing it cancels
	// the reader and never buffers the rest.
	clock += 25 * 60 * 60 * 1000;
	const declaredTooLarge = new TextEncoder().encode(JSON.stringify({ version: '9.9.9', padding: 'x'.repeat(256 * 1024 + 1) }));
	const declaredResponse = registryResponse(declaredTooLarge);
	const chunkedTooLarge = chunkedRegistryResponse([150 * 1024, 150 * 1024]);
	scripts.push(declaredResponse, chunkedTooLarge);
	const capped = await host.checkForUpdate({ force: true });
	assert.equal(capped.ok, false, 'two oversized answers produce a failed check');
	assert.deepEqual(capped.sources.map((source) => source.error), ['response too large', 'response too large'], 'both size-cap paths name the failure');
	assert.equal(declaredResponse.cancelled, true, 'a declared oversized body is cancelled before giving up on it');
	assert.equal(chunkedTooLarge.cancelled, true, 'crossing the body cap cancels the reader');
	// One oversized source does not discard a healthy answer from the other.
	clock += 25 * 60 * 60 * 1000;
	const chunkedPartial = chunkedRegistryResponse([200 * 1024, 200 * 1024]);
	scripts.push(chunkedPartial, registrySays('9.9.9'));
	const cappedPartial = await host.checkForUpdate({ force: true });
	assert.equal(cappedPartial.ok, true, 'the healthy registry still answers');
	assert.equal(cappedPartial.sources[0].error, 'response too large', 'the oversized source is reported individually');
	assert.equal(chunkedPartial.cancelled, true, 'its reader was cancelled at the cap');

	// Each failed registry names its own reason, so the row can say what happened.
	clock += 25 * 60 * 60 * 1000;
	const httpFailureResponse = registryResponse({}, 503);
	scripts.push(Object.assign(new TypeError('fetch failed'), { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } }), httpFailureResponse);
	const reasons = await host.checkForUpdate({ force: true });
	assert.equal(reasons.ok, false, 'two failed registries are a failed check');
	assert.deepEqual(reasons.sources.map((source) => source.error), ['UND_ERR_CONNECT_TIMEOUT', 'HTTP 503'], 'each source names its own failure');
	assert.equal(httpFailureResponse.cancelled, true, 'an HTTP error response body is cancelled');

	// An answer whose version does not parse is not believed. The check reads
	// the version and nothing else — there is no archive to vet any more.
	clock += 25 * 60 * 60 * 1000;
	const malformedA = registrySays('not-a-version');
	const malformedB = registrySays('not-a-version');
	scripts.push(malformedA, malformedB);
	assert.equal((await host.checkForUpdate({ force: true })).ok, false, 'an answer with a malformed version is refused');
	assert.equal(malformedA.cancelled && malformedB.cancelled, true, 'malformed-version response bodies are cancelled');

	// Offline: every failure becomes a result, never a throw.
	clock += 25 * 60 * 60 * 1000;
	scripts.push(new Error('offline'));
	scripts.push(new Error('offline'));
	const offline = await host.checkForUpdate({ force: true });
	assert.equal(offline.ok, false, 'a completely offline check reports failure');
	assert.equal(typeof offline.error, 'string', 'and explains itself');

	// A failure is cached for a MINUTE, not for the day. One blip used to
	// leave the row reading "check failed" until tomorrow, long after the
	// cause was gone.
	fetchLog.length = 0;
	assert.equal(await host.checkForUpdate(), offline, 'a failure is answered from cache right away');
	assert.equal(fetchLog.length, 0, 'and costs no request');
	clock += 61 * 1000;
	scripts.push(new Error('still offline'));
	scripts.push(new Error('still offline'));
	assert.equal((await host.checkForUpdate()).ok, false, 'a failure is re-asked after a minute');
	assert.equal(fetchLog.length, 2, 'and the retry really goes out');

	// The route: fence, method gate, and one JSON answer.
	rejectionFor = () => 401;
	assert.equal((await callUpdate({ method: 'GET', url: '/notify-sounds/update/check' })).statusCode, 401, 'a fenced check is refused with 401');
	// The webServer admitted this request and handed the route its Peer: the
	// route accepts an owner Peer without a second fence check.
	rejectionFor = () => 403;
	clock += 25 * 60 * 60 * 1000;
	scripts.push(registrySays('9.9.9'), registrySays('9.9.9'));
	const ownerPeer = { principal: { kind: 'owner' }, signal: new AbortController().signal };
	const admitted = await callUpdate({ method: 'GET', url: '/notify-sounds/update/check?force=1' }, ownerPeer);
	assert.equal(admitted.statusCode, 200, 'an owner Peer the webServer admitted proceeds without a second fence check');
	rejectionFor = () => undefined;
	const wrongMethod = await callUpdate({ method: 'POST', url: '/notify-sounds/update/check' });
	assert.equal(wrongMethod.statusCode, 405, 'a non-GET is refused with 405');
	assert.equal(wrongMethod.headers.allow, 'GET', 'the 405 advertises GET');
	clock += 25 * 60 * 60 * 1000;
	scripts.push(registrySays('9.9.9'), registrySays('9.9.9'));
	fetchLog.length = 0;
	const forced = await callUpdate({ method: 'GET', url: '/notify-sounds/update/check?force=1' });
	assert.equal(forced.statusCode, 200, 'a check is answered 200');
	assert.equal(forced.headers['content-type'], 'application/json', 'the answer is JSON');
	assert.equal(fetchLog.length, 2, 'a forced check reaches both registries');
	assert.ok(fetchLog.every((entry) => /^https:\/\/registry\.npm(js|mirror)\.(org|com)\//.test(entry.url)), 'and only ever talks to a pinned registry');

	// A stale cache entry must not be handed to a second caller while the first
	// caller's refresh is still in flight: after TTL expiry the first call
	// starts a refresh, and the second joins that same request.
	clock += 25 * 60 * 60 * 1000;
	fetchLog.length = 0;
	let resolveDeferredA;
	let resolveDeferredB;
	const deferredA = new Promise((resolve) => { resolveDeferredA = resolve; });
	const deferredB = new Promise((resolve) => { resolveDeferredB = resolve; });
	scripts.push(() => deferredA, () => deferredB);
	const refreshA = host.checkForUpdate({ force: true });
	assert.equal(fetchLog.length, 2, 'the first refresh sends one request per registry');
	const refreshB = host.checkForUpdate();
	assert.equal(fetchLog.length, 2, 'the second caller joins the in-flight refresh without starting another request');
	resolveDeferredA(registrySays('10.1.0'));
	resolveDeferredB(registrySays('10.1.0'));
	const [joinedA, joinedB] = await Promise.all([refreshA, refreshB]);
	assert.equal(joinedA.latest, '10.1.0', 'the refresh result is reported');
	assert.equal(joinedB.latest, '10.1.0', 'the joining caller receives the refreshed result, not the old cache');
	assert.equal(fetchLog.length, 2, 'only one refresh reached the registries');
	assert.equal(joinedB, joinedA, 'both callers receive the same in-flight result');
	// A later caller now sees the refreshed cache and starts no request.
	fetchLog.length = 0;
	assert.equal((await host.checkForUpdate()).latest, '10.1.0', 'the refreshed result is cached');
	assert.equal(fetchLog.length, 0, 'and serves cache without a request');
// --- Assertions: installation provenance (1.8.0) ---------------------------------
// A tree installed by the plugin's own pre-1.8.0 updater looks right on disk
// while the profile's lockfile still pins the old version. The check reports
// that mismatch so the Settings row can tell the user to install it through
// the package manager instead of discovering the rollback later.
{
	const profileDir = mkdtempSync(join(tmpdir(), 'notify-sounds-profile-'));
	const installedRoot = mkdtempSync(join(tmpdir(), 'notify-sounds-installed-'));
	const previousProfileDir = process.env.DSH_PROFILE_DIR;
	const previousProfileName = process.env.DSH_PROFILE;
	const restoreEnv = (key, value) => {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	};
	process.env.DSH_PROFILE_DIR = profileDir;
	process.env.DSH_PROFILE = 'desktop';
	try {
		writeFileSync(join(profileDir, 'pnpm-lock.yaml'), [
			'dependencies:',
			'  dsh-plugin-notify-sounds:',
			'    specifier: ^1.0.0',
			'    version: 1.0.0',
			'snapshots:',
			'  dsh-plugin-notify-sounds@1.0.0: {}',
			'',
		].join('\n'));
		writeFileSync(join(installedRoot, 'package.json'), JSON.stringify({ version: '1.5.0' }));
		clock += 25 * 60 * 60 * 1000;
		scripts.push(registrySays('9.9.9'), registrySays('9.9.9'));
		const provenance = await host.checkForUpdate({ force: true, root: installedRoot });
		assert.equal(provenance.current, '1.5.0', 'the running tree reports its version');
		assert.equal(provenance.recorded, '1.0.0', 'the version the lockfile would restore is reported');
		assert.equal(provenance.unregistered, true, 'a tree the lockfile does not match is marked unregistered');
		assert.equal(provenance.profile, 'desktop', 'the profile name is mirrored to the row');
		// The helper is symmetric, and a matching tree is not flagged.
		assert.equal(host.installationProvenance('1.5.0').unregistered, true, 'the helper flags a mismatch');
		assert.equal(host.installationProvenance('1.0.0').unregistered, false, 'and clears a matching tree');

		// A dependency key can carry a peer suffix once pnpm resolves the
		// declared peer. Reading `1.0.0(@deepseek-ai/schemastery@3.18.4)` as
		// the version made a perfectly good install look unregistered, and the
		// row then told the user to reinstall it.
		writeFileSync(join(profileDir, 'pnpm-lock.yaml'), [
			'snapshots:',
			'  dsh-plugin-notify-sounds@1.5.0(@deepseek-ai/schemastery@3.18.4): {}',
			'',
		].join('\n'));
		const suffixed = host.installationProvenance('1.5.0');
		assert.equal(suffixed.recorded, '1.5.0', 'a peer suffix is not part of the version');
		assert.equal(suffixed.unregistered, false, 'and a matching tree stays unflagged');

		// Build metadata is part of the recorded version, not junk to truncate.
		writeFileSync(join(profileDir, 'pnpm-lock.yaml'), [
			'snapshots:',
			"  'dsh-plugin-notify-sounds@1.5.0+build.1': {}",
			'',
		].join('\n'));
		const buildMeta = host.installationProvenance('1.5.0+build.1');
		assert.equal(buildMeta.recorded, '1.5.0+build.1', 'build metadata is kept in the recorded version');
		assert.equal(buildMeta.unregistered, false, 'and a matching build-metadata version is not flagged');

		// A missing lockfile must not erase the known profile name (the web
		// guidance would otherwise omit --profile and target the wrong profile).
		rmSync(join(profileDir, 'pnpm-lock.yaml'), { force: true });
		const lockless = host.installationProvenance('1.5.0', { profileContext: { dir: profileDir, name: 'web' } });
		assert.equal(lockless.profile, 'web', 'the profile name survives a missing lockfile');
		assert.equal(lockless.recorded, undefined, 'with no recorded version');
		assert.equal(lockless.unregistered, false, 'and no unregistered flag');
		// An explicit env override is isolated from process.env for both fields.
		assert.equal(host.profileDirectory(import.meta.url, { env: {} }), undefined, 'an explicit empty env does not fall back to process.env');
		writeFileSync(join(profileDir, 'pnpm-lock.yaml'), [
			'snapshots:',
			'  dsh-plugin-notify-sounds@1.0.0: {}',
			'',
		].join('\n'));
		assert.equal(host.installationProvenance('1.5.0', { profileDir, env: { DSH_PROFILE: 'from-env' } }).profile, 'from-env', 'the env override names the profile');

		// The importer's `version:` line is not a package key either — the
		// match has to start at a line, not anywhere in the file.
		writeFileSync(join(profileDir, 'pnpm-lock.yaml'), [
			'importers:',
			'  .:',
			'    dependencies:',
			'      dsh-plugin-notify-sounds:',
			'        specifier: 1.2.0',
			'        version: 1.2.0',
			'',
		].join('\n'));
		assert.equal(host.installationProvenance('1.5.0').recorded, undefined, 'an unkeyed importer line is not read as an installed version');

		// Local installs are recorded by pnpm under file:/link: keys; they are
		// registered with the package manager and must not be flagged as
		// unregistered just because the recorded value is not a semver.
		writeFileSync(join(profileDir, 'pnpm-lock.yaml'), [
			'snapshots:',
			'  dsh-plugin-notify-sounds@file:../local-plugin: {}',
			'',
		].join('\n'));
		const fileInstall = host.installationProvenance('1.5.0');
		assert.equal(fileInstall.recorded, 'file:../local-plugin', 'a file: key reports its spec');
		assert.equal(fileInstall.unregistered, false, 'a file: install is registered');

		// pnpm 11 / lockfile v9 writes a link dependency only in the importer
		// block (specifier + version). There is no package/snapshot key for it.
		writeFileSync(join(profileDir, 'pnpm-lock.yaml'), [
			"lockfileVersion: '9.0'",
			'importers:',
			'  .:',
			'    dependencies:',
			'      dsh-plugin-notify-sounds:',
			'        specifier: link:../linked-plugin',
			'        version: link:../linked-plugin',
			'',
		].join('\n'));
		const linkInstall = host.installationProvenance('1.5.0');
		assert.equal(linkInstall.recorded, 'link:../linked-plugin', 'a real pnpm importer link: version reports its spec');
		assert.equal(linkInstall.unregistered, false, 'a link: install is registered');

		// A synthetic snapshot key is still understood as a fallback shape.
		writeFileSync(join(profileDir, 'pnpm-lock.yaml'), [
			'snapshots:',
			"  'dsh-plugin-notify-sounds@link:../linked-plugin': {}",
			'',
		].join('\n'));
		assert.equal(host.installationProvenance('1.5.0').recorded, 'link:../linked-plugin');

		// A real importer file: dependency is also recognized.
		writeFileSync(join(profileDir, 'pnpm-lock.yaml'), [
			"lockfileVersion: '9.0'",
			'importers:',
			'  .:',
			'    dependencies:',
			'      dsh-plugin-notify-sounds:',
			'        specifier: file:../local-plugin',
			'        version: file:../local-plugin',
			'',
		].join('\n'));
		const importerFileInstall = host.installationProvenance('1.5.0');
		assert.equal(importerFileInstall.recorded, 'file:../local-plugin', 'an importer file: version reports its spec');
		assert.equal(importerFileInstall.unregistered, false, 'an importer file: install is registered');

		// Restore the link fixture for the context-precedence checks below.
		writeFileSync(join(profileDir, 'pnpm-lock.yaml'), [
			"lockfileVersion: '9.0'",
			'importers:',
			'  .:',
			'    dependencies:',
			'      dsh-plugin-notify-sounds:',
			'        specifier: link:../linked-plugin',
			'        version: link:../linked-plugin',
			'',
		].join('\n'));

		// An explicit profile context (0.4) takes precedence over the env and
		// works for link installs whose real module path is outside the profile.
		process.env.DSH_PROFILE = 'stale-env-profile';
		const contextProvenance = host.installationProvenance('1.5.0', { profileContext: { dir: profileDir, name: 'desktop' } });
		assert.equal(contextProvenance.recorded, 'link:../linked-plugin', 'a file/link install is resolved via profileContext');
		assert.equal(contextProvenance.unregistered, false, 'and stays registered');
		assert.equal(contextProvenance.profile, 'desktop', 'the profileContext name wins over a stale DSH_PROFILE');
		process.env.DSH_PROFILE = 'desktop';
	} finally {
		restoreEnv('DSH_PROFILE_DIR', previousProfileDir);
		restoreEnv('DSH_PROFILE', previousProfileName);
		rmSync(profileDir, { recursive: true, force: true });
		rmSync(installedRoot, { recursive: true, force: true });
	}
}

// The Host does not run with DSH_PROFILE_DIR — that variable is injected into
// the model's shell calls, not into this process (measured on 0.2.1-rc.2). So
// the profile has to be found on disk, or the "this install is not registered"
// prompt — the one that turns a self-update into a permanent one — never
// appears at all.
{
	const root = mkdtempSync(join(tmpdir(), 'notify-sounds-layout-'));
	const profile = join(root, 'profiles', 'desktop');
	const installed = join(profile, 'node_modules', 'dsh-plugin-notify-sounds');
	mkdirSync(join(installed, 'lib'), { recursive: true });
	writeFileSync(join(installed, 'lib', 'index.js'), '');
	writeFileSync(join(profile, 'pnpm-lock.yaml'), 'snapshots:\n  dsh-plugin-notify-sounds@1.0.0: {}\n');
	writeFileSync(join(profile, 'package.json'), JSON.stringify({ name: 'dsh-profile-desktop', private: true, dsh: { profile: { bundles: [] } } }));
	const elsewhere = join(root, 'profiles', 'bundle', 'node_modules', 'other', 'lib');
	mkdirSync(elsewhere, { recursive: true });
	writeFileSync(join(elsewhere, 'index.js'), '');
	// A source checkout can carry its own lockfile and package.json; neither
	// makes it a profile unless the manifest has the profile marker.
	const sourceRepo = join(root, 'source-repo');
	mkdirSync(join(sourceRepo, 'lib'), { recursive: true });
	writeFileSync(join(sourceRepo, 'lib', 'index.js'), '');
	writeFileSync(join(sourceRepo, 'pnpm-lock.yaml'), 'snapshots:\n  dsh-plugin-notify-sounds@1.0.0: {}\n');
	writeFileSync(join(sourceRepo, 'package.json'), JSON.stringify({ name: 'dsh-plugin-notify-sounds', dsh: { bundle: { patch: './cordis.patch.yml' } } }));
	const previousProfileDir = process.env.DSH_PROFILE_DIR;
	const previousProfileName = process.env.DSH_PROFILE;
	delete process.env.DSH_PROFILE_DIR;
	delete process.env.DSH_PROFILE;
	try {
		assert.equal(
			host.profileDirectory(pathToFileURL(join(installed, 'lib', 'index.js')).href),
			profile,
			'the profile is found by walking up to the nearest lockfile with a profile manifest',
		);
		assert.equal(
			host.profileDirectory(pathToFileURL(join(elsewhere, 'index.js')).href),
			undefined,
			'a tree with no lockfile above it reports no profile',
		);
		assert.equal(
			host.profileDirectory(pathToFileURL(join(sourceRepo, 'lib', 'index.js')).href),
			undefined,
			'a source checkout with a lockfile but no profile manifest is not mistaken for a profile',
		);
		assert.equal(
			host.profileDirectory(pathToFileURL(join(elsewhere, 'index.js')).href, { profileContext: { dir: profile, name: 'desktop' } }),
			profile,
			'profileContext supplies the profile for a link install whose module path is outside it',
		);
		process.env.DSH_PROFILE_DIR = profile;
		assert.equal(host.profileDirectory(pathToFileURL(join(elsewhere, 'index.js')).href), profile, 'the environment wins when it is set and no profileContext exists');
		assert.equal(
			host.profileDirectory(pathToFileURL(join(elsewhere, 'index.js')).href, { profileContext: { dir: join(root, 'profiles', 'other'), name: 'other' } }),
			join(root, 'profiles', 'other'),
			'profileContext wins over the environment and filesystem fallback',
		);
		process.env.DSH_PROFILE_DIR = profile;
		assert.equal(host.installationProvenance('1.0.0').profile, 'desktop', 'the profile name falls back to the directory name');
	} finally {
		if (previousProfileDir === undefined) delete process.env.DSH_PROFILE_DIR;
		else process.env.DSH_PROFILE_DIR = previousProfileDir;
		if (previousProfileName === undefined) delete process.env.DSH_PROFILE;
		else process.env.DSH_PROFILE = previousProfileName;
		rmSync(root, { recursive: true, force: true });
	}
}

} finally {
	globalThis.fetch = realFetch;
	Date.now = realDateNow;
}

// --- Package integrity and display metadata --------------------------------------
// The published file set is what npm packs plus the manifest/readme/license.
// The package now ships locale dictionaries, an icon and detail docs as display
// metadata; check the manifest exports/files actually cover them and every
// referenced file exists, instead of pinning the old ≤1.6.9 seven-file list.
const ownManifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
assert.equal(ownManifest.name, 'dsh-plugin-notify-sounds', 'package.json names the published package');
assert.equal(ownManifest.main, 'lib/index.js', 'package.json main points at the Host entry');
const packedFiles = Array.isArray(ownManifest.files) ? ownManifest.files : [];
for (const required of ['lib/index.js', 'lib/client.js', 'cordis.patch.yml']) {
	assert.ok(packedFiles.includes(required), `package.json files includes ${required}`);
}
assert.ok(packedFiles.includes('icon.svg'), 'package.json files includes icon.svg');
assert.equal(ownManifest.icon, 'icon.svg', 'package.json declares the display icon');
assert.ok(
	packedFiles.some((entry) => entry === 'locale/*.json' || entry === 'locale' || /^locale\/.*\.json$/.test(entry)),
	'package.json files includes the locale dictionaries',
);
assert.ok(
	packedFiles.some((entry) => entry === 'docs' || entry === 'docs/' || entry === 'docs/*.md' || entry.startsWith('docs/')),
	'package.json files includes the detail docs',
);
for (const exportKey of ['.', './client', './icon', './locale/*.json', './package.json', './cordis.patch.yml']) {
	assert.ok(ownManifest.exports?.[exportKey] !== undefined, `package.json exports includes ${exportKey}`);
}
for (const relative of ['lib/index.js', 'lib/client.js', 'cordis.patch.yml', 'icon.svg', 'docs/DETAIL.md', 'docs/DETAIL.zh.md']) {
	assert.ok(existsSync(join(root, relative)), `${relative} exists`);
}
const localeFiles = readdirSync(join(root, 'locale')).filter((entry) => entry.endsWith('.json')).sort();
assert.ok(localeFiles.includes('en.json') && localeFiles.includes('zh.json'), 'both locale dictionaries are present');
for (const entry of localeFiles) {
	const dictionary = JSON.parse(readFileSync(join(root, 'locale', entry), 'utf8'));
	assert.ok(dictionary !== null && typeof dictionary === 'object' && !Array.isArray(dictionary), `${entry} is a JSON object`);
}

// --- Release hygiene: the version in the README is the version being shipped ---
// Every install instruction in the READMEs is copy-pasted by a human, and a
// stale one does not look wrong — it installs last week's release. Two of them
// are the first thing a new user reads. Bumping `package.json` and forgetting
// these is the single easiest mistake to make at release time, so the test
// suite refuses it instead of a checklist reminding anyone. Scan EVERY concrete
// pinned package version and archive name, not only the first one.
const readmeVersions = (filename) => {
	const text = readFileSync(join(root, filename), 'utf8');
	const pinned = [...text.matchAll(/dsh-plugin-notify-sounds@(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/g)].map((match) => match[1]);
	const archive = [...text.matchAll(/dsh-plugin-notify-sounds-(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\.tgz/g)].map((match) => match[1]);
	return { pinned, archive };
};
for (const filename of ['README.md', 'README.zh.md']) {
	const found = readmeVersions(filename);
	assert.ok(found.pinned.length > 0, `${filename}: has a concrete quick-install version`);
	assert.ok(found.pinned.every((version) => version === ownManifest.version), `${filename}: every pinned install command names ${ownManifest.version}`);
	assert.ok(found.archive.length > 0, `${filename}: has a concrete release-archive example`);
	assert.ok(found.archive.every((version) => version === ownManifest.version), `${filename}: every release-archive example names ${ownManifest.version}`);
}

// The display metadata has to stay tied to the version and to real files.
assert.ok(packedFiles.includes('docs/DETAIL.md') && packedFiles.includes('docs/DETAIL.zh.md'), 'package.json files names the two detail docs explicitly');
assert.ok(!packedFiles.includes('docs'), 'the whole docs directory is not packed (only the DETAIL docs are published)');
assert.ok(packedFiles.includes('THIRD_PARTY_NOTICES.md'), 'third-party notices are packed');
for (const [localeFile, detail] of [['en.json', 'docs/DETAIL.md'], ['zh.json', 'docs/DETAIL.zh.md']]) {
	const meta = JSON.parse(readFileSync(join(root, 'locale', localeFile), 'utf8'))?.meta;
	assert.ok(typeof meta?.title === 'string' && meta.title !== '', `${localeFile}: has a title`);
	assert.ok(typeof meta?.description === 'string' && meta.description !== '', `${localeFile}: has a description`);
	assert.equal(meta?.detail, detail, `${localeFile}: points at its detail document`);
	assert.ok(existsSync(join(root, detail)), `${detail} exists`);
}
const changelogEntries = (filename) => readFileSync(join(root, filename), 'utf8').split(/\r?\n/u).filter((line) => /^- \*\*v\d+\.\d+\.\d+/u.test(line));
const changelogZh = changelogEntries('CHANGELOG.md');
const changelogEn = changelogEntries('CHANGELOG.en.md');
assert.equal(changelogZh.length, changelogEn.length, 'both changelogs have the same number of entries');
assert.ok(changelogZh[0].startsWith(`- **v${ownManifest.version}**`), 'the Chinese changelog top entry is the version being shipped');
assert.ok(changelogEn[0].startsWith(`- **v${ownManifest.version}** (20`), 'the English changelog top entry is the version being shipped');
// Each README carries a short release highlight for the shipped version and
// links to the full changelog instead of repeating the giant changelog entry.
for (const [readme, changelogName] of [
	['README.md', 'CHANGELOG.en.md'],
	['README.zh.md', 'CHANGELOG.md'],
]) {
	const text = readFileSync(join(root, readme), 'utf8');
	assert.ok(text.includes(`**v${ownManifest.version}**`), `${readme}: highlights the version being shipped`);
	assert.ok(text.includes(changelogName), `${readme}: links to the full changelog`);
}
assert.ok(existsSync(join(root, 'THIRD_PARTY_NOTICES.md')), 'THIRD_PARTY_NOTICES.md exists');


// --- Assertions: uploaded sound store (1.9.0) ------------------------------------
// The store is the only place this plugin writes files. Its whole contract is
// three rules: names come from content, only audio gets in, and nothing may
// name a path outside the directory.
const ownerPeer = { principal: { kind: 'owner' } };
const viewerPeer = {
	principal: {
		kind: 'share-viewer',
		shareId: 'share-1',
		actor: { providerId: 'local', tenantId: 't', subjectId: 'u' },
	},
};
const makeWav = (marker = '') => Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE'), Buffer.from('fmt '), Buffer.from(marker)]);
const storeRoot = mkdtempSync(join(tmpdir(), 'notify-sounds-store-'));
const previousStoreEnv = process.env.DSH_PROFILE_DIR;
process.env.DSH_PROFILE_DIR = storeRoot;
try {
	const wav = makeWav();
	const stored = await host.writeSoundFile(wav);
	assert.equal(stored.ok, true, 'valid audio is stored');
	const storedName = stored.file;
	assert.match(storedName, /^[a-f0-9]{64}\.wav$/, 'the stored name is the digest plus a detected extension');
	assert.deepEqual(await host.writeSoundFile(wav), stored, 'the same bytes store to the same result');
	assert.equal(host.soundMimeType(storedName), 'audio/wav', 'the content type follows the extension');
	assert.equal(host.soundFilePath('..\\..\\escape.wav'), undefined, 'a climbing name is refused');
	assert.equal(host.soundFilePath('not-a-digest.wav'), undefined, 'a name that is not a digest is refused');
	assert.deepEqual(
		await host.writeSoundFile(Buffer.from('this is not audio')),
		{ ok: false, code: host.SOUND_ERROR_CODES.UNSUPPORTED_FORMAT },
		'bytes that are not audio are refused with a stable format code',
	);
	assert.deepEqual(
		await host.writeSoundFile(Buffer.alloc(0)),
		{ ok: false, code: host.SOUND_ERROR_CODES.EMPTY },
		'an empty upload is refused with its own code',
	);
	assert.deepEqual(
		await host.writeSoundFile(Buffer.alloc(host.SOUND_MAX_BYTES + 1)),
		{ ok: false, code: host.SOUND_ERROR_CODES.TOO_LARGE },
		'an oversized upload is refused with a stable size code',
	);
	assert.equal(client.SOUND_PATH, host.SOUND_PATH, 'the sound route path matches between the halves');
	assert.equal(client.SOUND_MAX_BYTES, host.SOUND_MAX_BYTES, 'and so does the upload cap the page enforces before the Host sees it');

	const soundRoute = registeredRoutes.find((entry) => entry.path === host.SOUND_PATH);
	assert.ok(soundRoute, 'the sound route is registered');
	const callSound = async (method, search, body, peer, headers = {}) => {
		const res = {
			statusCode: undefined,
			headers: {},
			payload: undefined,
			setHeader(name, value) {
				this.headers[name] = value;
			},
			end(payload) {
				this.payload = payload;
			},
		};
		const req = {
			method,
			url: `${host.SOUND_PATH}${search}`,
			headers,
			async *[Symbol.asyncIterator]() {
				if (body === undefined) return;
				if (Array.isArray(body)) {
					for (const chunk of body) yield chunk;
				} else {
					yield body;
				}
			},
		};
		await soundRoute.handler(req, res, peer);
		return res;
	};

	const got = await callSound('GET', `?file=${encodeURIComponent(storedName)}`);
	assert.equal(got.statusCode, 200, 'a stored sound is served');
	assert.equal(got.headers['content-type'], 'audio/wav', 'with its content type');
	assert.equal(got.headers['cache-control'], 'private, max-age=31536000, immutable', 'and a private immutable cache, because the name is the digest');
	assert.equal(got.headers['content-length'], String(wav.length), 'with an accurate content-length');
	assert.deepEqual(Buffer.from(got.payload), wav, 'byte for byte');

	const head = await callSound('HEAD', `?file=${encodeURIComponent(storedName)}`);
	assert.equal(head.statusCode, 200, 'a HEAD answers the same status');
	assert.equal(head.headers['content-type'], 'audio/wav', 'HEAD keeps the content type');
	assert.equal(head.headers['content-length'], String(wav.length), 'HEAD has an accurate content-length');
	assert.equal(head.headers['cache-control'], 'no-store', 'HEAD is never cached, so a deleted clip cannot be hidden by an immutable GET entry');
	assert.equal(head.payload, undefined, 'without a body');

	assert.equal((await callSound('GET', '?file=missing.wav')).statusCode, 404, 'a name that is not stored is a 404');
	assert.equal((await callSound('HEAD', '?file=missing.wav')).statusCode, 404, 'HEAD reports a missing stored sound as 404');
	assert.equal((await callSound('GET', `?file=${encodeURIComponent('../../escape.wav')}`)).statusCode, 404, 'a climbing name is a 404');
	assert.equal((await callSound('PUT', '')).statusCode, 405, 'a method with no meaning here is refused');
	assert.equal((await callSound('PUT', '')).headers.allow, 'GET, HEAD, POST, DELETE', 'and the 405 lists what is allowed');

	const posted = await callSound('POST', '', wav);
	assert.equal(posted.statusCode, 200, 'an upload is stored');
	assert.equal(JSON.parse(posted.payload).file, storedName, 'and answers with the name the config should keep');
	const notAudio = await callSound('POST', '', Buffer.from('not audio'));
	assert.equal(notAudio.statusCode, 415, 'bytes that are not audio are refused');
	assert.equal(JSON.parse(notAudio.payload).error, host.SOUND_ERROR_CODES.UNSUPPORTED_FORMAT, 'with a stable error code');
	const emptyPost = await callSound('POST', '', Buffer.alloc(0));
	assert.equal(emptyPost.statusCode, 415, 'an empty upload is refused');
	assert.equal(JSON.parse(emptyPost.payload).error, host.SOUND_ERROR_CODES.EMPTY, 'with a stable empty code');
	const oversized = await callSound('POST', '', Buffer.alloc(host.SOUND_MAX_BYTES + 1));
	assert.equal(oversized.statusCode, 413, 'an oversized body is refused');
	assert.equal(JSON.parse(oversized.payload).error, host.SOUND_ERROR_CODES.TOO_LARGE, 'with a stable too-large code');
	assert.equal(oversized.headers.connection, 'close', 'a 413 that abandons an unread body closes the connection');
	const chunkedBody = Array.from({ length: 4 }, () => Buffer.alloc(1024 * 1024, 0x52));
	const cumulative = await callSound('POST', '', chunkedBody);
	assert.equal(cumulative.statusCode, 413, 'multiple chunks whose total crosses the cap are refused');
	assert.equal(JSON.parse(cumulative.payload).error, host.SOUND_ERROR_CODES.TOO_LARGE, 'with the same too-large code');
	assert.equal(cumulative.headers.connection, 'close', 'crossing the cap mid-stream asks for connection close too');
	const declaredOversize = await callSound('POST', '', undefined, undefined, {
		'content-length': String(host.SOUND_MAX_BYTES + 1),
	});
	assert.equal(declaredOversize.statusCode, 413, 'an oversized content-length is refused before reading');
	assert.equal(JSON.parse(declaredOversize.payload).error, host.SOUND_ERROR_CODES.TOO_LARGE, 'with the too-large JSON error body');
	assert.equal(declaredOversize.headers.connection, 'close', 'and the unread declared body is not left on a keep-alive connection');

	// An oversized file already in the store is refused before its bytes are
	// buffered (GET checks stat through the opened handle).
	const oversizedName = `${'a'.repeat(64)}.wav`;
	const soundsDir = join(storeRoot, 'notify-sounds', 'sounds');
	mkdirSync(soundsDir, { recursive: true });
	const oversizedPath = join(soundsDir, oversizedName);
	writeFileSync(oversizedPath, Buffer.alloc(host.SOUND_MAX_BYTES + 1));
	const oversizedGet = await callSound('GET', `?file=${encodeURIComponent(oversizedName)}`);
	assert.equal(oversizedGet.statusCode, 413, 'an oversized stored file is refused with 413');
	assert.equal(JSON.parse(oversizedGet.payload).error, host.SOUND_ERROR_CODES.TOO_LARGE, 'and the stable too-large code');
	assert.equal(oversizedGet.headers.connection, undefined, 'a GET 413 does not close the connection');
	const oversizedHead = await callSound('HEAD', `?file=${encodeURIComponent(oversizedName)}`);
	assert.equal(oversizedHead.statusCode, 413, 'HEAD also sees the stored file too large');
	assert.equal(oversizedHead.headers.connection, undefined, 'a HEAD 413 does not close the connection');
	rmSync(oversizedPath, { force: true });

	// A symlink planted inside the store is refused, for GET and HEAD alike,
	// rather than followed outside the profile. Creating symlinks can require
	// privileges on Windows, so the check runs only where the fixture could be
	// created.
	const linkName = `${'c'.repeat(64)}.wav`;
	const linkTarget = join(storeRoot, 'outside.wav');
	const linkPath = join(soundsDir, linkName);
	writeFileSync(linkTarget, wav);
	let linked = false;
	try {
		symlinkSync(linkTarget, linkPath, 'file');
		linked = true;
	} catch {
		// Symlink creation is unavailable in this environment.
	}
	if (linked) {
		try {
			assert.equal((await callSound('GET', `?file=${encodeURIComponent(linkName)}`)).statusCode, 404, 'a symlinked stored sound is not served');
			assert.equal((await callSound('HEAD', `?file=${encodeURIComponent(linkName)}`)).statusCode, 404, 'HEAD does not report a symlinked stored sound as present');
		} finally {
			rmSync(linkPath, { force: true });
			rmSync(linkTarget, { force: true });
		}
	} else {
		rmSync(linkTarget, { force: true });
	}

	// Missing profile: storage is unavailable (503), distinct from bad audio.
	delete process.env.DSH_PROFILE_DIR;
	assert.deepEqual(
		await host.writeSoundFile(wav),
		{ ok: false, code: host.SOUND_ERROR_CODES.NO_PROFILE },
		'without a profile writeSoundFile reports no-profile',
	);
	const noProfilePost = await callSound('POST', '', wav);
	assert.equal(noProfilePost.statusCode, 503, 'a route upload without a profile answers 503');
	assert.equal(JSON.parse(noProfilePost.payload).error, host.SOUND_ERROR_CODES.NO_PROFILE, 'with the no-profile code');
	process.env.DSH_PROFILE_DIR = storeRoot;

	// A profile whose storage path cannot be created is an I/O failure (500),
	// not a bad-upload error (415/413).
	const brokenRoot = mkdtempSync(join(tmpdir(), 'notify-sounds-broken-'));
	writeFileSync(join(brokenRoot, 'notify-sounds'), 'not a directory');
	process.env.DSH_PROFILE_DIR = brokenRoot;
	const brokenPost = await callSound('POST', '', wav);
	assert.equal(brokenPost.statusCode, 500, 'a storage write failure answers 500');
	assert.equal(JSON.parse(brokenPost.payload).error, host.SOUND_ERROR_CODES.IO, 'with the io-error code');
	process.env.DSH_PROFILE_DIR = storeRoot;
	rmSync(brokenRoot, { recursive: true, force: true });

	// A directory where a stored sound should be makes rm fail (EISDIR), which
	// is surfaced as a 500 I/O error rather than a false success.
	const unremovableName = `${'b'.repeat(64)}.wav`;
	const unremovablePath = join(soundsDir, unremovableName);
	mkdirSync(unremovablePath);
	const brokenDelete = await callSound('DELETE', `?file=${encodeURIComponent(unremovableName)}`);
	assert.equal(brokenDelete.statusCode, 500, 'a storage delete failure answers 500');
	assert.equal(JSON.parse(brokenDelete.payload).error, host.SOUND_ERROR_CODES.IO, 'with the io-error code');
	rmSync(unremovablePath, { recursive: true, force: true });

	// A legacy no-peer delete still works, then a fence and peer checks cover
	// the same route under 0.4.
	const legacyName = (await host.writeSoundFile(makeWav('legacy'))).file;
	assert.equal((await callSound('DELETE', `?file=${encodeURIComponent(legacyName)}`)).statusCode, 204, 'a legacy delete is accepted');

	rejectionFor = () => 401;
	assert.equal((await callSound('GET', `?file=${encodeURIComponent(storedName)}`)).statusCode, 401, 'a fenced read is refused');
	assert.equal((await callSound('POST', '', wav)).statusCode, 401, 'a fenced upload is refused');
	assert.equal((await callSound('DELETE', `?file=${encodeURIComponent(storedName)}`)).statusCode, 401, 'a fenced delete is refused');
	rejectionFor = () => undefined;

	assert.equal((await callSound('GET', `?file=${encodeURIComponent(storedName)}`, undefined, viewerPeer)).statusCode, 403, 'a share viewer cannot read sounds');
	assert.equal((await callSound('POST', '', wav, viewerPeer)).statusCode, 403, 'a share viewer cannot upload sounds');
	assert.equal((await callSound('DELETE', `?file=${encodeURIComponent(storedName)}`, undefined, viewerPeer)).statusCode, 403, 'a share viewer cannot delete sounds');
	assert.equal((await callSound('GET', `?file=${encodeURIComponent(storedName)}`, undefined, { principal: null })).statusCode, 403, 'a malformed peer is refused');
	assert.equal((await callSound('GET', `?file=${encodeURIComponent(storedName)}`)).statusCode, 200, 'denied deletes leave the stored sound intact');

	rejectionFor = () => 403;
	assert.equal((await callSound('GET', `?file=${encodeURIComponent(storedName)}`, undefined, ownerPeer)).statusCode, 200, 'an owner Peer bypasses the legacy fence');
	assert.equal((await callSound('DELETE', `?file=${encodeURIComponent(storedName)}`, undefined, ownerPeer)).statusCode, 204, 'an owner Peer can delete');
	rejectionFor = () => undefined;
	assert.equal((await callSound('GET', `?file=${encodeURIComponent(storedName)}`)).statusCode, 404, 'and the sound is gone');
} finally {
	if (previousStoreEnv === undefined) delete process.env.DSH_PROFILE_DIR;
	else process.env.DSH_PROFILE_DIR = previousStoreEnv;
	rmSync(storeRoot, { recursive: true, force: true });
}

// Injected async fs: temp names are unique (pid + random), transient Windows
// rename locks are retried, other rename failures are not, and the temp file is
// always cleaned up.
{
	const fakeRoot = mkdtempSync(join(tmpdir(), 'notify-sounds-fs-'));
	const wrapFs = (overrides = {}) => ({
		mkdir: fsp.mkdir,
		open: fsp.open,
		rename: fsp.rename,
		rm: fsp.rm,
		stat: fsp.stat,
		writeFile: fsp.writeFile,
		...overrides,
	});
	try {
		const writtenTemps = [];
		let renameAttempts = 0;
		const retryFs = wrapFs({
			async writeFile(path, ...args) {
				writtenTemps.push(path);
				return fsp.writeFile(path, ...args);
			},
			async rename(from, to) {
				renameAttempts += 1;
				if (renameAttempts <= 2) {
					throw Object.assign(new Error('locked'), { code: renameAttempts === 1 ? 'EPERM' : 'EBUSY' });
				}
				return fsp.rename(from, to);
			},
		});
		const storedRetry = await host.writeSoundFile(makeWav('retry'), { profileDir: fakeRoot, fs: retryFs });
		assert.equal(storedRetry.ok, true, 'a transient EPERM/EBUSY rename is retried until it succeeds');
		assert.equal(renameAttempts, 3, 'two transient failures cost two retries');
		assert.match(
			writtenTemps[0],
			new RegExp(`\\.${process.pid}\\.[0-9a-f]{16}\\.tmp$`),
			'the temp file name contains pid and a random suffix',
		);

		const concurrentTemps = [];
		const concurrentFs = wrapFs({
			async writeFile(path, ...args) {
				concurrentTemps.push(path);
				return fsp.writeFile(path, ...args);
			},
		});
		const [storedOne, storedTwo] = await Promise.all([
			host.writeSoundFile(makeWav('one'), { profileDir: fakeRoot, fs: concurrentFs }),
			host.writeSoundFile(makeWav('two'), { profileDir: fakeRoot, fs: concurrentFs }),
		]);
		assert.equal(storedOne.ok && storedTwo.ok, true, 'both concurrent writes succeed');
		assert.notEqual(concurrentTemps[0], concurrentTemps[1], 'concurrent writes use distinct temp names');
		assert.notEqual(storedOne.file, storedTwo.file, 'different audio produces different stored names');
		const storedFiles = readdirSync(join(fakeRoot, 'notify-sounds', 'sounds'));
		assert.ok(storedFiles.every((name) => !name.endsWith('.tmp')), 'no temp fragment remains after writes');

		let failedRenameAttempts = 0;
		const removedPaths = [];
		const failingFs = wrapFs({
			async rename() {
				failedRenameAttempts += 1;
				throw Object.assign(new Error('denied'), { code: 'EACCES' });
			},
			async rm(path, options) {
				removedPaths.push(path);
				return fsp.rm(path, options);
			},
		});
		const failedWrite = await host.writeSoundFile(makeWav('fails'), { profileDir: fakeRoot, fs: failingFs });
		assert.deepEqual(failedWrite, { ok: false, code: host.SOUND_ERROR_CODES.IO }, 'a non-lock rename failure reports io-error');
		assert.equal(failedRenameAttempts, 1, 'a non-retryable rename error is attempted only once');
		assert.equal(removedPaths.length, 1, 'the temp file is cleaned up in finally');
		assert.match(removedPaths[0], /\.tmp$/, 'the cleanup removes the temporary path');
		assert.ok(
			readdirSync(join(fakeRoot, 'notify-sounds', 'sounds')).every((name) => !name.endsWith('.tmp')),
			'the failed write leaves no temp fragment',
		);

		const rmFails = wrapFs({
			async rm() {
				throw Object.assign(new Error('denied'), { code: 'EACCES' });
			},
		});
		assert.deepEqual(
			await host.deleteSoundFile(storedRetry.file, { profileDir: fakeRoot, fs: rmFails }),
			{ ok: false, code: host.SOUND_ERROR_CODES.IO },
			'delete reports an I/O failure with the stable code',
		);
	} finally {
		rmSync(fakeRoot, { recursive: true, force: true });
	}
}
// --- 0.4 owner-Peer authorization across the other three routes ------------------
// Every route must refuse a non-owner or malformed Peer with 403, and accept
// the owner Peer without falling back to the legacy connection fence.
{
	const previousRejection = rejectionFor;
	rejectionFor = () => undefined;
	const malformedPeers = [
		viewerPeer,
		null,
		{},
		{ principal: null },
		{ principal: {} },
		{ principal: { kind: 'share-viewer' } },
	];
	const fetchBefore = fetchLog.length;
	for (const badPeer of malformedPeers) {
		assert.equal(
			(await call({ method: 'POST', headers: { origin: 'https://example.com' } }, badPeer)).statusCode,
			403,
			'a non-owner or malformed Peer is refused on the focus route',
		);
		assert.equal(
			(await callUpdate({ method: 'GET', url: '/notify-sounds/update/check' }, badPeer)).statusCode,
			403,
			'a non-owner or malformed Peer is refused on the update check route',
		);
		assert.equal(
			(await callGoal({ method: 'GET', url: '/notify-sounds/goal?session=goal-host-active' }, badPeer)).statusCode,
			403,
			'a non-owner or malformed Peer is refused on the goal route',
		);
	}
	assert.equal(fetchLog.length, fetchBefore, 'refused update-check callers never reach a registry');
	rejectionFor = () => 401;
	assert.equal(
		(await call({ method: 'POST', headers: { origin: 'https://example.com' } }, ownerPeer)).statusCode,
		204,
		'an owner Peer proceeds on the focus route despite the legacy fence',
	);
	assert.equal(
		JSON.parse((await callGoal({ method: 'GET', url: '/notify-sounds/goal?session=goal-host-active' }, ownerPeer)).body).phase,
		'active',
		'an owner Peer proceeds on the goal route despite the legacy fence',
	);
	rejectionFor = previousRejection;
}

// 0.2.3 removed `connection.requestRejection` and kept `admit`; every route
// asks whichever the shell has, and reads the status from the same field.
const ownerPeerForAdmission = { principal: { kind: 'owner' } };
assert.equal(host.rejectionOf({ requestRejection: () => 403 }, {}), 403, "pre-0.2.3 shells keep the wrapper they always had");
assert.equal(host.rejectionOf({ requestRejection: () => undefined }, {}), undefined, "the old wrapper may still admit explicitly");
assert.equal(host.rejectionOf({ admit: () => ({ rejection: 401 }) }, {}), 401, "0.2.3: the admission's rejection is the status");
assert.equal(host.rejectionOf({ admit: () => ({ peer: ownerPeerForAdmission }) }, {}), undefined, "an owner Peer admission proceeds");
assert.equal(host.rejectionOf({ admit: () => ({ peer: viewerPeer }) }, {}), 403, "a non-owner peer admission is refused");
assert.equal(host.rejectionOf({ admit: () => ({}) }, {}), 403, "an empty admission object fails closed");
assert.equal(host.rejectionOf({ admit: () => undefined }, {}), 403, "a connection that returns nothing fails closed");
assert.equal(host.rejectionOf({ admit: () => null }, {}), 403, "a null admission fails closed");
assert.equal(host.rejectionOf({ admit: () => ({ peer: null }) }, {}), 403, "a null peer fails closed");
assert.equal(host.rejectionOf({ admit: () => ({ peer: {} }) }, {}), 403, "a malformed peer fails closed");
assert.equal(host.rejectionOf({ admit: () => ({ rejection: undefined }) }, {}), 403, "an undefined rejection fails closed");
assert.equal(host.rejectionOf({ admit: () => ({ rejection: 0 }) }, {}), 403, "an invalid rejection status fails closed");
assert.equal(host.rejectionOf({ admit: () => { throw new Error("boom"); } }, {}), 403, "a trust check that throws fails closed");
assert.equal(host.rejectionOf({}, {}), 403, "a connection with neither call fails closed");

assert.equal(host.admittedRejection({ requestRejection: () => { throw new Error('must not run'); } }, {}, ownerPeer), undefined, "admittedRejection trusts an owner Peer");
for (const badPeer of [null, {}, { principal: null }, { principal: {} }, viewerPeer, []]) {
	assert.equal(host.admittedRejection({ requestRejection: () => 403 }, {}, badPeer), 403, "admittedRejection refuses a non-owner or malformed Peer");
}
assert.equal(host.admittedRejection({ requestRejection: () => 401 }, {}, undefined), 401, "no Peer falls back to the legacy rejection wrapper");
assert.equal(host.admittedRejection({ admit: () => ({ rejection: 403 }) }, {}, undefined), 403, "no Peer falls back to admit rejection");
assert.equal(host.admittedRejection({ admit: () => ({ peer: ownerPeer }) }, {}, undefined), undefined, "no Peer with an owner admission proceeds");
assert.equal(host.admittedRejection({ admit: () => ({}) }, {}, undefined), 403, "no Peer with an ambiguous admission fails closed");

// --- Profile context end-to-end (DSH 0.4 link install) ----------------------------
{
	const linkedProfile = mkdtempSync(join(tmpdir(), 'notify-sounds-linked-'));
	const previousProfileDir = process.env.DSH_PROFILE_DIR;
	const previousProfileName = process.env.DSH_PROFILE;
	delete process.env.DSH_PROFILE_DIR;
	delete process.env.DSH_PROFILE;
	try {
		writeFileSync(join(linkedProfile, 'package.json'), JSON.stringify({ name: 'dsh-profile-linked', private: true, dsh: { profile: { bundles: [] } } }));
		writeFileSync(join(linkedProfile, 'pnpm-lock.yaml'), 'snapshots:\n  dsh-plugin-notify-sounds@link:../plugin: {}\n');
		const before = registeredRoutes.length;
		host.apply(makeCtx({ profileContext: { dir: linkedProfile, name: 'linked' } }));
		const addedRoutes = registeredRoutes.slice(before);
		const linkedSoundRoute = addedRoutes.find((entry) => entry.path === host.SOUND_PATH);
		assert.ok(linkedSoundRoute, 'the sound route registers for a context with profileContext');
		const res = {
			statusCode: undefined,
			headers: {},
			body: undefined,
			setHeader(name, value) {
				this.headers[name] = value;
			},
			end(body) {
				this.body = body;
			},
		};
		const wav = makeWav('linked');
		const req = {
			method: 'POST',
			url: host.SOUND_PATH,
			headers: {},
			async *[Symbol.asyncIterator]() {
				yield wav;
			},
		};
		await linkedSoundRoute.handler(req, res, ownerPeer);
		assert.equal(res.statusCode, 200, 'an upload uses the profileContext directory even with no env/fallback profile');
		const linkedName = JSON.parse(res.body).file;
		assert.ok(existsSync(join(linkedProfile, 'notify-sounds', 'sounds', linkedName)), 'the sound is stored under profileContext.dir');
		const provenance = host.installationProvenance('1.9.9', { profileContext: { dir: linkedProfile, name: 'linked' } });
		assert.equal(provenance.recorded, 'link:../plugin', 'profileContext resolves a link install for provenance');
		assert.equal(provenance.unregistered, false, 'the link install is registered');
		assert.equal(provenance.profile, 'linked', 'the profile name comes from profileContext');
	} finally {
		if (previousProfileDir === undefined) delete process.env.DSH_PROFILE_DIR;
		else process.env.DSH_PROFILE_DIR = previousProfileDir;
		if (previousProfileName === undefined) delete process.env.DSH_PROFILE;
		else process.env.DSH_PROFILE = previousProfileName;
		rmSync(linkedProfile, { recursive: true, force: true });
	}
}

console.log("host test: all assertions passed");
