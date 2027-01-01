/**
 * Smoke test for `dsh-plugin-notify-sounds`.
 *
 * Loads the Client half inside a stubbed Module Loader environment, applies it
 * against mock services and a fake DOM, and asserts the wiring: dictionaries,
 * the session-status watcher (per-session retrigger cooldown, unread-finish
 * title semantics), the Settings section registration, the nav glyph slot
 * (without any DOM surgery), the local controls, the uncontrolled volume
 * slider (drag paints without re-rendering, commits once per gesture), and
 * the Web Audio scheduling (against a recording AudioContext mock).
 *
 * Run: node test/smoke.mjs
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// --- Module Loader stub -------------------------------------------------------
let registration;
// Recording fetch mock: the notification click posts to the Host focus route.
const fetchCalls = [];
const goalPhases = new Map();
const goalUnavailable = new Set();
const delayedGoalHolds = new Map();
let soundMissing = false;
/** Optional override for POST /notify-sounds/taskbar responses in badge tests. */
let taskbarResponder = null;
globalThis.fetch = (input, init) => {
	fetchCalls.push({ input: String(input), init });
	const target = String(input);
	if (target === "/notify-sounds/taskbar" && taskbarResponder !== null) return taskbarResponder(init);
	if (target.startsWith("/notify-sounds/sound")) {
		const method = init?.method ?? "GET";
		if (method === "POST") return Promise.resolve({ ok: true, json: () => Promise.resolve({ file: "a".repeat(64) + ".mp3" }) });
		if (method === "DELETE") return Promise.resolve({ ok: true });
		if (method === "HEAD") return Promise.resolve({ ok: !soundMissing, status: soundMissing ? 404 : 200 });
		// GET: the bytes the page would decode.
		return Promise.resolve({ ok: !soundMissing, status: soundMissing ? 404 : 200, arrayBuffer: () => Promise.resolve(new TextEncoder().encode("good-audio").buffer) });
	}
	if (target.startsWith("/notify-sounds/goal")) {
		const search = target.split("?")[1] ?? "";
		const sessionId = new URLSearchParams(search).get("session");
		const held = delayedGoalHolds.get(sessionId);
		if (held !== undefined) {
			return new Promise((resolve) => {
				held.push((payload) => resolve({ ok: true, json: () => Promise.resolve(payload) }));
			});
		}
		if (goalUnavailable.has(sessionId)) {
			return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({ error: "goal-unavailable" }) });
		}
		const phase = goalPhases.get(sessionId) ?? null;
		return Promise.resolve({ ok: true, json: () => Promise.resolve({ phase }) });
	}
	return Promise.resolve({ ok: true });
};
/** Hold goal-phase reads for one session until the test releases them. */
const holdGoal = (sessionId) => {
	const pending = [];
	delayedGoalHolds.set(sessionId, pending);
	return {
		pending,
		release(payload = { phase: "complete" }) {
			if (delayedGoalHolds.get(sessionId) === pending) delayedGoalHolds.delete(sessionId);
			for (const resolve of pending.splice(0)) resolve(payload);
		},
	};
};
const windowListeners = {};
globalThis.window = {
	__ModuleLoader__: {
		load(reg) {
			registration = reg;
		},
	},
	innerWidth: 1024,
	innerHeight: 768,
	focus() {},
	addEventListener(type, listener) {
		(windowListeners[type] ??= []).push(listener);
	},
	removeEventListener(type, listener) {
		windowListeners[type] = (windowListeners[type] ?? []).filter((entry) => entry !== listener);
	},
};

// Recording AudioContext mock: every scheduled oscillator is captured.
const scheduled = [];
class MockParam {
	constructor() {
		this.events = [];
	}
	setValueAtTime(value, time) {
		this.events.push({ kind: 'set', value, time });
	}
	exponentialRampToValueAtTime(value, time) {
		this.events.push({ kind: 'ramp', value, time });
	}
}
class MockNode {
	connect(node) {
		return node;
	}
	disconnect() {}
}
class MockOscillator extends MockNode {
	constructor() {
		super();
		this.type = 'sine';
		this.frequency = new MockParam();
		scheduled.push(this);
		this.stopped = false;
	}
	start() {}
	stop(...args) {
		// A preset stops itself with the time it ends; only a bare stop() is
		// an interruption, which is what a second preview does.

		this.stopCalls = [...(this.stopCalls ?? []), args.length];
		if (args.length === 0) this.stopped = true;
	}
}
class MockGain extends MockNode {
	constructor() {
		super();
		this.gain = Object.assign(new MockParam(), { value: 0 });
	}
}
/** Decoded-buffer mock: one channel with a controllable peak sample. */
function mockDecodedBuffer(peak = 0.5, duration = 1) {
	return {
		numberOfChannels: 1,
		duration,
		getChannelData: () => new Float32Array([peak, peak / 2, 0]),
	};
}
class MockBufferSource extends MockNode {
	constructor() {
		super();
		scheduled.push(this);
		this.stopped = false;
	}
	start() {}
	stop(...args) {
		// A preset stops itself with the time it ends; only a bare stop() is
		// an interruption, which is what a second preview does.

		this.stopCalls = [...(this.stopCalls ?? []), args.length];
		if (args.length === 0) this.stopped = true;
	}
}
globalThis.window.AudioContext = class {
	constructor() {
		this.state = 'running';
		this.destination = {};
		this.currentTime = 0;
		// Expose the latest instance so tests can suspend/resume it.
		globalThis.window.AudioContext._lastInstance = this;
	}
	resume() {
		this.state = 'running';
		return Promise.resolve();
	}
	createGain() {
		return new MockGain();
	}
	createOscillator() {
		return new MockOscillator();
	}
	createBufferSource() {
		return new MockBufferSource();
	}
	decodeAudioData(bytes) {
		// Decodes only the sentinel payload; anything else is undecodable.
		const raw = String.fromCharCode(...new Uint8Array(bytes));
		if (raw === 'good-audio') return Promise.resolve(mockDecodedBuffer(0.5));
		if (raw === 'long-audio') return Promise.resolve(mockDecodedBuffer(0.5, 20));
		if (raw === 'silent-audio') return Promise.resolve(mockDecodedBuffer(0, 1));
		return Promise.reject(new Error('decode failed'));
	}
};

// --- Fake DOM -----------------------------------------------------------------
function fakeStyle() {
	return {
		setProperty(key, value) {
			this[key] = String(value);
		},
		getPropertyValue(key) {
			return this[key] ?? '';
		},
		removeProperty(key) {
			delete this[key];
		},
	};
}

/** Attribute value as a CSS selector sees it (booleans included). */
function fakeAttr(node, name) {
	if (name === 'class') return node.className || node.getAttribute('class') || null;
	if (name === 'disabled') return node.disabled === true || node.attributes.has('disabled') ? '' : null;
	if (name === 'hidden') return node.hidden === true || node.attributes.has('hidden') ? '' : null;
	if (name === 'id') return node.id || (node.attributes.has('id') ? node.attributes.get('id') : null);
	if (name === 'tabindex') {
		if (node.attributes.has('tabindex')) return node.attributes.get('tabindex');
		return node.tabIndex === undefined ? null : String(node.tabIndex);
	}
	return node.attributes.has(name) ? node.attributes.get(name) : null;
}

function matchesCompound(node, selector) {
	if (node === null || node === undefined || node.nodeType !== 1) return false;
	const text = selector.trim();
	if (text === '') return false;
	let index = 0;
	const tag = /^[a-zA-Z][\w-]*/.exec(text);
	if (tag !== null) {
		if (String(node.tagName).toLowerCase() !== tag[0].toLowerCase()) return false;
		index = tag[0].length;
	}
	while (index < text.length) {
		const ch = text[index];
		if (ch === '#') {
			const match = /^#([\w-]+)/.exec(text.slice(index));
			if (match === null || String(node.id) !== match[1]) return false;
			index += match[0].length;
		} else if (ch === '.') {
			const match = /^\.([\w-]+)/.exec(text.slice(index));
			if (match === null) return false;
			const classes = String(node.className || '').split(/\s+/).filter(Boolean);
			if (!classes.includes(match[1])) return false;
			index += match[0].length;
		} else if (ch === '[') {
			let end = index + 1;
			let quote = null;
			while (end < text.length) {
				const c = text[end];
				if (quote !== null) {
					if (c === quote) quote = null;
				} else if (c === '"' || c === "'") {
					quote = c;
				} else if (c === ']') {
					break;
				}
				end += 1;
			}
			if (end >= text.length) return false;
			const content = text.slice(index + 1, end).trim();
			const eq = content.indexOf('=');
			if (eq === -1) {
				if (fakeAttr(node, content) === null) return false;
			} else {
				const name = content.slice(0, eq).trim();
				let expected = content.slice(eq + 1).trim();
				if ((expected.startsWith('"') && expected.endsWith('"')) || (expected.startsWith("'") && expected.endsWith("'"))) {
					expected = expected.slice(1, -1);
				}
				const actual = fakeAttr(node, name);
				if (actual === null || String(actual) !== expected) return false;
			}
			index = end + 1;
		} else if (text.startsWith(':not(', index)) {
			let depth = 0;
			let end = index + 5;
			for (; end < text.length; end += 1) {
				if (text[end] === '(') depth += 1;
				else if (text[end] === ')') {
					if (depth === 0) break;
					depth -= 1;
				}
			}
			if (end >= text.length) return false;
			const inner = text.slice(index + 5, end);
			if (matchesSelector(node, inner)) return false;
			index = end + 1;
		} else if (text.startsWith(':disabled', index)) {
			if (!(node.disabled === true || node.attributes.has('disabled'))) return false;
			index += 9;
		} else if (text.startsWith(':enabled', index)) {
			if (node.disabled === true || node.attributes.has('disabled')) return false;
			index += 8;
		} else {
			return false;
		}
	}
	return true;
}

function matchesSelector(node, selector) {
	return String(selector).split(',').some((part) => matchesCompound(node, part));
}

/** Minimal element with the DOM surface the controls, focus, and menus use. */
function fakeNode(tag, text = '') {
	const node = {
		nodeType: 1,
		tagName: String(tag).toUpperCase(),
		textContent: text,
		children: [],
		attributes: new Map(),
		dataset: {},
		style: fakeStyle(),
		parentNode: null,
		disabled: false,
		hidden: false,
		value: '',
		checked: false,
		id: '',
		className: '',
		role: '',
		tabIndex: undefined,
		_element: null,
		scrollIntoViewCalls: [],
		setAttribute(key, value) {
			const stringValue = String(value);
			this.attributes.set(key, stringValue);
			if (key === 'id') this.id = stringValue;
			else if (key === 'class') this.className = stringValue;
			else if (key === 'role') this.role = stringValue;
			else if (key === 'tabindex') this.tabIndex = Number(stringValue);
			else if (key === 'disabled') this.disabled = true;
			else if (key === 'hidden') this.hidden = true;
			if (key.startsWith('data-')) {
				const camel = key.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
				this.dataset[camel] = stringValue;
			}
		},
		removeAttribute(key) {
			this.attributes.delete(key);
			if (key === 'id') this.id = '';
			else if (key === 'class') this.className = '';
			else if (key === 'role') this.role = '';
			else if (key === 'tabindex') this.tabIndex = undefined;
			else if (key === 'disabled') this.disabled = false;
			else if (key === 'hidden') this.hidden = false;
			if (key.startsWith('data-')) {
				const camel = key.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
				delete this.dataset[camel];
			}
		},
		getAttribute(key) {
			return this.attributes.has(key) ? this.attributes.get(key) : null;
		},
		hasAttribute(key) {
			return this.attributes.has(key);
		},
		appendChild(child) {
			child.parentNode = this;
			this.children.push(child);
			return child;
		},
		removeChild(child) {
			const index = this.children.indexOf(child);
			if (index !== -1) this.children.splice(index, 1);
			if (child.parentNode === this) child.parentNode = null;
			return child;
		},
		remove() {
			if (this.parentNode !== null && this.parentNode !== undefined) this.parentNode.removeChild(this);
		},
		replaceChild(next, previous) {
			const index = this.children.indexOf(previous);
			if (index !== -1) {
				next.parentNode = this;
				previous.parentNode = null;
				this.children[index] = next;
			}
		},
		contains(candidate) {
			if (candidate === this) return true;
			return this.children.some((child) => typeof child?.contains === 'function' && child.contains(candidate));
		},
		matches(selector) {
			return matchesSelector(this, selector);
		},
		closest(selector) {
			let current = this;
			while (current !== null && current !== undefined) {
				if (current.nodeType === 1 && matchesSelector(current, selector)) return current;
				current = current.parentNode;
			}
			return null;
		},
		querySelectorAll(selector) {
			const found = [];
			const walk = (current) => {
				for (const child of current.children) {
					if (matchesSelector(child, selector)) found.push(child);
					walk(child);
				}
			};
			walk(this);
			return found;
		},
		querySelector(selector) {
			return this.querySelectorAll(selector)[0] ?? null;
		},
		focus() {
			if (this.disabled === true) return;
			const previous = globalThis.document?.activeElement;
			if (previous !== null && previous !== undefined && previous !== this && typeof previous.blur === 'function') previous.blur();
			if (globalThis.document !== undefined) globalThis.document.activeElement = this;
			const props = this._element?.props;
			if (typeof props?.onFocus === 'function') {
				props.onFocus({ currentTarget: this, target: this, preventDefault() {}, stopPropagation() {} });
			}
		},
		blur() {
			if (globalThis.document?.activeElement === this) globalThis.document.activeElement = null;
			const props = this._element?.props;
			if (typeof props?.onBlur === 'function') {
				props.onBlur({ currentTarget: this, target: this, preventDefault() {}, stopPropagation() {} });
			}
		},
		click() {
			if (this.disabled === true) return;
			const props = this._element?.props;
			if (typeof props?.onClick === 'function') {
				props.onClick({ currentTarget: this, target: this, preventDefault() {}, stopPropagation() {} });
			}
		},
		getBoundingClientRect() {
			if (this._rect !== undefined) return { ...this._rect };
			return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
		},
		scrollIntoView(options) {
			this.scrollIntoViewCalls.push(options);
		},
		addEventListener(type, listener) {
			(this._listeners ??= new Map());
			const list = this._listeners.get(type) ?? [];
			list.push(listener);
			this._listeners.set(type, list);
		},
		removeEventListener(type, listener) {
			const list = this._listeners?.get(type);
			if (list === undefined) return;
			this._listeners.set(type, list.filter((entry) => entry !== listener));
		},
	};
	return node;
}

/** One settings panel with the nav cells the shell would render. */
function makePanel() {
	const panel = fakeNode('DIV');
	const nav = fakeNode('DIV');
	panel.appendChild(nav);
	const cells = [];
	for (const [id, label] of [['general', '通用设置'], ['notify-sounds', '提示音'], ['models', '模型']]) {
		const cell = fakeNode('BUTTON');
		const icon = fakeNode('svg');
		icon.setAttribute('class', 'wCInkW_navIcon');
		const labelSpan = fakeNode('SPAN', label);
		cell.appendChild(icon);
		cell.appendChild(labelSpan);
		nav.appendChild(cell);
		cells.push({ id, cell, icon, labelSpan });
	}
	return { panel, cells };
}

const observers = [];
class FakeMutationObserver {
	constructor(callback) {
		this.callback = callback;
		this.disconnected = false;
		observers.push(this);
	}
	observe(target, options) {
		this.target = target;
		this.options = options;
	}
	disconnect() {
		this.disconnected = true;
	}
	trigger() {
		if (!this.disconnected) this.callback();
	}
}
globalThis.MutationObserver = FakeMutationObserver;

// Timer capture: the repeat reminder's checker (15s) is invoked manually;
// every interval is kept so the leader heartbeat can be inspected too.
let renotifyChecker = null;
const intervals = new Map();
let nextIntervalId = 1;
globalThis.setInterval = (fn, ms) => {
	const id = nextIntervalId++;
	intervals.set(id, { fn, ms });
	if (ms === 15_000) renotifyChecker = fn;
	return id;
};
globalThis.clearInterval = (id) => {
	const entry = intervals.get(id);
	if (entry === undefined) return;
	intervals.delete(id);
	if (entry.fn === renotifyChecker) renotifyChecker = null;
};

// Timer capture, the other half: the update check reschedules itself 30 seconds
// and then a DAY out, and no test can wait for that. Delays of ten seconds or
// more are recorded instead of scheduled. The threshold sits well above
// everything else in play — the tests await with 30ms and 2100ms waits, and a
// synthesized sound's tail is under a second (the longest preset is 0.88s) — and
// below the plugin's own 30-second first check, so nothing real is ever
// swallowed and the captured first entry is always that check.
const longTimers = [];
const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
globalThis.setTimeout = (fn, ms, ...rest) => {
	if (typeof ms === 'number' && ms >= 10_000) {
		const entry = { fn, ms, cleared: false };
		longTimers.push(entry);
		return { unref() {}, __longTimer: entry };
	}
	return realSetTimeout(fn, ms, ...rest);
};
globalThis.clearTimeout = (handle) => {
	if (handle !== null && typeof handle === 'object' && handle.__longTimer !== undefined) {
		handle.__longTimer.cleared = true;
		return;
	}
	realClearTimeout(handle);
};

// Notification API stub with a mutable permission.
const notifications = [];
globalThis.Notification = class {
	static permission = 'granted';
	constructor(title, options) {
		this.title = title;
		this.options = options;
		notifications.push(this);
	}
	close() {
		this.closed = true;
	}
	static requestPermission() {
		return Promise.resolve(Notification.permission);
	}
};

let currentPanel = null;
let rendererStyleNode = null;
const documentListeners = {};
// A real <title> element: observeTitle() finds it through querySelector, so
// the title observer is genuinely attached while an alert is wanted. (A page
// without one is the edge the observeTitle fix covers: the observer must not
// be created until the element exists.)
/** Whether the mocked page currently holds focus; the window-focus cases flip it. */
let focusState = true;
const titleElement = fakeNode('TITLE');
globalThis.document = {
	body: fakeNode('BODY'),
	head: fakeNode('HEAD'),
	activeElement: null,
	visibilityState: 'visible',
	hasFocus() { return focusState; },
	title: '',
	addEventListener(type, listener) {
		(documentListeners[type] ??= []).push(listener);
	},
	removeEventListener(type, listener) {
		documentListeners[type] = (documentListeners[type] ?? []).filter((entry) => entry !== listener);
	},
	querySelector(selector) {
		if (selector === '[data-shortcut-modal="settings"]') return currentPanel;
		if (selector === 'title') return titleElement;
		if (selector === 'style[data-plugin="dsh-plugin-notify-sounds"][data-path="lib/client.css"]') return rendererStyleNode;
		return null;
	},
	querySelectorAll() {
		return [];
	},
	createElement(tag) {
		return fakeNode(tag.toUpperCase());
	},
	createElementNS(ns, tag) {
		const node = fakeNode(tag);
		node.namespaceURI = ns;
		return node;
	},
};
/** Dispatch one document event to its registered listeners. */
const dispatchDocumentEvent = (type, event = {}) => {
	const payload = {
		type,
		target: null,
		defaultPrevented: false,
		preventDefault() { this.defaultPrevented = true; },
		stopPropagation() {},
		...event,
	};
	for (const listener of [...(documentListeners[type] ?? [])]) listener(payload);
	return payload;
};
/** Dispatch one window event to its registered listeners. */
const dispatchWindowEvent = (type, event = {}) => {
	const payload = {
		type,
		target: null,
		defaultPrevented: false,
		preventDefault() { this.defaultPrevented = true; },
		stopPropagation() {},
		...event,
	};
	for (const listener of [...(windowListeners[type] ?? [])]) listener(payload);
	return payload;
};
/** Fire every live title observer, as a `<title>` mutation would. */
const dispatchTitleMutation = () => {
	for (const observer of observers) observer.trigger();
};

// --- Load the Client half -----------------------------------------------------
// Node ships a `localStorage` global that warns loudly unless it was given a
// store file. This page has none, which is the case the plugin falls back for,
// so say so explicitly — it keeps the warning out of the report, and shadowing
// the accessor is the only way to ask without triggering it.
Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true, writable: true });
eval(readFileSync(join(root, 'lib/client.js'), 'utf8'));
assert.equal(registration.id, 'dsh-plugin-notify-sounds', 'registers under its package id');

/** Effects queued during a render pass, flushed once refs are attached (as React does after commit). */
const pendingEffects = [];
const flushEffects = () => {
	while (pendingEffects.length > 0) {
		const effect = pendingEffects.shift();
		effect();
	}
};

/** Depth-first element visitor over a rendered tree. */
const walkElements = (node, visit) => {
	if (Array.isArray(node)) {
		for (const child of node) walkElements(child, visit);
		return;
	}
	if (typeof node !== 'object' || node === null) return;
	if (typeof node.type === 'string') visit(node);
	walkElements(node.rendered ?? node.children, visit);
};

// --- Lightweight hooks runtime -------------------------------------------------
// Enough React for the plugin's local controls: per-instance hook slots,
// dependency-checked effects with cleanup, real useState setters that re-render
// a mounted tree, useId, forwardRef, and host nodes attached to refs. Static
// `renderTree` calls get fresh instances; `mountTree` keeps instances and DOM
// hosts across state updates so focus and event listeners behave like React.
let activeHookContext = null;
let reactIdCounter = 0;

const componentName = (type) => (typeof type === 'function' ? (type.name || 'Component') : String(type));

const childPath = (base, child, index) => {
	const key = child !== null && typeof child === 'object' ? child.props?.key : undefined;
	const identity = key !== undefined && key !== null ? String(key) : String(index);
	const type = child !== null && typeof child === 'object' ? componentName(child.type) : 'text';
	return `${base}/${identity}:${type}`;
};

const getInstance = (session, path) => {
	let instance = session.instances.get(path);
	if (instance === undefined) {
		instance = { path, hooks: [] };
		session.instances.set(path, instance);
	}
	session.seen.add(path);
	return instance;
};

const hookRecord = (kind, create) => {
	const context = activeHookContext;
	if (context === null) throw new Error(`hook ${kind} called outside a rendered component`);
	const index = context.hookIndex++;
	const hooks = context.instance.hooks;
	let record = hooks[index];
	if (record === undefined) {
		record = { kind, ...create() };
		hooks[index] = record;
	}
	return record;
};

const depsChanged = (record, deps) => {
	if (record.initialized !== true) return true;
	if (deps === undefined || record.deps === undefined) return true;
	if (deps.length !== record.deps.length) return true;
	return deps.some((value, index) => !Object.is(value, record.deps[index]));
};

const cleanupInstance = (instance) => {
	for (const record of instance.hooks) {
		if (record.kind !== 'effect') continue;
		record.pending = null;
		if (typeof record.cleanup === 'function') {
			try {
				record.cleanup();
			} catch {}
			record.cleanup = undefined;
		}
	}
};

const collectHostNodes = (value, out = []) => {
	if (Array.isArray(value)) {
		for (const child of value) collectHostNodes(child, out);
		return out;
	}
	if (value === null || typeof value !== 'object') return out;
	if (typeof value.type === 'string') {
		if (value.host !== undefined && value.host !== null) out.push(value.host);
		return out;
	}
	if (typeof value.type === 'function') collectHostNodes(value.rendered, out);
	return out;
};

const collectText = (value) => {
	if (typeof value === 'string') return value;
	if (typeof value === 'number') return String(value);
	if (Array.isArray(value)) return value.map(collectText).join('');
	if (value === null || typeof value !== 'object') return '';
	if (typeof value.type === 'string') return collectText(value.children);
	if (typeof value.type === 'function') return collectText(value.rendered);
	return '';
};

const syncHost = (host, node, isNew) => {
	const props = node.props ?? {};
	const tag = host.tagName;
	// Render host children first (already rendered by renderNode).
	const childHosts = collectHostNodes(node.children);
	host.children = childHosts;
	for (const child of childHosts) child.parentNode = host;
	const text = collectText(node.children);
	if (isNew || text !== '' || host._lastText !== '') {
		if (host.textContent !== text) host.textContent = text;
	}
	host._lastText = text;
	host._element = node;
	const nextAttrs = new Set();
	for (const [key, value] of Object.entries(props)) {
		if (key === 'children' || key === 'ref' || key === 'key' || key === 'style' || key === 'dangerouslySetInnerHTML') continue;
		if (key.startsWith('on')) continue;
		if (key === 'defaultValue') {
			if (tag === 'INPUT' && isNew) host.value = value === undefined ? '' : String(value);
			continue;
		}
		if (key === 'value') {
			if (tag === 'INPUT' && value !== undefined && value !== null) host.value = String(value);
			continue;
		}
		if (key === 'checked') {
			if (isNew || value !== undefined) host.checked = value === true;
			continue;
		}
		if (key === 'disabled' || key === 'hidden') {
			const on = value === true;
			host[key] = on;
			if (on) {
				host.setAttribute(key, '');
				nextAttrs.add(key);
			}
			continue;
		}
		if (key === 'className' || key === 'class') {
			const className = value === undefined || value === null ? '' : String(value);
			host.className = className;
			if (className === '') continue;
			host.setAttribute('class', className);
			nextAttrs.add('class');
			continue;
		}
		if (key === 'htmlFor') {
			if (value !== undefined && value !== null) {
				host.setAttribute('for', String(value));
				nextAttrs.add('for');
			}
			continue;
		}
		if (key === 'tabIndex') {
			if (value !== undefined && value !== null) {
				host.tabIndex = Number(value);
				host.setAttribute('tabindex', String(value));
				nextAttrs.add('tabindex');
			}
			continue;
		}
		if (key === 'id' || key === 'role' || key === 'title' || key === 'type' || key === 'placeholder' || key === 'min' || key === 'max' || key === 'step' || key === 'accept') {
			if (value === undefined || value === null) continue;
			const attrName = key.toLowerCase();
			const stringValue = String(value);
			if (key === 'id') host.id = stringValue;
			else if (key === 'role') host.role = stringValue;
			else host[key] = stringValue;
			host.setAttribute(attrName, stringValue);
			nextAttrs.add(attrName);
			continue;
		}
		if (key.startsWith('aria-') || key.startsWith('data-')) {
			if (value === undefined || value === null) continue;
			const stringValue = String(value);
			host.setAttribute(key, stringValue);
			nextAttrs.add(key);
			continue;
		}
	}
	// Remove attributes that disappeared on a re-render.
	for (const old of [...(host._syncedAttrs ?? [])]) {
		if (!nextAttrs.has(old)) host.removeAttribute(old);
	}
	host._syncedAttrs = nextAttrs;
	// Inline style object (custom properties included).
	const styleProps = props.style;
	if (styleProps !== null && typeof styleProps === 'object') {
		const nextStyleKeys = new Set();
		for (const [key, value] of Object.entries(styleProps)) {
			if (value === undefined || value === null) continue;
			host.style.setProperty(key, String(value));
			nextStyleKeys.add(key);
		}
		for (const old of [...(host._styleKeys ?? [])]) {
			if (!nextStyleKeys.has(old)) host.style.removeProperty(old);
		}
		host._styleKeys = nextStyleKeys;
	}
	// Refs attach to the real fake DOM node, not a detached stand-in.
	const ref = props.ref;
	if (ref !== undefined && ref !== null) {
		if (typeof ref === 'object') ref.current = host;
		else if (typeof ref === 'function') ref(host);
	}
};

const renderNode = (node, path, session) => {
	if (Array.isArray(node)) {
		return node.map((child, index) => renderNode(child, childPath(path, child, index), session));
	}
	if (node === null || node === undefined || typeof node !== 'object') return node;
	if (typeof node.type === 'function') {
		const instance = getInstance(session, path);
		const previous = activeHookContext;
		activeHookContext = { session, instance, hookIndex: 0, path };
		let output;
		try {
			output = node.type(node.props);
		} finally {
			activeHookContext = previous;
		}
		node.rendered = renderNode(output, `${path}/out`, session);
		return node;
	}
	if (typeof node.type === 'string') {
		const tagName = String(node.type).toUpperCase();
		let host = session.hostCache.get(path);
		const isNew = host === undefined || host.tagName !== tagName;
		if (isNew) {
			host = fakeNode(tagName);
			session.hostCache.set(path, host);
		}
		node.host = host;
		node.children = renderNode(node.children, `${path}/c`, session);
		syncHost(host, node, isNew);
		return node;
	}
	return node;
};

const createSession = (options = {}) => ({
	instances: new Map(),
	hostCache: new Map(),
	seen: new Set(),
	scheduleRerender: options.scheduleRerender ?? (() => {}),
});

/** One-pass renderer used by static assertions; fresh state each call. */
const renderTree = (node) => {
	const session = createSession();
	return renderNode(node, 'root', session);
};

/** Render a component element and return the host node it produced. */
const renderComponent = (Component, props) => {
	const wrapper = renderTree(ReactStub.createElement(Component, props));
	return wrapper.rendered ?? wrapper;
};

/** Stateful mount for interaction tests: setState re-renders the same tree and DOM hosts. */
const mountTree = (renderRoot) => {
	const session = createSession();
	let tree;
	let rendering = false;
	let pendingRerender = false;
	let unmounted = false;
	const rerender = () => {
		if (unmounted) return;
		if (rendering) {
			pendingRerender = true;
			return;
		}
		rendering = true;
		try {
			do {
				pendingRerender = false;
				session.seen = new Set();
				const root = renderRoot();
				tree = renderNode(root, 'root', session);
				for (const [path, instance] of [...session.instances]) {
					if (session.seen.has(path)) continue;
					cleanupInstance(instance);
					session.instances.delete(path);
				}
			} while (pendingRerender);
		} finally {
			rendering = false;
		}
	};
	session.scheduleRerender = () => {
		if (unmounted) return;
		rerender();
	};
	rerender();
	return {
		get tree() { return tree; },
		rerender,
		flush: flushEffects,
		unmount() {
			unmounted = true;
			for (const instance of session.instances.values()) cleanupInstance(instance);
			session.instances.clear();
		},
	};
};

const ReactStub = {
	createElement(type, props, ...children) {
		const nextProps = { ...(props ?? {}) };
		if (children.length === 1) nextProps.children = children[0];
		else if (children.length > 1) nextProps.children = children;
		return { type, props: nextProps, children };
	},
	forwardRef(render) {
		return function ForwardRef(props) {
			const { ref, ...rest } = props ?? {};
			return render(rest, ref);
		};
	},
	createPortal(node) {
		return node;
	},
	useCallback(fn, deps) {
		const record = hookRecord('callback', () => ({ value: fn, deps: undefined, initialized: false }));
		if (deps === undefined || depsChanged(record, deps)) {
			record.value = fn;
			record.deps = deps;
			record.initialized = true;
		}
		return record.value;
	},
	useEffect(fn, deps) {
		const record = hookRecord('effect', () => ({
			initialized: false,
			deps: undefined,
			pending: null,
			cleanup: undefined,
			queued: false,
			runner: null,
		}));
		if (depsChanged(record, deps)) {
			record.initialized = true;
			record.deps = deps;
			record.pending = fn;
			if (!record.queued) {
				record.queued = true;
				record.runner = () => {
					record.queued = false;
					if (record.pending === null) return;
					const effect = record.pending;
					record.pending = null;
					if (typeof record.cleanup === 'function') {
						try {
							record.cleanup();
						} catch {}
						record.cleanup = undefined;
					}
					const cleanup = effect();
					record.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
				};
				pendingEffects.push(record.runner);
			}
		}
		return undefined;
	},
	useLayoutEffect(fn, deps) {
		return ReactStub.useEffect(fn, deps);
	},
	useId() {
		const record = hookRecord('id', () => ({ value: `:r${++reactIdCounter}:` }));
		return record.value;
	},
	useRef(value) {
		const record = hookRecord('ref', () => ({ value: { current: value } }));
		return record.value;
	},
	useState(initial) {
		const session = activeHookContext?.session;
		const record = hookRecord('state', () => {
			const created = { value: typeof initial === 'function' ? initial() : initial, set: null };
			created.set = (next) => {
				const value = typeof next === 'function' ? next(record.value) : next;
				if (Object.is(value, record.value)) return;
				record.value = value;
				session?.scheduleRerender();
			};
			return created;
		});
		return [record.value, record.set];
	},
};
const exports = registration.factory((specifier) => {
	if (specifier === 'react') return ReactStub;
	throw new Error('unexpected require: ' + specifier);
});

assert.equal(typeof exports.apply, 'function', 'exports apply');
assert.deepEqual(exports.inject, ['uiSession', 'sessions', 'configForms', 'slots', 'locale'], 'declares its services');

// --- Mock services ------------------------------------------------------------
const localeRegistrations = [];
let localeListeners = [];
let activeLocale = 'zh';
let statusListeners = [];
let statusSnapshot = new Map();
/** Session list rows, filled per test: `origin`/`parentId` classify sub-agents. */
const sessionRowsById = {};
const slotInjections = [];
const slotRegistrations = [];
const formWrites = [];
const effects = [];

/** Fresh preference object every test resets from. */
const baseValue = () => ({
	enabled: true,
	volume: 60,
	volumeRev: 1,
	decisionSound: 'bell',
	questionSound: 'chime',
	completionSound: 'ding',
	subagentAlerts: false,
	updateAutoCheck: true,
	onlyWhenHidden: false,
	customSound: '',
	customSoundName: '',
	systemNotify: false,
	titleFlash: false,
	taskbarBadge: false,
	taskbarBadgeShowCount: false,
	taskbarBadgeSize: 'medium',
	renotify: false,
	renotifyMinutes: 5,
	quietHours: false,
	quietStart: '22:00',
	quietEnd: '08:00',
	goalFinalOnly: false,
});

const formListeners = new Set();
const notifyForm = () => {
	for (const listener of [...formListeners]) listener();
};
const form = {
	value: baseValue(),
	getSnapshot() {
		return { status: 'ready', value: form.value, writable: true };
	},
	subscribe(listener) {
		formListeners.add(listener);
		return () => formListeners.delete(listener);
	},
	set(field, value) {
		formWrites.push({ field, value });
		form.value = { ...form.value, [field]: value };
		notifyForm();
		return Promise.resolve(true);
	},
};

const ctx = {
	effect(fn) {
		const dispose = fn();
		// Cordis only accepts a disposer, a promise of one, or an iterable of
		// them. `ctx.inject` deliberately returns a thenable Fiber instead, so
		// an effect body that returns it has to fail here — exactly what the
		// 0.2.3 watcher used to do.
		assert.equal(typeof dispose, 'function', 'an effect body returns a disposer');
		effects.push(dispose);
		return dispose;
	},
	locale: {
		register(ns, dicts) {
			localeRegistrations.push({ ns, dicts });
			return () => {};
		},
		bind(ns) {
			// Resolve from the dictionary the plugin actually registered, so a
			// test asserting on visible text is checking the real copy — and
			// interpolate `{name}` exactly the way the real resolver does
			// (`template.replace(/\{(\w+)\}/g, ...)`), so a composed message is
			// asserted in its composed form rather than as a raw template.
			return (key, params) => {
				if (key === 'nav') return '提示音';
				const registered = localeRegistrations.filter((entry) => entry.ns === ns).at(-1);
				const template = registered?.dicts?.[activeLocale]?.[key] ?? key;
				if (params === undefined) return template;
				return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
			};
		},
		subscribe(listener) {
			localeListeners.push(listener);
			return () => {
				localeListeners = localeListeners.filter((entry) => entry !== listener);
			};
		},
	},
	configForms: {
		get(ns) {
			assert.equal(ns, 'notify-sounds', 'form namespace is the entry id');
			return form;
		},
		whileServed(namespaces, register) {
			assert.deepEqual(namespaces, ['notify-sounds']);
			const off = register();
			return () => {
				off?.();
			};
		},
	},
	uiSession: {
		sessionStatus: {
			getSnapshot: () => statusSnapshot,
			subscribe(listener) {
				statusListeners.push(listener);
				return () => {
					statusListeners = statusListeners.filter((entry) => entry !== listener);
				};
			},
		},
	},
	// Session list rows carry the classification the status facts lack: a
	// sub-agent child is `origin: 'subagent'` / `parentId`, exactly what the
	// sidebar uses to keep sub-agents out of the ordinary list.
	sessions: {
		list: {
			getSnapshot: () => ({ byId: sessionRowsById }),
		},
		get: (sessionId) => ({
			projections: { faceOf: (key) => (key === 'goal' ? goalFace(sessionId) : undefined) },
		}),
	},
	slots: {
		inject(key, callback) {
			slotInjections.push(key);
			const dispose = callback();
			return typeof dispose === 'function' ? dispose : () => {};
		},
		register(options, component) {
			slotRegistrations.push({ options, component });
			return () => {};
		},
	},
};

// The settings panel is open when the plugin applies, so the glyph swap runs
// during apply through the initial sync.
const openPanel = makePanel();
currentPanel = openPanel.panel;
// Migration runs as soon as the namespace is served, and it has TWO older
// shapes to fold into the library: 1.9.0-early's per-trigger file, and the
// pre-1.9.0 inline payload. This fixture carries both, so it also pins the
// part that used to leave 400KB behind: a payload is adopted even when the
// library already holds a clip.
formWrites.length = 0;
form.value = {
	...baseValue(),
	volume: 80,
	volumeRev: 0,
	decisionSound: 'custom',
	customDecisionFile: 'b'.repeat(64) + '.mp3',
	customDecisionName: 'decision.mp3',
	completionSound: 'custom',
	customSound: btoa('good-audio'),
	customSoundName: 'old.mp3',
};
const legacyUploads = fetchCalls.length;
exports.apply(ctx);

await new Promise((resolve) => {
	setTimeout(resolve, 0);
});
assert.equal(
	fetchCalls.slice(legacyUploads).filter((call) => String(call.input).startsWith('/notify-sounds/sound') && call.init?.method === 'POST').length,
	1,
	'only the inline payload is uploaded; the per-trigger file is already stored',
);
const fieldWrites = (field) => formWrites.filter((write) => write.field === field).map((write) => write.value);
assert.deepEqual(fieldWrites('custom1File'), ['b'.repeat(64) + '.mp3'], 'the per-trigger file takes the first slot');
assert.equal(fieldWrites('custom1Name')[0], 'decision.mp3', 'under the name it had');
assert.deepEqual(fieldWrites('custom2File'), ['a'.repeat(64) + '.mp3'], 'the inline payload takes the next free slot rather than staying inline');
assert.equal(fieldWrites('custom2Name')[0], 'old.mp3', 'named after the old display name');
assert.ok(formWrites.some((write) => write.field === 'decisionSound' && write.value === 'custom1'), 'the trigger that used the per-trigger file points at its slot');
assert.ok(formWrites.some((write) => write.field === 'completionSound' && write.value === 'custom2'), 'the trigger that used the inline payload points at its slot');
assert.deepEqual(fieldWrites('customDecisionFile'), [''], 'the old per-trigger reference is cleared once its slot is written');
assert.deepEqual(fieldWrites('customSound'), [''], 'the inline payload is cleared only after the store accepted it');
assert.deepEqual(fieldWrites('volumeRev'), [1], 'the loudness scale is marked as migrated');
assert.deepEqual(fieldWrites('volume'), [40], 'and the stored volume is halved, so the new scale only lands a few dB louder');
form.value = baseValue();

// --- Assertions: registration -------------------------------------------------
assert.equal(localeRegistrations.length, 1, 'one dictionary registration');
assert.equal(localeRegistrations[0].ns, 'notify-sounds');
assert.deepEqual(Object.keys(localeRegistrations[0].dicts), ['zh', 'en']);
const zhKeys = Object.keys(localeRegistrations[0].dicts.zh).sort();
const enKeys = Object.keys(localeRegistrations[0].dicts.en).sort();
assert.deepEqual(zhKeys, enKeys, 'zh and en key sets match');

assert.deepEqual(slotInjections, ['settings.section', 'settings.section.icon', 'plugins.bundle.settings'], 'injects the settings section, its nav glyph, and the plugin-page settings slot');

// 0.2.2 renders a section's glyph from the `settings.section.icon` slot, and
// only for a matching id — a mismatch silently shows the default gear.
const icon = slotRegistrations.find((entry) => entry.options.name === 'settings.section.icon');
assert.ok(icon !== undefined, 'the nav glyph is registered into the shell slot');
assert.equal(icon.options.id, 'notify-sounds', 'the glyph id matches the section id');
assert.equal(typeof icon.component, 'function', 'the glyph is a component');

assert.equal(slotRegistrations.length, 3, 'a section, a glyph, and the plugin-page settings entry are registered');
const section = slotRegistrations[0];
assert.equal(section.options.id, 'notify-sounds');
assert.equal(section.options.order, 5);
assert.equal(section.options.name, 'settings.section');
assert.equal(typeof section.options.label, 'function');
assert.equal(section.options.label(), '提示音', 'the nav label resolves through the locale seat');
assert.equal(typeof section.component, 'function');

const injected = section.options.inject();
assert.deepEqual(Object.keys(injected.hooks), ['config'], 'one hook source: config');
assert.equal(typeof injected.setField, 'function');
assert.equal(typeof injected.preview, 'function');

// 0.4's plugin page Settings tab renders `plugins.bundle.settings` entries;
// our entry must render the same section for this bundle and nothing else.
const bundleSettings = slotRegistrations.find((entry) => entry.options.name === 'plugins.bundle.settings');
assert.ok(bundleSettings !== undefined, 'the plugin-page settings entry is registered');
assert.equal(bundleSettings.options.locale, 'notify-sounds', 'it binds the same locale namespace');
assert.deepEqual(Object.keys(bundleSettings.options.inject().hooks), ['config'], 'it shares the section inject face');
assert.equal(bundleSettings.component({ subject: { kind: 'bundle', pkg: { name: 'other-plugin' } }, ...injected, t: (key) => key }), null, 'other bundle pages render nothing');
assert.equal(bundleSettings.component({ subject: { kind: 'row', pkg: { name: 'dsh-plugin-notify-sounds' } }, ...injected, t: (key) => key }), null, 'non-bundle subjects render nothing');
const ownBundleSettings = bundleSettings.component({ subject: { kind: 'bundle', pkg: { name: 'dsh-plugin-notify-sounds' } }, ...injected, t: (key) => key });
assert.equal(ownBundleSettings?.type, section.component, 'this plugin bundle renders the settings section');
assert.equal(ownBundleSettings?.props?.embedded, true, 'the plugin-page settings tab suppresses the repeated heading');

// Styles are exposed through the module registration's `meta` descriptors for
// the renderer's DocumentStyles; the factory no longer touches document.head.
assert.equal(typeof registration.meta, 'function', 'registration carries lazy metadata');
const meta = registration.meta();
const stylesheetEntries = Object.entries(meta.stylesheets ?? {});
assert.equal(stylesheetEntries.length, 1, 'one stylesheet descriptor registered');
assert.equal(typeof stylesheetEntries[0][1].text, 'function', 'the descriptor produces its text lazily');
const moduleCss = stylesheetEntries[0][1].text({ asset: (reference) => reference });
assert.ok(moduleCss.includes('gap:12px'), 'section gap present');
assert.ok(moduleCss.includes('--dsh-notify-sounds-fill'), 'slider fill custom property present');
assert.ok(moduleCss.includes('.dsh-notify-sounds-menuList[hidden]{display:none}'), 'closed picker lists stay hidden despite display:flex');
assert.ok(moduleCss.includes('--dsw-menu-surface-fill') && moduleCss.includes('backdrop-filter'), 'menu uses the shared translucent surface tokens');
assert.ok(moduleCss.includes('--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2)'), 'menu rebinds scrollbar thumb to the elevated l2 token');
assert.ok(moduleCss.includes(".dsh-notify-sounds-segmentedTab[aria-checked='true']"), 'segmented radio selected styling follows aria-checked');
assert.ok(!moduleCss.includes("[aria-selected='true']"), 'no stale tablist selector remains');
assert.ok(moduleCss.includes('.dsh-notify-sounds-button-primary{background:var(--dsw-alias-button-primary-fill)'), 'primary button styling is present');
assert.ok(moduleCss.includes('.dsh-notify-sounds-button-toolbar{background:var(--dsw-alias-button-tool-bar-fill)'), 'toolbar button styling is present');
assert.ok(moduleCss.includes('.dsh-notify-sounds-button-ghost:hover:not(:disabled)'), 'ghost button hover styling is present');
assert.ok(moduleCss.includes('max-height:calc(100dvh - 24px)') && !moduleCss.includes('max-height:min(360px'), 'menu height is viewport-based, not capped at 360px');
assert.equal(document.head.children.length, 0, 'the factory installs no style tag itself');

// Older shells ignore registration `meta`, so a mounted section lends them a
// shared fallback style; when the renderer already installed its own style
// element, no DOM style is created.
const fallbackSectionProps = {
	useConfig: (selector) => selector(form.getSnapshot()),
	setField: injected.setField,
	preview: injected.preview,
	previewSound: injected.previewSound,
	previewLegacy: injected.previewLegacy,
	onAddSound: injected.onAddSound,
	onRemoveSound: injected.onRemoveSound,
	t: (key) => key,
};
{
	const legacyApp = mountTree(() => ReactStub.createElement(section.component, fallbackSectionProps));
	legacyApp.flush();
	const fallback = document.head.children.find((node) => node.getAttribute('data-plugin-css') === 'dsh-plugin-notify-sounds');
	assert.ok(fallback, 'a shell without renderer module styles gets the fallback stylesheet');
	assert.equal(fallback.textContent, moduleCss, 'the fallback carries the exact module stylesheet text');
	legacyApp.unmount();
	assert.equal(
		document.head.children.some((node) => node.getAttribute('data-plugin-css') === 'dsh-plugin-notify-sounds'),
		false,
		'unmounting the last section removes the fallback stylesheet',
	);

	rendererStyleNode = fakeNode('STYLE');
	const before = document.head.children.length;
	const modernApp = mountTree(() => ReactStub.createElement(section.component, fallbackSectionProps));
	modernApp.flush();
	assert.equal(document.head.children.length, before, 'a shell that installs meta.stylesheets receives no extra style element');
	modernApp.unmount();
	rendererStyleNode = null;
}

// --- Assertions: nav glyph comes from the slot, not DOM surgery ----------------
// 0.2.2+ renders `settings.section.icon` through the shell; the old
// MutationObserver patch over the settings panel is gone (current plugin rules
// forbid writing DOM outside the component, especially React-managed nodes).
const swapped = openPanel.cells[1];
const generalCell = openPanel.cells[0];
assert.equal(swapped.cell.children[0], swapped.icon, 'the settings panel DOM is untouched');
assert.equal(generalCell.cell.children[0], generalCell.icon, 'and so is every other cell');
assert.equal(
	observers.filter((observer) => observer.target === openPanel.panel || observer.target === document.body).length,
	0,
	'no settings-panel DOM observer is installed',
);
const navGlyph = icon.component({ size: 16 });
assert.equal(navGlyph.type, 'svg', 'the glyph registered in the slot renders an SVG');
assert.equal(navGlyph.children.flat(Infinity).length, 6, "the alarm clock's six strokes");

// --- Assertions: section rendering ---------------------------------------------
const tree = renderComponent(
	section.component,
	{
		useConfig: (selector) => selector(form.getSnapshot()),
		setField: injected.setField,
		preview: injected.preview,
		previewSound: injected.previewSound,
		previewLegacy: injected.previewLegacy,
		onAddSound: injected.onAddSound,
		onRemoveSound: injected.onRemoveSound,
		t: (key) => key,
	}
);
flushEffects();
assert.equal(tree.type, 'div');
assert.equal(tree.children[0].type, 'h2', 'the title is a heading like the shipped sections');
const groups = tree.children.filter((child) => child.type === 'section');
assert.equal(groups.length, 6, 'six categorized groups render, each with a bordered card');
assert.deepEqual(
	groups.map((group) => group.children[0].children[0]),
	['group.sounds', 'group.custom', 'group.alerts', 'group.taskbar', 'group.repeat', 'group.update'],
	'each card has its category heading, with the taskbar dot in its own group',
);
assert.ok(
	groups.every((group) => group.children[1].props.className === 'dsh-notify-sounds-card'),
	'every group body uses the shared card style (border + radius + fill tokens)',
);
const rows = groups.flatMap((group) => group.children[1].children.filter(Boolean));
assert.equal(rows.length, 18, 'eighteen rows render: the custom-sound row is always there');
assert.deepEqual(
	rows.map((row) => row.props.key),
	['enabled', 'volume', 'decision', 'question', 'completion', 'custom', 'subagent', 'goalFinalOnly', 'systemNotify', 'titleFlash', 'onlyWhenHidden', 'taskbarBadge', 'taskbarBadgeShowCount', 'taskbarBadgeSize', 'renotify', 'quiet', 'updateAutoCheck', 'update'],
	'row order grouped by category: sounds, custom audio, alert behavior, taskbar dot, repeat/quiet, updates',
);

// --- Assertions: the macOS Desktop keeps the title switch ---------------------
// The Desktop's main window runs `titleBarStyle: "hiddenInset"`, so the mark is
// not drawn on the title bar. The window title itself still reaches the Window
// menu, Mission Control and the Dock's window list — the shell never cancels
// `page-title-updated`, and the web Client assigns `document.title` per
// conversation — so the row stays enabled and only says where to look. An
// earlier release disabled it instead, which made a working feature
// unreachable.
const renderSettings = () => renderComponent(
	section.component,
	{
		useConfig: (selector) => selector(form.getSnapshot()),
		setField: injected.setField,
		preview: injected.preview,
		previewSound: injected.previewSound,
		previewLegacy: injected.previewLegacy,
		onAddSound: injected.onAddSound,
		onRemoveSound: injected.onRemoveSound,
		t: (key) => key,
	}
);
/** The title-flash row of one rendered settings tree. */
const titleRow = (rendered) => rendered.children
	.filter((child) => child.type === 'section')
	.flatMap((group) => group.children[1].children.filter(Boolean))
	.find((row) => row.props.key === 'titleFlash');
/** The `Switch` the row rendered, after the stub expanded it. */
const rowSwitch = (row) => {
	let found;
	walkElements(row, (element) => {
		if (element.type === 'button' && element.props.role === 'switch' && element.props['aria-label'] === 'titleFlash.title') found = element;
	});
	return found;
};
/** Concatenated string children under the element carrying `className`. */
const textUnder = (row, className) => {
	let text;
	walkElements(row, (element) => {
		if (element.props.className !== className) return;
		text = element.children.flat(Infinity).filter((child) => typeof child === 'string').join('');
	});
	return text;
};
const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
Object.defineProperty(globalThis, 'navigator', {
	value: {
		platform: 'MacIntel',
		userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) @deepseek-ai/dsh-desktop/0.2.2 Electron/33.2.0 Safari/537.36',
	},
	configurable: true,
	writable: true,
});
const macRow = titleRow(renderSettings());
assert.ok(macRow, 'the macOS Desktop renders the title row');
assert.equal(rowSwitch(macRow).props.disabled, false, 'the title switch is enabled on the macOS Desktop');
assert.equal(textUnder(macRow, 'dsh-notify-sounds-rowDescription'), 'titleFlash.macDescription', 'the row describes the mark instead of calling it unavailable');
assert.equal(textUnder(macRow, 'dsh-notify-sounds-hint'), 'titleFlash.macHint', 'and points at the Window menu / Mission Control / Dock');

// A macOS browser tab is not the shell: it shows the document title like any
// other tab, so it keeps the ordinary copy and adds no hint.
Object.defineProperty(globalThis, 'navigator', {
	value: {
		platform: 'MacIntel',
		userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
	},
	configurable: true,
	writable: true,
});
const macBrowserRow = titleRow(renderSettings());
assert.equal(rowSwitch(macBrowserRow).props.disabled, false, 'the switch is enabled in a macOS browser tab too');
assert.equal(textUnder(macBrowserRow, 'dsh-notify-sounds-rowDescription'), 'titleFlash.description', 'a macOS browser tab keeps the ordinary description');
assert.equal(textUnder(macBrowserRow, 'dsh-notify-sounds-hint'), undefined, 'and adds no macOS hint');

// Taskbar badge rows: only the Windows Desktop can show a taskbar overlay.
const rowByKey = (rendered, key) => rendered.children
	.filter((child) => child.type === 'section')
	.flatMap((group) => group.children[1].children.filter(Boolean))
	.find((row) => row.props.key === key);
const switchFor = (row, label) => {
	let found;
	walkElements(row, (element) => {
		if (element.type === 'button' && element.props.role === 'switch' && element.props['aria-label'] === label) found = element;
	});
	return found;
};
Object.defineProperty(globalThis, 'navigator', {
	value: {
		platform: 'Win32',
		userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) @deepseek-ai/dsh-desktop/0.4.0 Electron/33.2.0 Safari/537.36',
	},
	configurable: true,
	writable: true,
});
form.value = { ...baseValue(), taskbarBadge: false, taskbarBadgeShowCount: false };
const winSettings = renderSettings();
const winBadgeRow = rowByKey(winSettings, 'taskbarBadge');
const winCountRow = rowByKey(winSettings, 'taskbarBadgeShowCount');
const winSizeRow = rowByKey(winSettings, 'taskbarBadgeSize');
assert.ok(winBadgeRow && winCountRow && winSizeRow, 'the Windows Desktop renders both taskbar badge switches and its size row in the taskbar group');
assert.equal(switchFor(winBadgeRow, 'taskbarBadge.title').props.disabled, false, 'the taskbar badge switch is enabled on the Windows Desktop');
assert.equal(textUnder(winBadgeRow, 'dsh-notify-sounds-rowDescription'), 'taskbarBadge.description', 'the taskbar row describes the dot');
assert.equal(textUnder(winBadgeRow, 'dsh-notify-sounds-hint'), undefined, 'no unsupported hint on Windows');
assert.equal(switchFor(winCountRow, 'taskbarBadgeShowCount.title').props.disabled, true, 'the count switch waits for the main taskbar switch');
const sizeRadiosOff = [];
walkElements(winSizeRow, (element) => {
	if (element.type === 'button' && element.props.role === 'radio') sizeRadiosOff.push(element);
});
assert.equal(sizeRadiosOff.length, 3, 'the size row offers three choices');
assert.ok(sizeRadiosOff.every((radio) => radio.props.disabled === true), 'the size choices wait for the main taskbar switch');
form.value = { ...baseValue(), taskbarBadge: true, taskbarBadgeShowCount: true, taskbarBadgeSize: 'medium' };
const winSettingsOn = renderSettings();
const winCountRowOn = rowByKey(winSettingsOn, 'taskbarBadgeShowCount');
assert.equal(switchFor(winCountRowOn, 'taskbarBadgeShowCount.title').props.disabled, false, 'the count switch enables with the main taskbar switch');
assert.equal(switchFor(winCountRowOn, 'taskbarBadgeShowCount.title').props['aria-checked'], true, 'and reflects its stored value');
const winSizeRowOn = rowByKey(winSettingsOn, 'taskbarBadgeSize');
const sizeRadios = [];
walkElements(winSizeRowOn, (element) => {
	if (element.type === 'button' && element.props.role === 'radio') sizeRadios.push(element);
});
assert.deepEqual(
	sizeRadios.map((radio) => radio.children.flat(Infinity).filter((child) => typeof child === 'string').join('')),
	['taskbarBadgeSize.small', 'taskbarBadgeSize.medium', 'taskbarBadgeSize.large'],
	'the size options are localized in order',
);
assert.equal(sizeRadios.find((radio) => radio.props['aria-checked'] === true)?.children.flat(Infinity).join(''), 'taskbarBadgeSize.medium', 'the stored medium size is selected');
const writesBeforeSize = formWrites.length;
sizeRadios.find((radio) => radio.children.flat(Infinity).join('') === 'taskbarBadgeSize.large').props.onClick();
assert.ok(formWrites.slice(writesBeforeSize).some((write) => write.field === 'taskbarBadgeSize' && write.value === 'large'), 'picking a size writes the field');
form.value = baseValue();

// Everywhere else the rows stay visible but disabled with a platform hint.
Object.defineProperty(globalThis, 'navigator', {
	value: {
		platform: 'MacIntel',
		userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) @deepseek-ai/dsh-desktop/0.2.2 Electron/33.2.0 Safari/537.36',
	},
	configurable: true,
	writable: true,
});
const macTaskbarRow = rowByKey(renderSettings(), 'taskbarBadge');
assert.ok(macTaskbarRow, 'the taskbar row renders on other platforms');
assert.equal(switchFor(macTaskbarRow, 'taskbarBadge.title').props.disabled, true, 'but is disabled outside the Windows Desktop');
assert.equal(textUnder(macTaskbarRow, 'dsh-notify-sounds-hint'), 'taskbarBadge.unsupported', 'and says it is Windows Desktop only');
form.value = baseValue();
// Node 21+ owns `globalThis.navigator`; older runtimes have no descriptor to
// restore, and `defineProperty(globalThis, 'navigator', undefined)` throws.
if (navigatorDescriptor === undefined) delete globalThis.navigator;
else Object.defineProperty(globalThis, 'navigator', navigatorDescriptor);

// --- Assertions: uncontrolled volume slider ------------------------------------
let inputElement;
walkElements(tree, (element) => {
	if (element.type === 'input' && element.props.type === 'range') {
		inputElement = element;
	}
});
assert.ok(inputElement, 'the volume slider rendered');
assert.equal(inputElement.props.value, undefined, 'the input is uncontrolled (no value prop)');
assert.equal(inputElement.props.defaultValue, 60, 'the accepted value is the initial DOM value');
const sliderHost = inputElement.host;
assert.equal(sliderHost.style['--dsh-notify-sounds-fill'], '60%', 'the mount effect painted the fill');

// The label span is ref-owned (empty React children) and the mount effect
// paints the accepted percentage into its host.
let labelElement;
walkElements(tree, (element) => {
	if (element.type === 'span' && element.props.className === 'dsh-notify-sounds-volumeValue') labelElement = element;
});
assert.ok(labelElement, 'the volume label rendered with the accepted value');
assert.equal(labelElement.host.textContent, '60%', 'the mount effect painted the accepted percentage');
assert.equal(inputElement.props['aria-valuetext'], '60%', 'the slider exposes its percentage as aria-valuetext');
assert.equal(sliderHost.getAttribute('aria-valuetext'), '60%', 'and paints it on the host too');
assert.ok(typeof inputElement.props['aria-describedby'] === 'string' && inputElement.props['aria-describedby'].endsWith('-desc'), 'the slider is described by its row description');
assert.ok(!inputElement.props['aria-describedby'].includes(labelElement.props.id), 'the percentage is announced once via aria-valuetext, not repeated as a description');

// A drag paints through refs only — no React state, no re-render.
const dragInput = inputElement;
dragInput.host.value = '42';
dragInput.props.onChange({ currentTarget: dragInput.host });
assert.equal(sliderHost.style['--dsh-notify-sounds-fill'], '42%', 'dragging paints the fill directly');
assert.equal(labelElement.host.textContent, '42%', 'dragging updates the label text directly');
assert.equal(sliderHost.getAttribute('aria-valuetext'), '42%', 'dragging also updates aria-valuetext');

// Committing fires once per gesture: pointer-up, then the blur that follows.
dragInput.props.onPointerUp();
assert.deepEqual(formWrites.filter((write) => write.field === 'volume').at(-1), { field: 'volume', value: 42 }, 'the gesture committed once');
dragInput.props.onBlur();
assert.equal(formWrites.filter((write) => write.field === 'volume').length, 2, 'the following blur does not double-write');

// --- Assertions: switch write path ----------------------------------------------
// The master switch writes through the form; its busy guard resolves the
// write promise so the row can re-enable itself.
let enabledSwitch;
walkElements(tree, (element) => {
	if (element.type === 'button' && element.props.role === 'switch' && element.props['aria-label'] === 'enabled.title') enabledSwitch = element;
});
assert.ok(enabledSwitch, 'the master switch rendered');
const workingFormSet = form.set;
form.set = () => {
	throw new Error('write failed synchronously');
};
let escapedWriteThrow = false;
try {
	await enabledSwitch.props.onClick();
} catch {
	escapedWriteThrow = true;
}
form.set = workingFormSet;
assert.equal(escapedWriteThrow, false, 'a synchronous config-write throw becomes a handled save failure');
await enabledSwitch.props.onClick();
assert.deepEqual(formWrites.filter((write) => write.field === 'enabled'), [{ field: 'enabled', value: false }], 'the master switch writes through the form');
// Restore the master switch so the status-trigger assertions below fire.
form.value = { ...form.value, enabled: true };

// --- Assertions: non-finite volume guard -----------------------------------------
// A hand-edited YAML `.nan`/`.inf` volume falls back to the default loudness
// instead of reaching Web Audio, where a non-finite gain would throw.
scheduled.length = 0;
injected.preview('bell', NaN);
assert.equal(scheduled.length, 4, 'a NaN volume falls back to the default loudness');
scheduled.length = 0;
injected.preview('bell', undefined);
assert.equal(scheduled.length, 4, 'a missing volume falls back to the default loudness');
scheduled.length = 0;
injected.preview('bell', 0);
assert.equal(scheduled.length, 0, 'a zero volume stays silent');

// --- Assertions: status triggers -----------------------------------------------
assert.equal(statusListeners.length, 1, 'one status subscription');
assert.ok(renotifyChecker, 'the repeat-reminder checker registered its timer');

// The row and the timer must agree on the interval. Snapping only for DISPLAY
// is what made the control read "5 min" while reminders fired every seven: the
// stored value is any whole minute 1-60, the control offers four.
assert.equal(exports.renotifyInterval(5), 5, 'an offered interval is kept as-is');
assert.equal(exports.renotifyInterval(1), 1, 'so is the shortest one');
assert.equal(exports.renotifyInterval(30), 30, 'and the longest one');
assert.equal(exports.renotifyInterval(7), 5, 'a hand-edited 7 snaps to the nearest offered interval, which the timer also uses');
assert.equal(exports.renotifyInterval(28), 30, 'rounding goes to the nearer neighbour');
assert.equal(exports.renotifyInterval(undefined), 5, 'a missing value falls back to five minutes');
assert.equal(exports.renotifyInterval(Number.NaN), 5, 'and so does a non-numeric one');

/** Publish one status snapshot and run the watcher. */
const publish = (rows) => {
	statusSnapshot = new Map(rows);
	for (const listener of statusListeners) listener();
};

// Decision trigger: a pending approval appears on a session.
scheduled.length = 0;
publish([['s1', { running: true, pendingInteraction: { kind: 'approval' }, completionUnread: false }]]);
assert.equal(scheduled.length, 4, 'bell preset schedules four voices (two notes + partials)');

// Cooldown: a second decision within the window stays silent.
scheduled.length = 0;
publish([['s1', { running: true, pendingInteraction: { kind: 'approval', key: 'approval:2' }, completionUnread: false }]]);
assert.equal(scheduled.length, 0, 'retrigger cooldown suppresses the second decision sound');
// The cooldown is per session: another conversation asking within the same
// window is a second event, not an echo — it fires too. (s1 stays in the
// snapshot so its own running → idle edge below still registers.)
scheduled.length = 0;
publish([
	['s1', { running: true, pendingInteraction: { kind: 'approval', key: 'approval:2' }, completionUnread: false }],
	['s2', { running: true, pendingInteraction: { kind: 'approval' }, completionUnread: false }],
]);
assert.equal(scheduled.length, 4, 'a decision from another session within the window still fires');

// Completion trigger: running -> idle (after the cooldown window).
await new Promise((resolve) => {
	setTimeout(resolve, 30);
});
form.value = { ...baseValue(), completionSound: 'arc' };
scheduled.length = 0;
publish([['s1', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
assert.equal(scheduled.length, 4, 'arc preset schedules four voices');

// Muted master switch suppresses playback.
await new Promise((resolve) => {
	setTimeout(resolve, 30);
});
form.value = { ...baseValue(), enabled: false };
scheduled.length = 0;
publish([['s2', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
publish([['s2', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
assert.equal(scheduled.length, 0, 'disabled preference mutes the completion sound');
// --- Goal mode: intermediate rounds stay silent, the goal end chimes once ---
form.value = { ...baseValue(), goalFinalOnly: true, completionSound: 'arc' };
sessionRowsById.s7 = { origin: 'main' };
goalPhases.set('s7', 'active');
scheduled.length = 0;
publish([['s7', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
publish([['s7', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
await new Promise((resolve) => { setTimeout(resolve, 60); });
assert.equal(scheduled.length, 0, 'an intermediate goal round stays silent');
goalPhases.set('s7', 'complete');
await new Promise((resolve) => { setTimeout(resolve, 2200); });
assert.equal(scheduled.length, 4, 'the end of the goal chimes once');
scheduled.length = 0;
sessionRowsById.s8 = { origin: 'main' };
goalPhases.set('s8', 'complete');
publish([['s8', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
publish([['s8', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
await new Promise((resolve) => { setTimeout(resolve, 80); });
assert.equal(scheduled.length, 4, 'a finished goal chimes on its completion edge');
scheduled.length = 0;
sessionRowsById.s9 = { origin: 'main' };
publish([['s9', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
publish([['s9', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
await new Promise((resolve) => { setTimeout(resolve, 80); });
assert.equal(scheduled.length, 4, 'a session without a goal chimes as before');

// An unknown/failed Host read must not be mistaken for a finished goal:
// keep polling and chime only once a real non-active phase comes back.
scheduled.length = 0;
sessionRowsById.s11 = { origin: 'main' };
goalUnavailable.add('s11');
publish([['s11', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
publish([['s11', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
await new Promise((resolve) => { setTimeout(resolve, 80); });
assert.equal(scheduled.length, 0, 'a failed goal read does not chime as if the goal ended');
goalUnavailable.delete('s11');
goalPhases.set('s11', 'complete');
await new Promise((resolve) => { setTimeout(resolve, 2200); });
assert.equal(scheduled.length, 4, 'the goal chimes only after a later read reports a terminal phase');

// Active goals poll with stepped backoff (2s -> 10s -> 30s), keep waiting past
// 30 minutes, and only the 24-hour leak guard gives up early; consecutive
// unknown/failed reads give up silently after 30 minutes, and any known answer
// resets that failure window. Returning to the page nudges a backoff watcher
// immediately without overlapping an in-flight request.
{
	const realNow = Date.now;
	let clock = realNow();
	Date.now = () => clock;
	const wait = (ms) => new Promise((resolve) => realSetTimeout(resolve, ms));
	const goalCalls = (sessionId) => fetchCalls.filter((call) => String(call.input) === `/notify-sounds/goal?session=${encodeURIComponent(sessionId)}`).length;
	const lastActiveTimer = (from, ms) => longTimers.slice(from).filter((entry) => !entry.cleared && entry.ms === ms).at(-1);
	const wasVisible = document.visibilityState;
	const wasFocused = focusState;
	try {
		form.value = { ...baseValue(), goalFinalOnly: true, completionSound: 'arc', titleFlash: true };
		document.visibilityState = 'hidden';
		focusState = false;

		// 1. Backoff tiers: 2s in the first minute, 10s until 10 minutes, 30s
		// after; still active past 30 minutes chimes when it finally completes.
		sessionRowsById.goalBackoff = { origin: 'main' };
		goalPhases.set('goalBackoff', 'active');
		scheduled.length = 0;
		const backoffFrom = longTimers.length;
		const backoffStartCalls = goalCalls('goalBackoff');
		publish([['goalBackoff', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
		publish([['goalBackoff', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
		await wait(40);
		assert.equal(goalCalls('goalBackoff'), backoffStartCalls + 1, 'the goal watcher reads the phase immediately');
		// First minute: the 2s timer is real; advance the clock past a minute
		// before letting it fire, so the next delay lands in the 10s tier.
		clock += 61_000;
		await wait(2200);
		assert.equal(goalCalls('goalBackoff'), backoffStartCalls + 2, 'the 2s tier fires inside the first minute');
		const mediumTimer = lastActiveTimer(backoffFrom, 10_000);
		assert.ok(mediumTimer, 'after one minute the watcher schedules 10s polls');
		mediumTimer.fn();
		await wait(30);
		assert.equal(goalCalls('goalBackoff'), backoffStartCalls + 3, 'the 10s tier polls again');
		clock += 9 * 60 * 1000 + 1000;
		const mediumAfter = lastActiveTimer(backoffFrom, 10_000);
		assert.ok(mediumAfter, 'the 10s tier still governs before 10 minutes');
		mediumAfter.fn();
		await wait(30);
		const slowTimer = lastActiveTimer(backoffFrom, 30_000);
		assert.ok(slowTimer, 'after ten minutes the watcher schedules 30s polls');
		// Over 30 minutes: still active and still silent.
		clock += 25 * 60 * 1000;
		slowTimer.fn();
		await wait(30);
		assert.equal(scheduled.length, 0, 'an active goal past 30 minutes stays silent');
		const slowAfter = lastActiveTimer(backoffFrom, 30_000);
		assert.ok(slowAfter, 'an active goal keeps a 30s poll past 30 minutes');
		goalPhases.set('goalBackoff', 'complete');
		slowAfter.fn();
		await wait(40);
		assert.equal(scheduled.length, 4, 'a goal completing after 30 minutes still chimes');
		assert.equal(goalCalls('goalBackoff'), backoffStartCalls + 6, 'all six reads happened along the backoff tiers');

		// 2. The 24-hour leak guard gives up silently.
		clock = realNow();
		sessionRowsById.goalMax = { origin: 'main' };
		goalPhases.set('goalMax', 'active');
		scheduled.length = 0;
		const maxFrom = longTimers.length;
		publish([['goalMax', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
		publish([['goalMax', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
		await wait(40);
		const maxDeadline = lastActiveTimer(maxFrom, 24 * 60 * 60 * 1000);
		assert.ok(maxDeadline, 'an active goal arms a 24-hour leak guard');
		goalPhases.set('goalMax', 'complete');
		maxDeadline.fn();
		await wait(40);
		assert.equal(scheduled.length, 0, 'hitting the 24-hour guard gives up silently');
		const maxCalls = goalCalls('goalMax');
		clock += 120_000;
		await wait(50);
		assert.equal(goalCalls('goalMax'), maxCalls, 'no watcher survives the 24-hour guard');

		// 3. Consecutive unknown reads give up after 30 minutes, silently.
		clock = realNow();
		sessionRowsById.goalUnknown = { origin: 'main' };
		goalUnavailable.add('goalUnknown');
		scheduled.length = 0;
		const unknownFrom = longTimers.length;
		const unknownStartCalls = goalCalls('goalUnknown');
		publish([['goalUnknown', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
		publish([['goalUnknown', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
		await wait(40);
		assert.equal(goalCalls('goalUnknown'), unknownStartCalls + 1, 'the first failing read counts');
		clock += 61_000;
		await wait(2200);
		const unknownMedium = lastActiveTimer(unknownFrom, 10_000);
		assert.ok(unknownMedium, 'unknown reads still use the stepped backoff');
		clock += 30 * 60 * 1000;
		unknownMedium.fn();
		await wait(40);
		assert.equal(scheduled.length, 0, 'continuous unknown reads give up silently after 30 minutes');
		const unknownAfterCalls = goalCalls('goalUnknown');
		goalUnavailable.delete('goalUnknown');
		goalPhases.set('goalUnknown', 'complete');
		await wait(60);
		assert.equal(goalCalls('goalUnknown'), unknownAfterCalls, 'a watcher that gave up does not keep polling');
		assert.equal(scheduled.length, 0, 'and never chimes after giving up');

		// 4. One known:true answer resets the consecutive-failure window.
		clock = realNow();
		sessionRowsById.goalRecover = { origin: 'main' };
		goalUnavailable.add('goalRecover');
		scheduled.length = 0;
		const recoverFrom = longTimers.length;
		publish([['goalRecover', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
		publish([['goalRecover', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
		await wait(40);
		clock += 61_000;
		await wait(2200);
		const recoverMedium = lastActiveTimer(recoverFrom, 10_000);
		assert.ok(recoverMedium, 'the recovery test reaches the 10s tier while unknown');
		clock += 15 * 60 * 1000;
		goalUnavailable.delete('goalRecover');
		goalPhases.set('goalRecover', 'active');
		recoverMedium.fn();
		await wait(40);
		const recoverSlow = lastActiveTimer(recoverFrom, 30_000);
		assert.ok(recoverSlow, 'a known active answer resets failure bookkeeping and continues at 30s');
		// New failure run starts now; 29 minutes is still within its budget
		// even though more than 30 minutes have passed since the watcher began.
		goalUnavailable.add('goalRecover');
		clock += 60_000;
		recoverSlow.fn();
		await wait(40);
		const recoverFail1 = lastActiveTimer(recoverFrom, 30_000);
		assert.ok(recoverFail1, 'a new failure run schedules its next 30s poll');
		clock += 29 * 60 * 1000;
		recoverFail1.fn();
		await wait(40);
		assert.equal(scheduled.length, 0, 'a recovered failure window does not chime');
		const recoverFail2 = lastActiveTimer(recoverFrom, 30_000);
		assert.ok(recoverFail2, '29 minutes of the new failure run is not yet a give-up');
		clock += 2 * 60 * 1000;
		recoverFail2.fn();
		await wait(40);
		assert.equal(scheduled.length, 0, '31 minutes of the new failure run gives up silently');
		goalUnavailable.delete('goalRecover');
		goalPhases.set('goalRecover', 'complete');
		await wait(60);
		assert.equal(scheduled.length, 0, 'no completion chime after the renewed failure run gave up');

		// 5. Returning to the page nudges a backoff watcher immediately, and a
		// second nudge while the phase read is in flight does not overlap it.
		clock = realNow();
		document.visibilityState = 'hidden';
		focusState = false;
		sessionRowsById.goalNudge = { origin: 'main' };
		goalPhases.set('goalNudge', 'active');
		scheduled.length = 0;
		publish([['goalNudge', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
		publish([['goalNudge', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
		await wait(40);
		clock += 61_000;
		await wait(2200);
		const nudgeCallsBefore = goalCalls('goalNudge');
		document.visibilityState = 'visible';
		focusState = true;
		dispatchDocumentEvent('visibilitychange');
		await wait(40);
		assert.equal(goalCalls('goalNudge'), nudgeCallsBefore + 1, 'returning to the page immediately rechecks a backoff watcher');
		const heldNudge = holdGoal('goalNudge');
		document.visibilityState = 'hidden';
		focusState = false;
		dispatchDocumentEvent('visibilitychange');
		document.visibilityState = 'visible';
		focusState = true;
		dispatchWindowEvent('focus');
		await wait(40);
		assert.equal(heldNudge.pending.length, 1, 'the focus nudge starts one request');
		const nudgeCallsWhileHeld = goalCalls('goalNudge');
		dispatchWindowEvent('focus');
		dispatchDocumentEvent('visibilitychange');
		await wait(40);
		assert.equal(heldNudge.pending.length, 1, 'no concurrent request while a phase read is in flight');
		assert.equal(goalCalls('goalNudge'), nudgeCallsWhileHeld, 'and no extra fetch is made');
		heldNudge.release({ phase: 'active' });
		await wait(40);
		assert.equal(scheduled.length, 0, 'the in-flight active result stays silent');
		form.value = { ...baseValue(), goalFinalOnly: false };
		notifyForm();

		// 6. Turning off the master switch or goalFinalOnly mid-wait stops the
		// watcher immediately, with no further polling and no delayed chime.
		clock = realNow();
		document.visibilityState = 'visible';
		focusState = true;
		form.value = { ...baseValue(), goalFinalOnly: true, completionSound: 'arc' };
		sessionRowsById.goalStopEnabled = { origin: 'main' };
		goalPhases.set('goalStopEnabled', 'active');
		scheduled.length = 0;
		publish([['goalStopEnabled', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
		publish([['goalStopEnabled', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
		await wait(40);
		const stopCallsBefore = goalCalls('goalStopEnabled');
		form.value = { ...form.value, enabled: false };
		notifyForm();
		goalPhases.set('goalStopEnabled', 'complete');
		await wait(60);
		assert.equal(goalCalls('goalStopEnabled'), stopCallsBefore, 'disabling the master switch stops the watcher immediately');
		assert.equal(scheduled.length, 0, 'and its later completion does not chime');
		form.value = { ...baseValue(), goalFinalOnly: true, completionSound: 'arc' };
		sessionRowsById.goalStopPref = { origin: 'main' };
		goalPhases.set('goalStopPref', 'active');
		publish([['goalStopPref', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
		publish([['goalStopPref', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
		await wait(40);
		const prefCallsBefore = goalCalls('goalStopPref');
		form.value = { ...baseValue(), goalFinalOnly: false, completionSound: 'arc' };
		notifyForm();
		goalPhases.set('goalStopPref', 'complete');
		await wait(60);
		assert.equal(goalCalls('goalStopPref'), prefCallsBefore, 'turning goal-final-only off stops the watcher immediately');
		assert.equal(scheduled.length, 0, 'and its later completion does not chime');
	} finally {
		Date.now = realNow;
		form.value = baseValue();
		notifyForm();
		goalPhases.clear();
		goalUnavailable.clear();
		delayedGoalHolds.clear();
		document.visibilityState = wasVisible;
		focusState = wasFocused;
	}
}

scheduled.length = 0;
sessionRowsById.s10 = { origin: 'main' };
form.value = { ...baseValue(), goalFinalOnly: true, completionSound: 'arc' };
goalPhases.set('s10', 'active');
publish([['s10', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
publish([['s10', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
await new Promise((resolve) => { setTimeout(resolve, 60); });
// The user turns the switch OFF while the watcher waits. That is the whole
// reason they turned it off: they do not want the chime it is holding. The
// wait was commissioned by the preference, so withdrawing the preference
// withdraws the commission — the next completion edge, with the switch off,
// alerts normally.
form.value = { ...baseValue(), goalFinalOnly: false, completionSound: 'arc' };
goalPhases.set('s10', 'complete');
await new Promise((resolve) => { setTimeout(resolve, 2200); });
assert.equal(scheduled.length, 0, 'switching goal-only off mid-wait cancels the chime it was waiting to make');
form.value = baseValue();
goalPhases.clear();
goalUnavailable.clear();

// The master switch being off must not start goal polling at all.
{
	form.value = { ...baseValue(), enabled: false, goalFinalOnly: true, completionSound: 'arc', titleFlash: true };
	sessionRowsById.goalOff = { origin: 'main' };
	goalPhases.set('goalOff', 'active');
	document.visibilityState = 'hidden';
	focusState = false;
	const callsBefore = fetchCalls.length;
	scheduled.length = 0;
	publish([['goalOff', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	publish([['goalOff', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
	await new Promise((resolve) => { setTimeout(resolve, 60); });
	const goalCalls = fetchCalls.slice(callsBefore).filter((call) => String(call.input).startsWith('/notify-sounds/goal'));
	assert.equal(goalCalls.length, 0, 'a disabled master switch does not start goal polling');
	assert.equal(scheduled.length, 0, 'and schedules no completion sound');
	assert.ok(!document.title.startsWith('已完成 '), 'and leaves no completion title mark');
	document.visibilityState = 'visible';
	focusState = true;
	form.value = baseValue();
	notifyForm();
	goalPhases.clear();
}

// Race: a goal watcher is cancelled when the session resumes running while
// a phase read is still in flight, and a stale read is re-checked against
// the snapshot before it may chime.
{
	form.value = { ...baseValue(), goalFinalOnly: true, completionSound: 'arc', titleFlash: true };
	document.visibilityState = 'hidden';
	focusState = false;

	// (a) Status transition to running cancels the pending watcher.
	sessionRowsById.goalRace1 = { origin: 'main' };
	const heldStatus = holdGoal('goalRace1');
	publish([['goalRace1', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	scheduled.length = 0;
	publish([['goalRace1', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
	await new Promise((resolve) => { setTimeout(resolve, 10); });
	assert.equal(heldStatus.pending.length, 1, 'the goal watcher requested its phase');
	publish([['goalRace1', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	heldStatus.release({ phase: 'complete' });
	await new Promise((resolve) => { setTimeout(resolve, 20); });
	assert.equal(scheduled.length, 0, 'a stale goal completion after the session resumed running stays silent');
	publish([]);
	assert.ok(!document.title.startsWith('已完成 '), 'and leaves no completion title mark');

	// (b) A direct poll response arriving after the snapshot shows running
	// is dropped even when the status listener has not run yet.
	sessionRowsById.goalRace2 = { origin: 'main' };
	const heldPoll = holdGoal('goalRace2');
	publish([['goalRace2', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	scheduled.length = 0;
	publish([['goalRace2', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
	await new Promise((resolve) => { setTimeout(resolve, 10); });
	assert.equal(heldPoll.pending.length, 1, 'the second goal watcher requested its phase');
	statusSnapshot = new Map([['goalRace2', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	heldPoll.release({ phase: 'complete' });
	await new Promise((resolve) => { setTimeout(resolve, 20); });
	assert.equal(scheduled.length, 0, 'a stale direct poll result after running resumed is dropped');
	publish([]);
	assert.ok(!document.title.startsWith('已完成 '), 'and does not mark the title finished');

	document.visibilityState = 'visible';
	focusState = true;
	form.value = baseValue();
	notifyForm();
	goalPhases.clear();
	goalUnavailable.clear();
}

// --- Assertions: question routing, custom sound, quiet hours --------------------
// Let every per-kind cooldown lapse so the later triggers fire on merit.
await new Promise((resolve) => {
	setTimeout(resolve, 2100);
});

// A pending question routes to the question preset, not the decision one.
form.value = { ...baseValue(), questionSound: 'chime' };
scheduled.length = 0;
publish([['s3', { running: true, pendingInteraction: { kind: 'question', questions: [{ question: '继续吗？' }] } }]]);
assert.equal(scheduled.length, 3, 'a pending question plays the chime preset (three voices)');

// The custom preset decodes the uploaded payload and plays it through a buffer source.
form.value = { ...baseValue(), customSound: btoa('good-audio'), decisionSound: 'custom' };
scheduled.length = 0;
publish([['s3b', { running: true, pendingInteraction: { kind: 'approval', displayReason: '允许执行命令' } }]]);
await new Promise((resolve) => {
	setTimeout(resolve, 10);
});
assert.ok(scheduled.length >= 1, 'the custom preset scheduled playback');
assert.ok(scheduled.at(-1).buffer !== undefined, 'the custom preset plays through a buffer source');
assert.ok(scheduled.at(-1).buffer.getChannelData !== undefined, 'the decoded buffer is cached and playable');

// A picker left on `custom` with no upload falls back to the decision preset.
form.value = { ...baseValue(), decisionSound: 'custom', customSound: '' };
scheduled.length = 0;
publish([['s4', { running: true, pendingInteraction: { kind: 'approval', displayReason: '允许执行命令' } }]]);
assert.equal(scheduled.filter((node) => node.buffer === undefined).length, 4, 'custom without an upload falls back to the bell preset');
assert.equal(scheduled.filter((node) => node.buffer !== undefined).length, 0, 'no buffer source was scheduled');

// A malformed `customSound` (a hand-edited config can carry one) must not
// escape as an exception: this path runs inside the session-status diff and the
// repeat-reminder interval, so an escaping throw aborts the whole read and
// takes the title flash and the reminder tracker down with it.
form.value = { ...baseValue(), decisionSound: 'custom', customSound: '!!!not base64!!!' };
scheduled.length = 0;
let threwFromPreview = false;
try {
	injected.previewSound('custom1', 60);
} catch {
	threwFromPreview = true;
}
assert.equal(threwFromPreview, false, 'a malformed custom payload does not throw when previewed');
let threwFromTrigger = false;
try {
	publish([['s5', { running: true, pendingInteraction: { kind: 'approval', displayReason: '允许执行命令' } }]]);
} catch {
	threwFromTrigger = true;
}
assert.equal(threwFromTrigger, false, 'a malformed custom payload does not throw from the status trigger');
// The tracker must still be alive: a later decision still fires. The wait
// clears the 2s retrigger cooldown the previous publish started.
await new Promise((resolve) => {
	setTimeout(resolve, 2100);
});
form.value = { ...baseValue(), decisionSound: 'bell' };
scheduled.length = 0;
publish([['s6', { running: true, pendingInteraction: { kind: 'approval', displayReason: '允许执行命令' } }]]);
assert.ok(scheduled.length > 0, 'the trigger pipeline keeps working after a malformed payload');

// Quiet hours covering now suppress the completion sound entirely.
const pad = (value) => String(value).padStart(2, '0');
const hhmm = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
const now = new Date();
form.value = { ...baseValue(), quietHours: true, quietStart: hhmm(now), quietEnd: hhmm(new Date(now.getTime() - 60000)) };
scheduled.length = 0;
publish([['s5', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
publish([['s5', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
assert.equal(scheduled.length, 0, 'quiet hours covering the current minute suppress the sound');

// --- Assertions: title alert and system notification ----------------------------
// The title alert tracks pending decisions while the page is hidden, and says so
// in words rather than a symbol.
form.value = { ...baseValue(), titleFlash: true };
document.visibilityState = 'hidden';
scheduled.length = 0;
publish([['s6', { running: true, pendingInteraction: { kind: 'approval' } }]]);
assert.ok(document.title.startsWith('待处理 '), 'a hidden page with a pending decision is marked 待处理');
// The app assigns the whole title when the session title changes; the mark is
// restored rather than left erased.
document.title = '某会话 — DeepSeek Harness';
dispatchTitleMutation();
assert.ok(document.title.startsWith('待处理 '), 'the mark is restored after the app rewrites the title');
document.visibilityState = 'visible';
dispatchDocumentEvent('visibilitychange');
assert.ok(!document.title.startsWith('待处理 '), 'returning to the page clears the title mark');
form.value = { ...baseValue() };

// The "finished" mark is unread news, not a standing idle fact.
form.value = { ...baseValue(), titleFlash: true };
// A finish the user watches happen is not news: the edge fires while the page
// is visible, so hiding afterwards must not mark it.
publish([['s6', { running: false }]]);
document.visibilityState = 'hidden';
dispatchDocumentEvent('visibilitychange');
assert.ok(!document.title.startsWith('已完成 '), 'a finish watched while visible does not mark after hiding');
// Hiding over an OLD finish is not news either: no new edge, no mark.
publish([['s6', { running: false }]]);
assert.ok(!document.title.startsWith('已完成 '), 'an idle hidden page with no unread finish is not marked');
// A finish that happens while the page is hidden IS news.
publish([['s6', { running: true }]]);
publish([['s6', { running: false }]]);
assert.ok(document.title.startsWith('已完成 '), 'a finish while the page is hidden is marked 已完成');
// A running session is work in progress, not news, so no mark.
publish([['s6', { running: true }]]);
assert.ok(!document.title.startsWith('已完成 '), 'a running session is not marked');
// Quiet hours suppress the title alert as well as sounds and notifications.
form.value = {
	...baseValue(),
	titleFlash: true,
	quietHours: true,
	quietStart: hhmm(new Date()),
	quietEnd: hhmm(new Date(Date.now() - 60000)),
};
publish([['s6', { running: false }]]);
assert.ok(!document.title.startsWith('已完成 '), 'quiet hours suppress the title alert');
// Returning to the page retires the mark — and it does NOT come back on the
// next switch-away: the finish has been seen.
document.visibilityState = 'visible';
dispatchDocumentEvent('visibilitychange');
assert.ok(!document.title.startsWith('已完成 '), 'returning clears the mark');
form.value = { ...baseValue(), titleFlash: true };
document.visibilityState = 'hidden';
dispatchDocumentEvent('visibilitychange');
assert.ok(!document.title.startsWith('已完成 '), 'a seen finish does not re-mark on the next switch-away');
document.visibilityState = 'visible';
dispatchDocumentEvent('visibilitychange');
form.value = { ...baseValue() };

// The system notification carries the interaction's own summary text.
// (Another cooldown lapse: the question trigger fired moments ago.)
await new Promise((resolve) => {
	setTimeout(resolve, 2100);
});
form.value = { ...baseValue(), systemNotify: true };
document.visibilityState = 'hidden';
notifications.length = 0;
scheduled.length = 0;
publish([['s7', { running: true, pendingInteraction: { kind: 'question', questions: [{ question: '继续吗？' }] } }]]);
assert.equal(notifications.length, 1, 'a hidden page shows one system notification');
assert.equal(notifications[0].options.body, '继续吗？', 'the notification body uses the question text');
assert.equal(notifications[0].options.tag, undefined, 'the platform tag is not used — tag replacement can drop the click');
assert.equal(scheduled.length, 3, 'the sound still plays alongside the notification');
// Clicking the notification asks the Host focus route to raise the window.
fetchCalls.length = 0;
notifications[0].onclick();
assert.equal(fetchCalls.length, 1, 'the notification click posts to the focus route');
	assert.equal(fetchCalls[0].input, '/notify-sounds/focus?vis=hidden', 'the click carries the page visibility — the one fact Win32 cannot see');
assert.equal(fetchCalls[0].init.method, 'POST', 'the focus request is a POST');

// A toast clicked after the page came back reports "visible", so the Host can
// keep the fast native path instead of asking Electron to show the window.
document.visibilityState = 'visible';
fetchCalls.length = 0;
notifications[0].onclick();
assert.equal(fetchCalls[0].input, '/notify-sounds/focus?vis=visible', 'a click from a visible page says so');
document.visibilityState = 'hidden';

// The toast names the conversation, so several open chats can be told apart
// without reading the body. (The harness's `t` returns the key, so copy is
// checked at the dictionary level below.)
sessionRowsById.s10 = { origin: 'main', title: '重构设置页' };
notifications.length = 0;
publish([['s10', { running: true, pendingInteraction: { kind: 'approval', displayReason: '允许执行命令' } }]]);
assert.equal(notifications.length, 1, 'a titled session still raises one notification');
assert.equal(notifications[0].title, '重构设置页', 'the title is the conversation name, not the event');
assert.equal(notifications[0].options.body, '需要你的决策：允许执行命令', 'and the body switches to the event-prefixed wording');
assert.ok(
	localeRegistrations[0].dicts.zh['notify.decision.event'].includes('{detail}')
	&& localeRegistrations[0].dicts.en['notify.decision.event'].includes('{detail}'),
	'whose copy interpolates the detail',
);

// No persisted title: the workspace folder is still better than a raw id.
sessionRowsById.s11 = { origin: 'main', displayTitle: 'default-workspace' };
notifications.length = 0;
publish([['s11', { running: true, pendingInteraction: { kind: 'approval', displayReason: '允许执行命令' } }]]);
assert.equal(notifications[0].title, 'default-workspace', 'an untitled session falls back to the folder name');

// Neither one: keep the event title and the plain body — never the session id.
sessionRowsById.s12 = { origin: 'main', displayTitle: 's12' };
notifications.length = 0;
publish([['s12', { running: true, pendingInteraction: { kind: 'approval', displayReason: '允许执行命令' } }]]);
assert.equal(notifications[0].title, '需要你的决策', 'without a name the event keeps the title');
assert.equal(notifications[0].options.body, '允许执行命令', 'and the body stays plain');

// Long titles are trimmed so the event is never pushed off a Windows toast.
sessionRowsById.s13 = { origin: 'main', title: '一'.repeat(60) };
notifications.length = 0;
publish([['s13', { running: true, pendingInteraction: { kind: 'approval', displayReason: '允许执行命令' } }]]);
assert.equal(notifications[0].title.length, 48, 'a long title is clamped to 48 characters');
assert.ok(notifications[0].title.endsWith('…'), 'and marked as trimmed');

// Completion keeps its own sentence; only the title changes.
sessionRowsById.s14 = { origin: 'main', title: '发布 1.9.2' };
notifications.length = 0;
publish([['s14', { running: true }]]);
publish([['s14', { running: false }]]);
assert.equal(notifications.length, 1, 'the completion toast still fires');
assert.equal(notifications[0].title, '发布 1.9.2', 'with the conversation name');
assert.equal(notifications[0].options.body, '智能体已完成当前任务', 'and the completion sentence unchanged');

// DSH names some sessions after their working directory ("Working directory:
// C://…"). That is a path, not a name — it says no more than the folder and
// would put the path on the lock screen — so only the last segment is shown.
sessionRowsById.s15 = {
	origin: 'main',
	cwd: 'C:////work////demo',
	title: 'Working directory: C:////work////demo',
	displayTitle: 'Working directory: C:////work////demo',
};
notifications.length = 0;
publish([['s15', { running: true, pendingInteraction: { kind: 'approval', displayReason: '允许执行命令' } }]]);
assert.equal(notifications[0].title, 'demo', 'a working-directory title is replaced by the folder name');
// The click posts to the Host focus route and says nothing about it: the
// window coming back IS the feedback.
assert.equal(notifications.length, 1, 'a click raises no follow-up notification');
assert.equal(notifications[0].options.requireInteraction, undefined, 'toasts auto-dismiss');

// A window in plain sight but unfocused counts as "away". This is the case
// behind issue #5 ("only fires once DSH is in the background"): the window is
// visible, so visibilityState says "visible" and the old gate stayed silent.
form.value = { ...baseValue(), systemNotify: true };
document.visibilityState = 'visible';
focusState = false;
sessionRowsById.s16 = { origin: 'main' };
notifications.length = 0;
publish([['s16', { running: true, pendingInteraction: { kind: 'approval', displayReason: '允许执行命令' } }]]);
assert.equal(notifications.length, 1, 'a visible but unfocused window still raises a notification');

// Focused and in front: no toast — the user is already looking at it.
focusState = true;
sessionRowsById.s17 = { origin: 'main' };
notifications.length = 0;
publish([['s17', { running: true, pendingInteraction: { kind: 'approval', displayReason: '允许执行命令' } }]]);
assert.equal(notifications.length, 0, 'a focused window stays quiet');

// A first message pasted across several lines becomes the title; a toast
// title is one line, so the breaks are collapsed instead of shown.
focusState = false;
notifications.length = 0;
sessionRowsById.s18 = { origin: 'main', title: '第一行\n第二行\t第三行' };
publish([['s18', { running: true, pendingInteraction: { kind: 'approval', displayReason: '允许执行命令' } }]]);
assert.equal(notifications[0].title, '第一行 第二行 第三行', 'a multi-line title is flattened to one line');
focusState = true;
document.visibilityState = 'visible';
form.value = { ...baseValue() };

// --- Assertions: onlyWhenHidden means "away", not just "hidden" --------------
// The sound gate must share the system notification's definition of away: a
// window in plain sight but unfocused (issue #5: "only fires once DSH is in
// the background") still chimes, while the window the user is actually typing
// in stays quiet. Before the fix the gate read `visibilityState` alone, so the
// first case was silently skipped.
form.value = { ...baseValue(), onlyWhenHidden: true };
document.visibilityState = 'visible';
focusState = false;
sessionRowsById.s19 = { origin: 'main' };
scheduled.length = 0;
publish([['s19', { running: true, pendingInteraction: { kind: 'question', questions: [{ question: '继续吗？' }] } }]]);
assert.ok(scheduled.length > 0, 'a visible but unfocused window still plays the onlyWhenHidden sound');

focusState = true;
sessionRowsById.s20 = { origin: 'main' };
scheduled.length = 0;
publish([['s20', { running: true, pendingInteraction: { kind: 'question', questions: [{ question: '继续吗？' }] } }]]);
assert.equal(scheduled.length, 0, 'a focused window stays quiet under onlyWhenHidden');
form.value = { ...baseValue() };

// --- Assertions: repeat reminder ------------------------------------------------
// The reminder exists only to reach someone who has NOT seen the decision.
// Seen once — it appeared while the user was at the window, or they came back
// to it — it never repeats again, not even after they switch away. Only a
// decision that appeared while the window was elsewhere is re-pinged, on its
// own cadence, until it is handled or seen.
form.value = { ...baseValue(), renotify: true, renotifyMinutes: 1 };
const realDateNow = Date.now;
/** Run the reminder checker at a moment offset from the real clock. */
const checkAt = (offsetMs) => {
	Date.now = () => realDateNow() + offsetMs;
	try {
		renotifyChecker();
	} finally {
		Date.now = realDateNow;
	}
};

// Case 1: it appeared while the page was visible, so the user has already seen
// it. Switching away afterwards must NOT re-arm it for another round — that
// re-arm is what used to ring a full interval after the user had read it.
document.visibilityState = 'visible';
publish([['s7', { running: true, pendingInteraction: { kind: 'question', questions: [{ question: '继续吗？' }] } }]]);
document.visibilityState = 'hidden';
scheduled.length = 0;
checkAt(120000);
assert.equal(scheduled.length, 0, 'a decision seen at the window is never re-pinged, even after switching away');

// Case 2: it appeared while the window was elsewhere and was never seen, so it
// re-pings on the interval — and the cadence advances from the ping, not from
// the moment the decision appeared.
document.visibilityState = 'hidden';
form.value = { ...baseValue(), renotify: true, renotifyMinutes: 1, systemNotify: true };
notifications.length = 0;
publish([['s8', { running: true, pendingInteraction: { kind: 'approval' } }]]);
assert.equal(notifications.length, 1, 'the decision notifies while the page is hidden');
scheduled.length = 0;
checkAt(30000);
assert.equal(scheduled.length, 0, 'an unseen decision is not re-pinged before the interval elapses');
scheduled.length = 0;
checkAt(130000);
assert.equal(scheduled.length, 4, 'an unseen decision re-pings through the decision preset after the interval');
assert.equal(notifications.length, 2, 'the repeat reminder re-notifies');
assert.equal(notifications[0].closed, true, 'the superseded toast is closed by us rather than left to tag replacement');
assert.equal(notifications[1].options.tag, undefined, 'the reminder is collapsed by us rather than by a platform tag');
scheduled.length = 0;
checkAt(180000);
assert.equal(scheduled.length, 0, 'the next re-ping waits a full interval after the previous one');

// The toggle gates the reminder, on a decision that is still unseen.
form.value = { ...baseValue(), renotify: false };
scheduled.length = 0;
checkAt(250000);
assert.equal(scheduled.length, 0, 'the repeat reminder is silent while disabled');

// Case 3: coming back to the window SEES the decision, so it leaves the
// reminder for good — switching away again does not revive it.
form.value = { ...baseValue(), renotify: true, renotifyMinutes: 1 };
document.visibilityState = 'visible';
dispatchDocumentEvent('visibilitychange');
document.visibilityState = 'hidden';
scheduled.length = 0;
checkAt(300000);
assert.equal(scheduled.length, 0, 'returning to the window ends the repeats for good');

// A page being watched right now is never pinged, even past the interval and
// even before its visibility event has been delivered.
document.visibilityState = 'hidden';
publish([['s9', { running: true, pendingInteraction: { kind: 'approval' } }]]);
document.visibilityState = 'visible';
scheduled.length = 0;
checkAt(400000);
assert.equal(scheduled.length, 0, 'a watched page is not re-pinged even past the interval');
document.visibilityState = 'visible';

// --- Assertions: Windows taskbar badge ------------------------------------------
// The badge counts real alerts fired while the page is away, ignores repeat
// reminders and watched events, and clears when the user returns.
{
	Object.defineProperty(globalThis, 'navigator', {
		value: {
			platform: 'Win32',
			userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) @deepseek-ai/dsh-desktop/0.4.0 Electron/33.2.0 Safari/537.36',
		},
		configurable: true,
		writable: true,
	});
	globalThis.localStorage = undefined;
	globalThis.BroadcastChannel = undefined;
	const settleBadges = async () => {
		await new Promise((resolve) => { setTimeout(resolve, 10); });
	};
	const taskbarCalls = () => fetchCalls.filter((call) => call.input === '/notify-sounds/taskbar');
	const taskbarPayloads = () => taskbarCalls().map((call) => JSON.parse(call.init.body));

	document.visibilityState = 'hidden';
	focusState = false;
	form.value = { ...baseValue(), taskbarBadge: true, taskbarBadgeShowCount: true };
	notifyForm();
	await settleBadges();
	fetchCalls.length = 0;

	sessionRowsById.badge1 = { origin: 'main' };
	publish([['badge1', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	await settleBadges();
	fetchCalls.length = 0;
	publish([['badge1', { running: true, pendingInteraction: { kind: 'approval', key: 'badge-q1' }, completionUnread: false }]]);
	await settleBadges();
	assert.deepEqual(
		taskbarPayloads(),
		[{ shown: true, count: 1, showCount: true, size: 'medium', description: '1 条未读提醒' }],
		'a pending decision while away shows the numbered badge',
	);

	sessionRowsById.badge2 = { origin: 'main' };
	publish([
		['badge1', { running: true, pendingInteraction: { kind: 'approval', key: 'badge-q1' }, completionUnread: false }],
		['badge2', { running: true, pendingInteraction: undefined, completionUnread: false }],
	]);
	await settleBadges();
	fetchCalls.length = 0;
	publish([
		['badge1', { running: true, pendingInteraction: { kind: 'approval', key: 'badge-q1' }, completionUnread: false }],
		['badge2', { running: false, pendingInteraction: undefined, completionUnread: true }],
	]);
	await settleBadges();
	assert.deepEqual(
		taskbarPayloads().at(-1),
		{ shown: true, count: 2, showCount: true, size: 'medium', description: '2 条未读提醒' },
		'a completion while away adds to the count',
	);

	// Turning the number off keeps the dot and its count; turning it back on
	// restores the numbered icon.
	fetchCalls.length = 0;
	form.value = { ...form.value, taskbarBadgeShowCount: false };
	notifyForm();
	await settleBadges();
	assert.deepEqual(
		taskbarPayloads().at(-1),
		{ shown: true, count: 2, showCount: false, size: 'medium', description: '有未读提醒' },
		'count off sends the plain-dot state without losing the count',
	);
	fetchCalls.length = 0;
	form.value = { ...form.value, taskbarBadgeShowCount: true };
	notifyForm();
	await settleBadges();
	assert.deepEqual(
		taskbarPayloads().at(-1),
		{ shown: true, count: 2, showCount: true, size: 'medium', description: '2 条未读提醒' },
		'count back on restores the numbered badge',
	);
	fetchCalls.length = 0;
	form.value = { ...form.value, taskbarBadgeSize: 'large' };
	notifyForm();
	await settleBadges();
	assert.deepEqual(
		taskbarPayloads().at(-1),
		{ shown: true, count: 2, showCount: true, size: 'large', description: '2 条未读提醒' },
		'changing the dot size sends the new size without losing the count',
	);
	fetchCalls.length = 0;
	form.value = { ...form.value, taskbarBadgeSize: 'medium' };
	notifyForm();
	await settleBadges();
	assert.deepEqual(
		taskbarPayloads().at(-1),
		{ shown: true, count: 2, showCount: true, size: 'medium', description: '2 条未读提醒' },
		'changing the size back sends medium again',
	);

	// A transient 503 must not be mistaken for a confirmed delivery: the same
	// state is retried on the next sync, and a later state change still sends.
	taskbarResponder = () => Promise.resolve({ ok: false, status: 503 });
	fetchCalls.length = 0;
	form.value = { ...form.value, taskbarBadgeShowCount: false };
	notifyForm();
	await settleBadges();
	assert.deepEqual(
		taskbarPayloads().at(-1),
		{ shown: true, count: 2, showCount: false, size: 'medium', description: '有未读提醒' },
		'the first attempt after a 503 is still sent',
	);
	assert.equal(taskbarPayloads().length, 1, 'the 503 attempt is recorded once');
	fetchCalls.length = 0;
	taskbarResponder = null;
	notifyForm();
	await settleBadges();
	assert.deepEqual(
		taskbarPayloads().at(-1),
		{ shown: true, count: 2, showCount: false, size: 'medium', description: '有未读提醒' },
		'a failed payload is retried on the next sync',
	);
	fetchCalls.length = 0;
	form.value = { ...form.value, taskbarBadgeShowCount: true };
	notifyForm();
	await settleBadges();
	assert.deepEqual(
		taskbarPayloads().at(-1),
		{ shown: true, count: 2, showCount: true, size: 'medium', description: '2 条未读提醒' },
		'a state change after recovery is delivered normally',
	);

	// A rejected fetch is treated the same way and does not lock out retries.
	taskbarResponder = () => Promise.reject(new Error('offline'));
	fetchCalls.length = 0;
	form.value = { ...form.value, taskbarBadgeSize: 'large' };
	notifyForm();
	await settleBadges();
	assert.equal(taskbarPayloads().length, 1, 'the rejected attempt is recorded');
	fetchCalls.length = 0;
	taskbarResponder = null;
	notifyForm();
	await settleBadges();
	assert.deepEqual(
		taskbarPayloads().at(-1),
		{ shown: true, count: 2, showCount: true, size: 'large', description: '2 条未读提醒' },
		'the rejected payload retries after the network recovers',
	);
	fetchCalls.length = 0;
	form.value = { ...form.value, taskbarBadgeSize: 'medium' };
	notifyForm();
	await settleBadges();

	// A -> B -> A while A is still in flight: returning to A must replace the
	// queued stale B, otherwise B is sent after A succeeds and overwrites it.
	let releaseQueuedA;
	taskbarResponder = () => new Promise((resolve) => { releaseQueuedA = resolve; });
	fetchCalls.length = 0;
	form.value = { ...form.value, taskbarBadgeShowCount: false };
	notifyForm();
	assert.equal(taskbarPayloads().length, 1, 'A is in flight');
	form.value = { ...form.value, taskbarBadgeSize: 'large' };
	notifyForm();
	form.value = { ...form.value, taskbarBadgeSize: 'medium' };
	notifyForm();
	releaseQueuedA({ ok: true });
	await settleBadges();
	assert.equal(taskbarPayloads().length, 1, 'returning to A drops the queued stale B');
	assert.deepEqual(
		taskbarPayloads().at(-1),
		{ shown: true, count: 2, showCount: false, size: 'medium', description: '有未读提醒' },
		'the final taskbar state remains A',
	);
	taskbarResponder = null;
	fetchCalls.length = 0;
	form.value = { ...form.value, taskbarBadgeShowCount: true };
	notifyForm();
	await settleBadges();

	// Quiet hours hide the dot without discarding the pending count, and the
	// repeat reminder must not add to it.
	const now = new Date();
	const quietStart = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
	const quietEnd = `${String(new Date(now.getTime() - 60000).getHours()).padStart(2, '0')}:${String(new Date(now.getTime() - 60000).getMinutes()).padStart(2, '0')}`;
	fetchCalls.length = 0;
	form.value = { ...form.value, quietHours: true, quietStart, quietEnd };
	notifyForm();
	await settleBadges();
	assert.equal(taskbarPayloads().at(-1).shown, false, 'quiet hours hide the badge');
	fetchCalls.length = 0;
	form.value = { ...form.value, quietHours: false, renotify: true, renotifyMinutes: 1 };
	notifyForm();
	await settleBadges();
	assert.deepEqual(
		taskbarPayloads().at(-1),
		{ shown: true, count: 2, showCount: true, size: 'medium', description: '2 条未读提醒' },
		'leaving quiet hours restores the preserved count',
	);
	const callsBeforeReminder = taskbarCalls().length;
	checkAt(130000);
	await settleBadges();
	assert.equal(taskbarCalls().length, callsBeforeReminder, 'a repeat reminder does not increment the badge');
	form.value = { ...form.value, renotify: false };
	notifyForm();
	await settleBadges();

	// Returning to the visible, focused window clears the badge; events while
	// watched never add to it.
	fetchCalls.length = 0;
	document.visibilityState = 'visible';
	focusState = true;
	dispatchDocumentEvent('visibilitychange');
	await settleBadges();
	assert.deepEqual(
		taskbarPayloads().at(-1),
		{ shown: false, count: 0, showCount: false, size: 'medium', description: '' },
		'returning to the window clears the taskbar badge',
	);
	fetchCalls.length = 0;
	sessionRowsById.badge3 = { origin: 'main' };
	publish([['badge3', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	await settleBadges();
	fetchCalls.length = 0;
	publish([['badge3', { running: true, pendingInteraction: { kind: 'approval', key: 'badge-q3' }, completionUnread: false }]]);
	await settleBadges();
	assert.equal(taskbarPayloads().length, 0, 'a decision seen while watched does not badge');

	// Leaving again starts from zero; turning the feature off clears it.
	document.visibilityState = 'hidden';
	focusState = false;
	fetchCalls.length = 0;
	sessionRowsById.badge4 = { origin: 'main' };
	publish([['badge4', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	await settleBadges();
	fetchCalls.length = 0;
	publish([['badge4', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
	await settleBadges();
	assert.deepEqual(
		taskbarPayloads().at(-1),
		{ shown: true, count: 1, showCount: true, size: 'medium', description: '1 条未读提醒' },
		'a fresh away period counts from zero',
	);
	for (let index = 5; index <= 13; index += 1) {
		const id = `badge${index}`;
		sessionRowsById[id] = { origin: 'main' };
		publish([[id, { running: true, pendingInteraction: undefined, completionUnread: false }]]);
		await settleBadges();
		publish([[id, { running: false, pendingInteraction: undefined, completionUnread: true }]]);
		await settleBadges();
	}
	assert.deepEqual(
		taskbarPayloads().at(-1),
		{ shown: true, count: 10, showCount: true, size: 'medium', description: '9+ 条未读提醒' },
		'counts above nine send the real count with a 9+ description',
	);
	activeLocale = 'en';
	for (const listener of [...localeListeners]) listener();
	await settleBadges();
	assert.deepEqual(
		taskbarPayloads().at(-1),
		{ shown: true, count: 10, showCount: true, size: 'medium', description: '9+ unread notifications' },
		'a language switch forces a resend with the English description',
	);
	activeLocale = 'zh';
	for (const listener of [...localeListeners]) listener();
	await settleBadges();
	fetchCalls.length = 0;
	form.value = { ...form.value, taskbarBadge: false };
	notifyForm();
	await settleBadges();
	assert.equal(taskbarPayloads().at(-1).shown, false, 'turning the taskbar badge off clears it');
	const callsBeforeReenable = taskbarPayloads().length;
	form.value = { ...form.value, taskbarBadge: true };
	notifyForm();
	await settleBadges();
	assert.ok(taskbarPayloads().slice(callsBeforeReenable).every((payload) => payload.shown === false), 'turning it back on does not resurrect the cleared count');
	fetchCalls.length = 0;

	form.value = baseValue();
	notifyForm();
	document.visibilityState = 'visible';
	focusState = true;
	dispatchDocumentEvent('visibilitychange');
	await settleBadges();
	fetchCalls.length = 0;
	if (navigatorDescriptor === undefined) delete globalThis.navigator;
	else Object.defineProperty(globalThis, 'navigator', navigatorDescriptor);
}

// --- Assertions: new presets ----------------------------------------------------
scheduled.length = 0;
injected.preview('coin', 60);
assert.equal(scheduled.length, 2, 'coin preset schedules two voices');
scheduled.length = 0;
injected.preview('success', 60);
assert.equal(scheduled.length, 3, 'success preset schedules three voices');
scheduled.length = 0;
injected.preview('knock', 60);
assert.equal(scheduled.length, 2, 'knock preset schedules two voices');

// --- Assertions: picker dropdown wiring -----------------------------------------
// The pickers offer every preset except `custom` while no upload exists,
// and every entry carries a non-empty label (the real Menu renders
// `entry.label`; a wrong field name would show blank rows).
const menuItems = [];
walkElements(tree, (element) => {
	if (element.props['data-menu-item'] !== undefined) menuItems.push(element);
});
assert.equal(menuItems.length, 30, 'three pickers render nine presets and Off while the library is empty');
assert.ok(!menuItems.some((element) => element.props['data-menu-item'].startsWith('custom')), 'no picker offers a custom entry while the library is empty');
const menuItemLabel = (element) => {
	const label = element.children.find((child) => child?.props?.className === 'dsh-notify-sounds-menuLabel');
	return label?.children?.flat(Infinity).filter((child) => typeof child === 'string').join('') ?? '';
};
assert.ok(menuItems.every((element) => menuItemLabel(element) !== ''), 'every menu entry wraps a non-empty label in the ellipsis span');
// Clicking a menu item writes the field and previews the sound.
scheduled.length = 0;
const coinItem = menuItems.find((element) => element.props['data-menu-item'] === 'coin');
coinItem.props.onClick();
assert.deepEqual(formWrites.at(-1), { field: 'decisionSound', value: 'coin' }, 'picking a menu item writes the field');
assert.equal(scheduled.length, 2, 'picking a menu item previews the sound');

// --- Assertions: the custom-sound library --------------------------------------
// One row adds a clip; each clip then appears under it and in all three
// pickers, so a trigger picks a recording by name rather than by position.
const renderSection = () => renderComponent(section.component, {
	useConfig: (selector) => selector(form.getSnapshot()),
	setField: injected.setField,
	preview: injected.preview,
	previewSound: injected.previewSound,
	previewLegacy: injected.previewLegacy,
	onAddSound: injected.onAddSound,
	onRemoveSound: injected.onRemoveSound,
	t: (key) => key,
});
const menuItemsOf = (treeNode) => {
	const found = [];
	walkElements(treeNode, (element) => {
		if (element.props?.['data-menu-item'] !== undefined) found.push(element);
	});
	return found;
};

form.value = { ...baseValue() };
const baseTree = renderSection();
const addInputs = [];
walkElements(baseTree, (element) => {
	if (element.type === 'input' && element.props.type === 'file') addInputs.push(element);
});
assert.equal(addInputs.length, 1, 'the library row owns the only file input');
assert.equal(menuItemsOf(baseTree).length, 30, 'nine presets and Off, in three pickers, while the library is empty');

const makeFile = (name, bytes, size = bytes.byteLength) => ({
	name,
	size,
	arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
});
const addTo = async (input, file) => {
	const before = fetchCalls.length;
	await input.props.onChange({ currentTarget: { files: [file], value: 'x' } });
	return fetchCalls.slice(before);
};

// Adding one clip: the bytes go to the store, the slot keeps the name.
formWrites.length = 0;
const added = await addTo(addInputs[0], makeFile('ring.mp3', new TextEncoder().encode('good-audio')));
assert.equal(
	added.filter((call) => String(call.input).startsWith('/notify-sounds/sound') && call.init?.method === 'POST').length,
	1,
	'the bytes are POSTed to the sound store',
);
assert.deepEqual(
	formWrites.filter((write) => write.field.startsWith('custom1')),
	[
		{ field: 'custom1File', value: 'a'.repeat(64) + '.mp3' },
		{ field: 'custom1Name', value: 'ring' },
	],
	'the clip lands in the first slot, named after the file without its extension',
);

// It shows up in every picker under that name.
const filledTree = renderSection();
const filledItems = menuItemsOf(filledTree);
assert.equal(filledItems.length, 33, 'the clip adds one entry to each picker');
const customEntry = filledItems.find((element) => element.props['data-menu-item'] === 'custom1');
assert.ok(customEntry, 'the clip is offered by slot id');
assert.equal(menuItemLabel(customEntry), 'ring', 'and labelled with the name the user can change');

// The closed trigger reads its text from the same list. A clip has no
// `sound.<id>` dictionary entry, so looking it up by id printed the raw key.
const triggerLabels = (treeNode) => {
	const labels = [];
	walkElements(treeNode, (element) => {
		if (element.type === 'button' && element.props?.['aria-haspopup'] === 'menu') labels.push(element.children.find((child) => typeof child === 'string'));
	});
	return labels;
};
assert.ok(!triggerLabels(filledTree).some((label) => /^sound\.custom[123]$/.test(label)), 'no trigger prints a raw key for a clip slot');
form.value = { ...form.value, decisionSound: 'custom1' };
const chosenTree = renderSection();
assert.equal(triggerLabels(chosenTree)[0], 'ring', 'a trigger on a clip shows the clip name, not its id');

// A second 试听 silences the first instead of stacking on top of it.
form.value = { ...baseValue(), decisionSound: 'bell' };
scheduled.length = 0;
injected.preview('bell', 60);
const firstPreview = [...scheduled];
injected.preview('bell', 60);
assert.ok(firstPreview.length > 0, 'the first preview scheduled something');
assert.ok(firstPreview.every((node) => node.stopped === true), 'a second preview stops the first');
assert.equal(scheduled.filter((node) => node.stopped !== true).length, scheduled.length - firstPreview.length, 'and only the new batch is left sounding');

// The clip path goes through a decode, so a click that arrives before the
// first decode finishes must be dropped rather than join it.
form.value = { ...baseValue(), custom1File: 'a'.repeat(64) + '.mp3', custom1Name: 'ring' };
scheduled.length = 0;
injected.previewSound('custom1', 60);
injected.previewSound('custom1', 60);
await new Promise((resolve) => {
	setTimeout(resolve, 10);
});
assert.equal(scheduled.filter((node) => node.stopped !== true && node.buffer !== undefined).length, 1, 'two quick clicks on a clip leave one sound playing');

// Every preset is scaled to one peak, so a slider value means a single
// loudness whichever sound is selected. The peak is recomputed here
// independently of the client's own measurement.
const envelopeAt = (note, t) => {
	if (t < note.at) return 0;
	const peak = note.gain * 0.25;
	const attackEnd = note.at + 0.012;
	if (t <= attackEnd) return 0.0001 * Math.pow(peak / 0.0001, (t - note.at) / 0.012);
	const end = note.at + note.dur;
	if (t >= end) return 0;
	return peak * Math.pow(0.0001 / peak, (t - attackEnd) / (end - attackEnd));
};
const levelled = Object.entries(exports.SOUND_PRESETS).map(([id, preset]) => {
	let top = 0;
	for (let t = 0; t < 2; t += 0.002) {
		let sum = 0;
		for (const note of preset.notes) sum += envelopeAt(note, t);
		if (sum > top) top = sum;
	}
	return top * exports.PRESET_LEVEL[id];
});
assert.ok(levelled.every((peak) => peak <= 0.96), 'no preset is driven past the ceiling');

// Peak was the wrong yardstick: a square carries 3 dB more energy at the same
// peak, which is why 金币 read as louder than 完成. The correction is checked
// by comparing energy, not peaks.
const rmsRatio = (preset) => Math.max(...preset.notes.map((note) => ({
	sine: Math.SQRT1_2,
	triangle: Math.sqrt(1 / 3),
	square: 1,
}[note.type ?? 'sine'])));
const energies = Object.entries(exports.SOUND_PRESETS).map(([id, preset]) => ({
	id,
	peak: (() => {
		let top = 0;
		for (let t = 0; t < 2; t += 0.002) {
			let sum = 0;
			for (const note of preset.notes) sum += envelopeAt(note, t);
			if (sum > top) top = sum;
		}
		return top * exports.PRESET_LEVEL[id];
	})(),
}));
for (const row of energies) row.rms = row.peak * rmsRatio(exports.SOUND_PRESETS[row.id]);
const coin = energies.find((row) => row.id === 'coin');
const ding = energies.find((row) => row.id === 'ding');
assert.ok(Math.abs(20 * Math.log10(coin.rms / ding.rms)) < 1, 'a square preset lands at the same energy as a sine one');
assert.ok(coin.peak < ding.peak - 0.1, 'and it gets there with a lower peak, because the square already carries more');

// A trigger choosing it plays the stored file.
form.value = { ...form.value, decisionSound: 'custom1' };
scheduled.length = 0;
publish([['lib1', { running: true, pendingInteraction: { kind: 'approval', displayReason: '允许执行命令' } }]]);
await new Promise((resolve) => {
	setTimeout(resolve, 10);
});
assert.ok(scheduled.some((node) => node.buffer !== undefined), 'a trigger on a library clip plays through a buffer source');

// Renaming commits on blur, and only when it actually changed.
formWrites.length = 0;
const namedTree = renderSection();
let nameField;
walkElements(namedTree, (element) => {
	if (element.type === 'input' && element.props.type === 'text' && typeof element.props['aria-label'] === 'string' && element.props['aria-label'].includes('custom.nameLabel')) nameField = element;
});
assert.ok(nameField, 'each clip exposes an editable name');
assert.equal(nameField.props.defaultValue, 'ring', 'prefilled with the current name');
nameField.props.onBlur({ currentTarget: { value: '  门铃声  ' } });
assert.deepEqual(formWrites.filter((write) => write.field === 'custom1Name'), [{ field: 'custom1Name', value: '门铃声' }], 'a blurred name commits, trimmed');
formWrites.length = 0;
nameField.props.onBlur({ currentTarget: { value: '   ' } });
assert.equal(formWrites.length, 0, 'an empty name is ignored rather than written');

// The four refusals happen before anything is sent or written.
for (const [file, label] of [
	[makeFile('big.mp3', new Uint8Array(8), 4 * 1024 * 1024), 'oversized'],
	[makeFile('bad.mp3', new TextEncoder().encode('not-audio')), 'undecodable'],
	[makeFile('long.mp3', new TextEncoder().encode('long-audio')), 'over-long'],
	[makeFile('silent.mp3', new TextEncoder().encode('silent-audio')), 'silent'],
]) {
	const writesBefore = formWrites.length;
	const callsBefore = fetchCalls.length;
	await addTo(addInputs[0], file);
	assert.equal(formWrites.length, writesBefore, `an ${label} file writes nothing`);
	assert.equal(fetchCalls.length, callsBefore, `an ${label} file never reaches the store`);
}

// Three clips fill the library; the add button is disabled and the row says why.
form.value = {
	...baseValue(),
	custom1File: 'a'.repeat(64) + '.mp3',
	custom1Name: '一',
	custom2File: 'b'.repeat(64) + '.mp3',
	custom2Name: '二',
	custom3File: 'c'.repeat(64) + '.mp3',
	custom3Name: '三',
};
const fullTree = renderSection();
let addButton;
walkElements(fullTree, (element) => {
	if (element.type === 'button' && element.children?.includes('custom.add')) addButton = element;
});
assert.ok(addButton, 'the add button is there');
assert.equal(addButton.props.disabled, true, 'and disabled once three clips exist');
let limitShown = false;
walkElements(fullTree, (element) => {
	if (element.children?.[0] === 'custom.limit') limitShown = true;
});
assert.ok(limitShown, 'the row explains the limit');

// Removing a clip clears its slot, moves the trigger off it, and deletes the
// file once nothing references it.
form.value = {
	...baseValue(),
	custom1File: 'a'.repeat(64) + '.mp3',
	custom1Name: 'ring',
	decisionSound: 'custom1',
	custom2File: 'a'.repeat(64) + '.mp3',
	custom2Name: 'same file',
};
const removeTestProps = {
	useConfig: (selector) => selector(form.getSnapshot()),
	setField: injected.setField,
	preview: injected.preview,
	previewSound: injected.previewSound,
	previewLegacy: injected.previewLegacy,
	onAddSound: injected.onAddSound,
	onRemoveSound: injected.onRemoveSound,
	t: (key) => key,
};
const removeApp = mountTree(() => ReactStub.createElement(section.component, removeTestProps));
removeApp.flush();
const findRemoveButton = () => {
	let found;
	let confirmed = false;
	walkElements(removeApp.tree, (element) => {
		if (element.type !== 'button' || !Array.isArray(element.children)) return;
		if (element.children.includes('custom.remove') || element.children.includes('custom.confirmRemove')) {
			found = found ?? element;
			if (element.children.includes('custom.confirmRemove')) confirmed = true;
		}
	});
	return found === undefined ? undefined : { button: found, confirmed };
};
let removeAction = findRemoveButton();
assert.ok(removeAction, 'each clip has a remove action');
formWrites.length = 0;
const callsBeforeRemove = fetchCalls.length;
await removeAction.button.props.onClick();
removeApp.rerender();
removeApp.flush();
removeAction = findRemoveButton();
assert.equal(removeAction.confirmed, true, 'removing a clip asks for confirmation first');
assert.equal(formWrites.length, 0, 'the first click changes nothing');
await removeAction.button.props.onClick();
assert.deepEqual(
	formWrites.filter((write) => write.field.startsWith('custom1')),
	[
		{ field: 'custom1File', value: '' },
		{ field: 'custom1Name', value: '' },
	],
	'removing clears the slot',
);
assert.ok(formWrites.some((write) => write.field === 'decisionSound' && write.value === 'bell'), 'and moves the trigger back to its preset');
assert.equal(
	fetchCalls.slice(callsBeforeRemove).filter((call) => call.init?.method === 'DELETE').length,
	0,
	'a file the other slot still uses is not deleted',
);
removeApp.unmount();

form.value = {
	...baseValue(),
	custom1File: 'a'.repeat(64) + '.mp3',
	custom1Name: 'ring',
	decisionSound: 'custom1',
};
const lastApp = mountTree(() => ReactStub.createElement(section.component, removeTestProps));
lastApp.flush();
const findLastRemove = () => {
	let found;
	walkElements(lastApp.tree, (element) => {
		if (element.type === 'button' && Array.isArray(element.children)
			&& (element.children.includes('custom.remove') || element.children.includes('custom.confirmRemove'))) {
			found = found ?? element;
		}
	});
	return found;
};
const callsBeforeDelete = fetchCalls.length;
await findLastRemove().props.onClick();
lastApp.rerender();
lastApp.flush();
await findLastRemove().props.onClick();
assert.equal(
	fetchCalls.slice(callsBeforeDelete).filter((call) => call.init?.method === 'DELETE').length,
	1,
	'the last reference deletes the stored file',
);
lastApp.unmount();

// A clip no trigger uses says so, so an added-but-forgotten recording is visible.
form.value = { ...baseValue(), custom1File: 'a'.repeat(64) + '.mp3', custom1Name: 'ring' };
const unusedTree = renderSection();
let unusedShown = false;
walkElements(unusedTree, (element) => {
	if (element.children?.[0] === 'custom.unused') unusedShown = true;
});
assert.ok(unusedShown, 'an unused clip is marked as such');

// A clip whose file is gone is checked with a HEAD and reported.
const callsBeforeMissing = fetchCalls.length;
soundMissing = true;
const missingTree = renderSection();
flushEffects();
await new Promise((resolve) => {
	setTimeout(resolve, 0);
});
const missingHead = fetchCalls.slice(callsBeforeMissing).find((call) => call.init?.method === 'HEAD');
assert.ok(missingHead !== undefined, 'the check is a HEAD, not a download');
assert.equal(missingHead.init.cache, 'no-store', 'the missing-file HEAD bypasses the HTTP cache');
assert.ok(localeRegistrations[0].dicts.zh['custom.missing'] && localeRegistrations[0].dicts.en['custom.missing'], 'and the row has copy to show when it 404s');
soundMissing = false;

// A write through the section's setField reaches the form.
await injected.setField('volume', 42);
assert.deepEqual(formWrites.at(-1), { field: 'volume', value: 42 });

// --- Assertions: quiet-hours inputs and a refused permission --------------------
// A cleared time field is the control being emptied, not a value the schema can
// accept (it wants "HH:MM"): it snaps back to the accepted value instead of
// committing a write that is certain to be refused — which would report a
// baffling "save failed" on a row the user was only half-way through editing.
const timeInputs = [];
walkElements(tree, (element) => {
	if (element.type === 'input' && element.props.type === 'time') timeInputs.push(element);
});
assert.equal(timeInputs.length, 2, 'the quiet-hours row renders its two time inputs');
const writesBeforeClear = formWrites.length;
const clearedInput = { value: '' };
timeInputs[0].props.onChange({ currentTarget: clearedInput });
assert.equal(clearedInput.value, '22:00', 'a cleared time input snaps back to the accepted value');
assert.equal(formWrites.length, writesBeforeClear, 'a cleared time input writes nothing');
timeInputs[0].props.onChange({ currentTarget: { value: '23:30' } });
assert.deepEqual(formWrites.at(-1), { field: 'quietStart', value: '23:30' }, 'a usable time is committed');

// A rejected permission request is a denial by any other name: the switch must
// settle on `false` rather than leave an unhandled rejection behind and a
// toggle that claims an enable nothing will honour.
let systemNotifySwitch;
walkElements(tree, (element) => {
	if (element.type === 'button' && element.props.role === 'switch' && element.props['aria-label'] === 'systemNotify.title') systemNotifySwitch = element;
});
assert.ok(systemNotifySwitch, 'the system-notification switch rendered');
const realRequestPermission = Notification.requestPermission;
Notification.requestPermission = () => Promise.reject(new Error('denied'));
form.value = { ...baseValue() };
const writesBeforePermission = formWrites.length;
await systemNotifySwitch.props.onClick();
Notification.requestPermission = realRequestPermission;
assert.deepEqual(
	formWrites.slice(writesBeforePermission),
	[{ field: 'systemNotify', value: false }],
	'a refused permission request leaves the switch off instead of throwing',
);
// The same verdict when requestPermission throws SYNCHRONOUSLY: the throw has
// to land in the rejection path instead of escaping the handler untouched.
Notification.requestPermission = () => {
	throw new Error('denied synchronously');
};
const writesBeforeThrow = formWrites.length;
let threwFromPermission = false;
try {
	await systemNotifySwitch.props.onClick();
} catch {
	threwFromPermission = true;
}
Notification.requestPermission = realRequestPermission;
assert.equal(threwFromPermission, false, 'a synchronous throw from requestPermission does not escape');
assert.deepEqual(
	formWrites.slice(writesBeforeThrow),
	[{ field: 'systemNotify', value: false }],
	'and the switch still settles on off',
);

// --- Assertions: sub-agent alerts ----------------------------------------------
// Sub-agent sessions are invisible to the plugin unless asked for: the point
// is the user's own conversation, and a background sub-agent finishing is not
// something they want a chime for.
sessionRowsById.sub1 = { id: 'sub1', origin: 'subagent', parentId: 's1' };
form.value = { ...baseValue() };
await new Promise((resolve) => {
	setTimeout(resolve, 2100);
});
scheduled.length = 0;
publish([['sub1', { running: true, pendingInteraction: undefined }]]);
publish([['sub1', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
assert.equal(scheduled.length, 0, 'a sub-agent finishing stays silent by default');
scheduled.length = 0;
publish([['sub1', { running: true, pendingInteraction: { kind: 'approval' } }]]);
assert.equal(scheduled.length, 0, 'and so does a sub-agent decision');
// A forked conversation carries a `parentId` too and is still the user's own:
// only `origin` marks a sub-agent, exactly as DSH's own sidebar decides it.
sessionRowsById.fork1 = { id: 'fork1', parentId: 's1' };
scheduled.length = 0;
publish([['fork1', { running: false, pendingInteraction: undefined }]]);
publish([['fork1', { running: true, pendingInteraction: undefined }]]);
publish([['fork1', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
assert.ok(scheduled.length > 0, 'a forked conversation still alerts — it is the user’s own');
// Asked for, the same transitions alert like any other session.
form.value = { ...baseValue(), subagentAlerts: true };
await new Promise((resolve) => {
	setTimeout(resolve, 2100);
});
scheduled.length = 0;
publish([['sub1', { running: true, pendingInteraction: undefined }]]);
publish([['sub1', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
assert.ok(scheduled.length > 0, 'with sub-agent alerts on, a sub-agent finishing alerts normally');

// --- Assertions: update check row ------------------------------------------------
// The row asks the Host's fixed check route — a read-only query, nothing
// downloaded — and the button asks again with force. The URL is asserted
// because it is the one place this page reaches for the outside world.
const updateButtons = [];
walkElements(tree, (element) => {
	if (element.type === 'button' && Array.isArray(element.children) && element.children.includes('update.check')) updateButtons.push(element);
});
assert.equal(updateButtons.length, 1, 'the update row renders one check button');
let idleStatus = false;
walkElements(tree, (element) => {
	if (element.type === 'div' && Array.isArray(element.children) && element.children[0] === 'update.idle') idleStatus = true;
});
assert.ok(idleStatus, 'the update row starts at "not checked yet"');
fetchCalls.length = 0;
updateButtons[0].props.onClick();
assert.equal(fetchCalls.length, 1, 'checking asks the Host exactly once');
assert.equal(fetchCalls[0].input, '/notify-sounds/update/check?force=1', 'the check goes to the fixed route with force');
assert.equal(fetchCalls[0].init.method, 'GET', 'the check is a GET');

// --- Assertions: sub-agent alert scope follows the preference live ------------
// Turning sub-agent alerts off must clean existing pending records and goal
// watchers (no title mark, no repeat reminder, no delayed goal chime); turning
// them on must pick up a sub-agent decision that is already pending.
{
	form.value = { ...baseValue(), subagentAlerts: false, titleFlash: true, renotify: true, renotifyMinutes: 1 };
	document.visibilityState = 'hidden';
	focusState = true;
	sessionRowsById.subAlert = { origin: 'subagent' };
	sessionRowsById.mainAlert = { origin: 'main' };
	scheduled.length = 0;
	publish([
		['mainAlert', { running: true, pendingInteraction: undefined }],
		['subAlert', { running: true, pendingInteraction: undefined }],
	]);
	publish([
		['mainAlert', { running: true, pendingInteraction: undefined }],
		['subAlert', { running: true, pendingInteraction: { kind: 'approval', key: 'sub-1' } }],
	]);
	assert.equal(scheduled.length, 0, 'a sub-agent decision stays silent while sub-agent alerts are off');
	assert.ok(!document.title.startsWith('待处理 '), 'and leaves no title mark');

	// Turning the preference on brings the already-pending sub-agent decision
	// into the tracker immediately (title mark + repeat reminder).
	form.value = { ...form.value, subagentAlerts: true };
	notifyForm();
	assert.ok(document.title.startsWith('待处理 '), 'turning sub-agent alerts on marks the existing pending decision');
	scheduled.length = 0;
	checkAt(130000);
	assert.ok(scheduled.length > 0, 'the existing pending sub-agent decision repeats after the interval');

	// Turning it off clears the tracker, title mark, and repeat reminder.
	form.value = { ...form.value, subagentAlerts: false };
	notifyForm();
	assert.ok(!document.title.startsWith('待处理 '), 'turning sub-agent alerts off clears the title mark');
	scheduled.length = 0;
	checkAt(300000);
	assert.equal(scheduled.length, 0, 'and the pending sub-agent decision no longer repeats');

	// An unread sub-agent completion title mark is cleared when the scope turns off.
	form.value = { ...baseValue(), subagentAlerts: true, titleFlash: true, renotify: false, completionSound: 'bell' };
	sessionRowsById.subDone = { origin: 'subagent' };
	publish([['subDone', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	publish([['subDone', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
	assert.ok(document.title.startsWith('已完成 '), 'a hidden sub-agent finish marks the title when sub-agent alerts are on');
	form.value = { ...form.value, subagentAlerts: false };
	notifyForm();
	assert.ok(!document.title.startsWith('已完成 '), 'turning sub-agent alerts off clears its unread completion mark');

	// A goal watcher waiting on a sub-agent completion is cancelled when the
	// preference turns off: the goal ending later must not chime.
	form.value = { ...baseValue(), subagentAlerts: true, goalFinalOnly: true, titleFlash: false, renotify: false, completionSound: 'arc' };
	sessionRowsById.subGoal = { origin: 'subagent' };
	goalPhases.set('subGoal', 'active');
	publish([['subGoal', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	publish([['subGoal', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
	await new Promise((resolve) => { setTimeout(resolve, 60); });
	scheduled.length = 0;
	form.value = { ...form.value, subagentAlerts: false };
	notifyForm();
	goalPhases.set('subGoal', 'complete');
	await new Promise((resolve) => { setTimeout(resolve, 2200); });
	assert.equal(scheduled.length, 0, 'turning sub-agent alerts off cancels an in-flight goal watcher');
	goalPhases.clear();
	form.value = baseValue();
	notifyForm();
	document.visibilityState = 'visible';
}

// --- Assertions: visible-but-unfocused windows are not "seen" ----------------
// A visible window that lost focus is away (pageIsAway): decisions that appear
// there stay unseen and repeat, and only a focus (or visibility) event marks
// them seen and clears the title mark.
{
	form.value = { ...baseValue(), renotify: true, renotifyMinutes: 1, titleFlash: false };
	document.visibilityState = 'visible';
	focusState = false;
	sessionRowsById.pres1 = { origin: 'main' };
	publish([['pres1', { running: true, pendingInteraction: undefined }]]);
	scheduled.length = 0;
	publish([['pres1', { running: true, pendingInteraction: { kind: 'approval', key: 'pres-1' } }]]);
	scheduled.length = 0;
	checkAt(130000);
	assert.ok(scheduled.length > 0, 'a decision in a visible but unfocused window is unseen and repeats after the interval');

	form.value = { ...baseValue(), renotify: true, renotifyMinutes: 1, titleFlash: true };
	document.visibilityState = 'hidden';
	focusState = false;
	sessionRowsById.pres2 = { origin: 'main' };
	publish([['pres2', { running: true, pendingInteraction: undefined }]]);
	publish([['pres2', { running: true, pendingInteraction: { kind: 'approval', key: 'pres-2' } }]]);
	assert.ok(document.title.startsWith('待处理 '), 'a hidden page with a pending decision shows the title mark');
	// The window becomes visible and focused; only the focus event is delivered.
	document.visibilityState = 'visible';
	focusState = true;
	dispatchWindowEvent('focus');
	assert.ok(!document.title.startsWith('待处理 '), 'the window focus event clears the title mark');
	scheduled.length = 0;
	checkAt(400000);
	assert.equal(scheduled.length, 0, 'and marks the pending decision seen');

	// Blurring a visible window makes it away again; a new decision is unseen.
	focusState = false;
	dispatchWindowEvent('blur');
	sessionRowsById.pres3 = { origin: 'main' };
	publish([['pres3', { running: true, pendingInteraction: undefined }]]);
	publish([['pres3', { running: true, pendingInteraction: { kind: 'approval', key: 'pres-3' } }]]);
	scheduled.length = 0;
	checkAt(500000);
	assert.ok(scheduled.length > 0, 'after a window blur a new visible-but-unfocused decision repeats');
	form.value = baseValue();
	notifyForm();
	document.visibilityState = 'visible';
	focusState = true;
	scheduled.length = 0;
}

// --- Assertions: DSH 0.4 review cards and republished requests are not new ----
{
	form.value = { ...baseValue(), questionSound: 'chime', decisionSound: 'bell', titleFlash: true, renotify: true, renotifyMinutes: 1 };
	document.visibilityState = 'hidden';
	focusState = false;
	sessionRowsById.review1 = { origin: 'main' };
	const baseline = { running: false, pendingInteraction: undefined, completionUnread: false };
	publish([['review1', baseline]]);
	scheduled.length = 0;
	// A read-only review card for an already-settled question carries `review`.
	publish([['review1', {
		...baseline,
		pendingInteraction: { kind: 'question', key: 'review-card', review: [{ answers: ['yes'] }] },
	}]]);
	assert.equal(scheduled.length, 0, 'opening a settled question in read-only review does not chime');
	assert.ok(!document.title.startsWith('待处理 '), 'and does not leave a pending title mark');

	// The same live request hidden and revealed again keeps its key: ring once.
	const liveQuestion = { kind: 'question', key: 'live-question-1' };
	scheduled.length = 0;
	publish([['review1', { ...baseline, pendingInteraction: liveQuestion }]]);
	assert.ok(scheduled.length > 0, 'a real pending question rings once');
	publish([['review1', { ...baseline, pendingInteraction: undefined }]]);
	scheduled.length = 0;
	publish([['review1', { ...baseline, pendingInteraction: liveQuestion }]]);
	assert.equal(scheduled.length, 0, 'hiding and revealing the same pending question does not ring again');
	// A replacement request uses a new key and does ring (another session, so
	// the per-session retrigger cooldown does not mask the key check).
	sessionRowsById.review2 = { origin: 'main' };
	scheduled.length = 0;
	publish([
		['review1', { ...baseline, pendingInteraction: undefined }],
		['review2', { ...baseline, pendingInteraction: { kind: 'question', key: 'live-question-2' } }],
	]);
	assert.ok(scheduled.length > 0, 'a replacement request still rings');

	// A completion while the master switch is off is not queued as unread news.
	form.value = { ...baseValue(), enabled: false, titleFlash: true, completionSound: 'arc' };
	sessionRowsById.dis1 = { origin: 'main' };
	publish([['dis1', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	scheduled.length = 0;
	publish([['dis1', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
	assert.equal(scheduled.length, 0, 'the disabled master switch mutes the completion');
	form.value = { ...form.value, enabled: true };
	notifyForm();
	assert.ok(!document.title.startsWith('已完成 '), 'and re-enabling does not surface a completion from the disabled period');

	form.value = baseValue();
	notifyForm();
	document.visibilityState = 'visible';
	focusState = true;
	scheduled.length = 0;
}

// --- Assertions: pending interaction seen state across hide/reveal ------------
{
	form.value = { ...baseValue(), questionSound: 'chime', decisionSound: 'bell', renotify: true, renotifyMinutes: 1, titleFlash: false };
	document.visibilityState = 'visible';
	focusState = true;

	// (i) An initially present keyed question is part of the silent baseline:
	// hiding and revealing it while away neither rings nor re-arms reminders.
	const savedRenotifyChecker = renotifyChecker;
	let baselineSnapshot = new Map([
		['init1', { running: false, pendingInteraction: { kind: 'question', key: 'init-q', questions: [{ question: '继续吗？' }] }, completionUnread: false }],
	]);
	const baselineListeners = new Set();
	const baselineDisposers = [];
	const baselineCtx = {
		effect(fn) {
			const dispose = fn();
			assert.equal(typeof dispose, 'function', 'local watcher effect returns a disposer');
			baselineDisposers.push(dispose);
			return dispose;
		},
		locale: ctx.locale,
		configForms: ctx.configForms,
		slots: {
			inject(key, callback) {
				const dispose = callback();
				return typeof dispose === 'function' ? dispose : () => {};
			},
			register() {
				return () => {};
			},
		},
		uiSession: {
			sessionStatus: {
				getSnapshot: () => baselineSnapshot,
				subscribe(listener) {
					baselineListeners.add(listener);
					return () => baselineListeners.delete(listener);
				},
			},
		},
		sessions: ctx.sessions,
	};
	const publishBaseline = (rows) => {
		baselineSnapshot = new Map(rows);
		for (const listener of [...baselineListeners]) listener();
	};
	sessionRowsById.init1 = { origin: 'main' };
	globalThis.localStorage = undefined;
	globalThis.BroadcastChannel = undefined;
	exports.apply(baselineCtx);
	scheduled.length = 0;
	document.visibilityState = 'hidden';
	focusState = false;
	publishBaseline([['init1', { running: false, pendingInteraction: undefined, completionUnread: false }]]);
	publishBaseline([['init1', { running: false, pendingInteraction: { kind: 'question', key: 'init-q', questions: [{ question: '继续吗？' }] }, completionUnread: false }]]);
	assert.equal(scheduled.length, 0, 'hide/reveal of an initially present keyed question does not ring');
	checkAt(130000);
	assert.equal(scheduled.length, 0, 'and does not re-arm its repeat reminder');
	for (const dispose of [...baselineDisposers].reverse()) dispose();
	renotifyChecker = savedRenotifyChecker;
	document.visibilityState = 'visible';
	focusState = true;
	scheduled.length = 0;

	// (ii) A decision seen while visible/focused stays seen through hide/reveal.
	sessionRowsById.seen1 = { origin: 'main' };
	publish([['seen1', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	scheduled.length = 0;
	publish([['seen1', { running: true, pendingInteraction: { kind: 'approval', key: 'seen-q' }, completionUnread: false }]]);
	assert.ok(scheduled.length > 0, 'a new keyed decision rings');
	scheduled.length = 0;
	document.visibilityState = 'hidden';
	focusState = false;
	publish([['seen1', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	publish([['seen1', { running: true, pendingInteraction: { kind: 'approval', key: 'seen-q' }, completionUnread: false }]]);
	assert.equal(scheduled.length, 0, 'revealing an already-seen key while away does not ring again');
	checkAt(130000);
	assert.equal(scheduled.length, 0, 'and does not restart its repeat reminder');

	// A decision first marked seen on return (onPresence) is remembered too.
	sessionRowsById.seen2 = { origin: 'main' };
	publish([['seen2', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	scheduled.length = 0;
	publish([['seen2', { running: true, pendingInteraction: { kind: 'approval', key: 'seen-on-return' }, completionUnread: false }]]);
	assert.ok(scheduled.length > 0, 'an unseen keyed decision rings while away');
	scheduled.length = 0;
	document.visibilityState = 'visible';
	focusState = true;
	dispatchDocumentEvent('visibilitychange');
	document.visibilityState = 'hidden';
	focusState = false;
	publish([['seen2', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	publish([['seen2', { running: true, pendingInteraction: { kind: 'approval', key: 'seen-on-return' }, completionUnread: false }]]);
	assert.equal(scheduled.length, 0, 'a decision seen on return does not ring again when revealed');
	checkAt(200000);
	assert.equal(scheduled.length, 0, 'nor remind after the interval');

	// (iii) A replacement request carries a new key: it does not inherit the
	// old key's seen state and still rings/reminds as a new request.
	sessionRowsById.new1 = { origin: 'main' };
	publish([['new1', { running: false, pendingInteraction: undefined, completionUnread: false }]]);
	scheduled.length = 0;
	publish([['new1', { running: false, pendingInteraction: { kind: 'approval', key: 'new-q' }, completionUnread: false }]]);
	assert.ok(scheduled.length > 0, 'a new key still rings while away');
	scheduled.length = 0;
	checkAt(130000);
	assert.ok(scheduled.length > 0, 'and still reminds after the interval');
	scheduled.length = 0;
	publish([['seen1', { running: true, pendingInteraction: { kind: 'approval', key: 'replacement-q' }, completionUnread: false }]]);
	scheduled.length = 0;
	checkAt(250000);
	assert.ok(scheduled.length > 0, 'a replacement key does not inherit the seen state of the previous request');

	form.value = baseValue();
	notifyForm();
	document.visibilityState = 'visible';
	focusState = true;
	scheduled.length = 0;
}

// --- Assertions: previews never cancel real alerts ----------------------------
{
	form.value = { ...baseValue(), decisionSound: 'bell' };
	const engine = globalThis.window.AudioContext._lastInstance;
	assert.ok(engine, 'the audio engine exists for preview/alert checks');
	engine.state = 'running';
	sessionRowsById.prev1 = { origin: 'main' };
	scheduled.length = 0;
	publish([['prev1', { running: true, pendingInteraction: { kind: 'approval', key: 'prev-1' } }]]);
	const alertNodes = scheduled.slice();
	assert.ok(alertNodes.length > 0, 'the real alert scheduled a sound');
	assert.ok(alertNodes.every((node) => node.stopped !== true), 'the alert sound is playing');
	injected.preview('bell', 60);
	assert.ok(alertNodes.every((node) => node.stopped !== true), 'a preview does not stop a real alert');
	const previewNodes = scheduled.slice(alertNodes.length);
	assert.ok(previewNodes.length > 0, 'the preview scheduled its own sound');
	injected.preview('bell', 60);
	assert.ok(alertNodes.every((node) => node.stopped !== true), 'a second preview still leaves the real alert playing');
	assert.ok(previewNodes.every((node) => node.stopped === true), 'while a second preview silences the first preview');

	// A real alert's async custom decode is not cancelled by a preview token.
	const slowFile = 'c'.repeat(64) + '.mp3';
	form.value = { ...baseValue(), decisionSound: 'custom1', custom1File: slowFile, custom1Name: 'slow' };
	const originalFetch = globalThis.fetch;
	let releaseGet;
	let getStarted = false;
	globalThis.fetch = (input, init) => {
		if (String(input).startsWith('/notify-sounds/sound') && (init?.method ?? 'GET') === 'GET' && String(input).includes(encodeURIComponent(slowFile))) {
			getStarted = true;
			return new Promise((resolve) => {
				releaseGet = () => resolve({ ok: true, arrayBuffer: () => Promise.resolve(new TextEncoder().encode('good-audio').buffer) });
			});
		}
		return originalFetch(input, init);
	};
	sessionRowsById.prev2 = { origin: 'main' };
	scheduled.length = 0;
	publish([['prev2', { running: true, pendingInteraction: { kind: 'approval', key: 'prev-2' } }]]);
	assert.equal(getStarted, true, 'the real alert started fetching its custom sound');
	injected.preview('bell', 60);
	releaseGet();
	await new Promise((resolve) => { setTimeout(resolve, 10); });
	assert.ok(scheduled.some((node) => node.buffer !== undefined), 'the real alert decode still plays after a preview token bump');
	globalThis.fetch = originalFetch;

	// Suspending the context while a custom clip is decoding drops the clip
	// instead of scheduling it on the frozen timeline for a later burst.
	const suspendFile = 'f'.repeat(64) + '.mp3';
	form.value = { ...baseValue(), decisionSound: 'custom1', custom1File: suspendFile, custom1Name: 'suspend' };
	let releaseSuspendGet;
	let suspendGetStarted = false;
	globalThis.fetch = (input, init) => {
		if (String(input).includes(encodeURIComponent(suspendFile)) && (init?.method ?? 'GET') === 'GET') {
			suspendGetStarted = true;
			return new Promise((resolve) => {
				releaseSuspendGet = () => resolve({ ok: true, arrayBuffer: () => Promise.resolve(new TextEncoder().encode('good-audio').buffer) });
			});
		}
		return originalFetch(input, init);
	};
	sessionRowsById.prevSuspend = { origin: 'main' };
	scheduled.length = 0;
	publish([['prevSuspend', { running: true, pendingInteraction: { kind: 'approval', key: 'prev-suspend' } }]]);
	assert.equal(suspendGetStarted, true, 'the suspend test started its custom clip fetch');
	engine.state = 'suspended';
	releaseSuspendGet();
	await new Promise((resolve) => { setTimeout(resolve, 10); });
	assert.equal(scheduled.length, 0, 'a clip whose context suspended during decode is dropped, not parked');
	engine.state = 'running';
	globalThis.fetch = originalFetch;
	form.value = { ...baseValue(), decisionSound: 'custom1', custom1File: slowFile, custom1Name: 'slow' };

	// Consecutive cached previews leave only the newest one sounding, and
	// cached previews while suspended are dropped instead of stacked.
	scheduled.length = 0;
	injected.previewSound('custom1', 60);
	injected.previewSound('custom1', 60);
	await new Promise((resolve) => { setTimeout(resolve, 10); });
	assert.equal(scheduled.filter((node) => node.buffer !== undefined && node.stopped !== true).length, 1, 'consecutive cached previews leave one sound playing');
	engine.state = 'suspended';
	scheduled.length = 0;
	injected.previewSound('custom1', 60);
	injected.previewSound('custom1', 60);
	assert.equal(scheduled.length, 0, 'cached previews while suspended do not stack');
	engine.state = 'running';

	// Previews while suspended are dropped rather than queued onto resume().
	engine.state = 'suspended';
	scheduled.length = 0;
	injected.preview('bell', 60);
	injected.preview('bell', 60);
	await new Promise((resolve) => { setTimeout(resolve, 10); });
	assert.equal(scheduled.length, 0, 'previews while suspended are dropped, not queued');
	engine.state = 'running';

	// A legacy inline custom sound displays as Custom in the picker and
	// previews the same payload playback would use.
	form.value = { ...baseValue(), decisionSound: 'custom', customDecisionFile: '', customSound: btoa('good-audio'), customSoundName: 'old.mp3' };
	const legacyTree = renderSection();
	assert.equal(triggerLabels(legacyTree)[0], 'sound.custom', 'the legacy custom picker shows Custom instead of a fallback preset');
	const legacyItems = menuItemsOf(legacyTree);
	assert.equal(legacyItems.filter((element) => element.props['data-menu-item'] === 'custom').length, 3, 'the legacy custom option is offered by every picker');
	let legacyPreview;
	walkElements(legacyTree, (element) => {
		if (element.type === 'button' && element.props['aria-label'] === 'decision.title · preview') legacyPreview = element;
	});
	assert.ok(legacyPreview, 'the legacy custom picker has a preview button');
	scheduled.length = 0;
	legacyPreview.props.onClick();
	await new Promise((resolve) => { setTimeout(resolve, 10); });
	assert.ok(scheduled.some((node) => node.buffer !== undefined), 'previewing legacy custom plays its payload like playback');
	form.value = baseValue();
	notifyForm();
}

// --- Assertions: system notification default hint and retry after failure ----
{
	form.value = { ...baseValue(), updateAutoCheck: false, systemNotify: false };
	const realNotification = globalThis.Notification;
	Notification.permission = 'default';
	const defaultTree = renderSection();
	let defaultHint = false;
	let defaultSwitch;
	walkElements(defaultTree, (element) => {
		if (element.type === 'div' && element.props.id?.endsWith('-hint') && element.children?.includes('systemNotify.default')) defaultHint = true;
		if (element.type === 'button' && element.props.role === 'switch' && element.props['aria-label'] === 'systemNotify.title') defaultSwitch = element;
	});
	assert.ok(defaultHint, 'default notification permission shows a hint');
	assert.ok(defaultSwitch && defaultSwitch.props.disabled !== true, 'the switch stays usable while permission is default');

	// Make notification construction fail while the watcher tries to show one.
	Notification.permission = 'granted';
	const originalWarn = console.warn;
	const warnings = [];
	console.warn = (...args) => warnings.push(args);
	globalThis.Notification = class {
		static permission = 'granted';
		constructor() { throw new Error('toast construction failed'); }
		static requestPermission() { return Promise.resolve('granted'); }
	};
	form.value = { ...baseValue(), updateAutoCheck: false, systemNotify: true };
	document.visibilityState = 'hidden';
	sessionRowsById.sysFail = { origin: 'main' };
	publish([['sysFail', { running: true, pendingInteraction: undefined }]]);
	publish([['sysFail', { running: true, pendingInteraction: { kind: 'approval', key: 'sys-fail' } }]]);
	console.warn = originalWarn;
	globalThis.Notification = realNotification;
	Notification.permission = 'granted';

	form.value = { ...baseValue(), updateAutoCheck: false, systemNotify: false };
	const retryTree = renderSection();
	let retryHint = false;
	let retrySwitch;
	walkElements(retryTree, (element) => {
		if (element.type === 'div' && element.children?.includes('systemNotify.retry')) retryHint = true;
		if (element.type === 'button' && element.props.role === 'switch' && element.props['aria-label'] === 'systemNotify.title') retrySwitch = element;
	});
	assert.ok(retryHint, 'a construction failure shows the retry hint');
	assert.ok(retrySwitch && retrySwitch.props.disabled !== true, 'a construction failure does not permanently disable the switch');
	const writesBeforeRetry = formWrites.length;
	await retrySwitch.props.onClick();
	assert.ok(
		formWrites.slice(writesBeforeRetry).some((write) => write.field === 'systemNotify' && write.value === true),
		'turning the switch back on retries permission and enables notifications',
	);

	// A later successful construction clears the failure flag for the row.
	form.value = { ...baseValue(), updateAutoCheck: false, systemNotify: true };
	document.visibilityState = 'hidden';
	sessionRowsById.sysOk = { origin: 'main' };
	publish([['sysOk', { running: true, pendingInteraction: undefined }]]);
	publish([['sysOk', { running: true, pendingInteraction: { kind: 'approval', key: 'sys-ok' } }]]);
	const afterRecovery = renderSection();
	let grantedHint = false;
	walkElements(afterRecovery, (element) => {
		if (element.type === 'div' && element.children?.includes('systemNotify.granted')) grantedHint = true;
	});
	assert.ok(grantedHint, 'a successful notification construction clears the failure state');

	// A mounted settings page updates its notification hint as failures and
	// successes happen, without waiting for an unrelated form re-render.
	const uiProps = {
		useConfig: (selector) => selector(form.getSnapshot()),
		setField: injected.setField,
		preview: injected.preview,
		previewSound: injected.previewSound,
		previewLegacy: injected.previewLegacy,
		onAddSound: injected.onAddSound,
		onRemoveSound: injected.onRemoveSound,
		t: (key) => key,
	};
	form.value = { ...baseValue(), updateAutoCheck: false, systemNotify: true };
	const reactiveApp = mountTree(() => ReactStub.createElement(section.component, uiProps));
	reactiveApp.flush();
	const hintKeyOf = () => {
		let key;
		walkElements(reactiveApp.tree, (element) => {
			if (element.type === 'div' && typeof element.props.id === 'string' && element.props.id.endsWith('-hint')
				&& typeof element.children?.[0] === 'string' && element.children[0].startsWith('systemNotify.')) {
				key = element.children[0];
			}
		});
		return key;
	};
	const failingNotification = globalThis.Notification;
	globalThis.Notification = class {
		static permission = 'granted';
		constructor() { throw new Error('reactive failure'); }
		static requestPermission() { return Promise.resolve('granted'); }
	};
	sessionRowsById.sysReactiveFail = { origin: 'main' };
	publish([['sysReactiveFail', { running: true, pendingInteraction: undefined }]]);
	publish([['sysReactiveFail', { running: true, pendingInteraction: { kind: 'approval', key: 'reactive-fail' } }]]);
	reactiveApp.flush();
	assert.equal(hintKeyOf(), 'systemNotify.retry', 'an in-page notification construction failure updates the hint live');
	globalThis.Notification = failingNotification;
	Notification.permission = 'granted';
	sessionRowsById.sysReactiveOk = { origin: 'main' };
	publish([['sysReactiveOk', { running: true, pendingInteraction: undefined }]]);
	publish([['sysReactiveOk', { running: true, pendingInteraction: { kind: 'approval', key: 'reactive-ok' } }]]);
	reactiveApp.flush();
	assert.equal(hintKeyOf(), 'systemNotify.granted', 'a later success clears the retry hint live');
	reactiveApp.unmount();
	form.value = baseValue();
	notifyForm();
	document.visibilityState = 'visible';
}

// --- BUG-1 regression: the daily check chain -----------------------------------
// The tick returned early when the preference was off, and that return skipped
// the reschedule after it: turning the switch off once — or merely loading the
// page with it off — ended the chain for good, while the row went on promising
// "at most one quiet check a day". Firing the captured first tick is the only
// way to observe a chain that reschedules itself; this runs while the plugin
// is still mounted so the effect owns the timer it reschedules.
{
	form.value.updateAutoCheck = false;
	const scheduled = longTimers.length;
	const fetchesBefore = fetchCalls.length;
	longTimers[0].fn();
	const asked = fetchCalls.slice(fetchesBefore).filter((call) => call.input.includes('/update/check'));
	assert.equal(asked.length, 0, 'a tick with the preference off reaches no registry');
	assert.equal(longTimers.length, scheduled + 1, 'and the next check is still scheduled');
	assert.equal(longTimers.at(-1).ms, 24 * 60 * 60 * 1000, 'a day out, not a minute');
	assert.equal(longTimers.at(-1).cleared, false, 'the rescheduled daily timer is live while mounted');
	form.value.updateAutoCheck = true;
}

// --- Assertions: BUG-1 regression — suspended AudioContext -------------------
// A suspended context has a frozen currentTime; scheduling on it parks
// sources that all fire at once when resumed (the "phantom burst" bug).
// A browser's resume() before a gesture stays pending forever, so a trigger
// while suspended is dropped, never queued onto that promise: old alerts must
// not all replay when a later gesture finally resolves resume().
{
	// Clean form state so the trigger is not suppressed by an earlier test.
	form.value = { ...baseValue() };
	const engine = globalThis.window.AudioContext._lastInstance;
	assert.ok(engine, 'the audio engine exists from earlier tests');

	// ① Suspend the context and make resume() stay pending until we resolve it.
	engine.state = 'suspended';
	let resolveResume;
	let resumeCalls = 0;
	const pendingResume = new Promise((resolve) => { resolveResume = resolve; });
	const origResume = engine.resume.bind(engine);
	engine.resume = () => {
		resumeCalls += 1;
		return pendingResume.then(() => { engine.state = 'running'; });
	};
	scheduled.length = 0;
	publish([['sus1', { pendingInteraction: { kind: 'question', question: 'Q?' } }]]);
	assert.equal(scheduled.length, 0, 'nothing is scheduled while the context is suspended');
	assert.equal(resumeCalls, 0, 'a trigger does not even ask a suspended context to resume');

	// ② Resolving the pending resume must not replay the dropped alert.
	resolveResume();
	await new Promise((r) => setTimeout(r, 10));
	assert.equal(scheduled.length, 0, 'an old alert is not queued onto a pending resume()');

	// ③ The unlock effect calls resume() on first pointerdown, and its
	//    listeners are cleaned up when the effect is disposed.
	engine.state = 'suspended';
	let unlockResumes = 0;
	engine.resume = () => {
		unlockResumes += 1;
		engine.state = 'running';
		return Promise.resolve();
	};
	// Dispatch a synthetic pointerdown through the fake DOM's listener map.
	dispatchDocumentEvent('pointerdown');
	assert.ok(unlockResumes > 0, 'the unlock effect calls resume() on pointerdown');
	engine.resume = origResume;
	// Once unlocked, the next trigger plays normally.
	scheduled.length = 0;
	publish([['sus2', { pendingInteraction: { kind: 'question', question: 'Q?' } }]]);
	assert.ok(scheduled.length > 0, 'a new alert after the gesture plays');
	await new Promise((r) => setTimeout(r, 0));

	// ③b A preview clicked in the SAME gesture that is still resuming waits
	//     for that resume instead of being dropped as "not running yet".
	engine.state = 'running';
	scheduled.length = 0;
	injected.preview('chime', 60);
	const chimeNodeCount = scheduled.length;
	engine.state = 'suspended';
	let releaseGestureResume;
	let gestureResumes = 0;
	engine.resume = () => {
		gestureResumes += 1;
		return new Promise((resolve) => {
			releaseGestureResume = () => {
				engine.state = 'running';
				resolve();
			};
		});
	};
	scheduled.length = 0;
	dispatchDocumentEvent('pointerdown');
	injected.preview('bell', 60);
	assert.equal(gestureResumes, 1, 'the gesture starts one resume');
	assert.equal(scheduled.length, 0, 'the preview waits while the gesture resume is pending');
	releaseGestureResume();
	await new Promise((r) => setTimeout(r, 10));
	assert.ok(scheduled.length > 0, 'the preview plays once the gesture resume settles');

	// A newer preview supersedes the earlier preview still awaiting resume.
	engine.state = 'suspended';
	let releaseGestureResume2;
	engine.resume = () => new Promise((resolve) => {
		releaseGestureResume2 = () => {
			engine.state = 'running';
			resolve();
		};
	});
	scheduled.length = 0;
	dispatchDocumentEvent('keydown');
	injected.preview('bell', 60);
	injected.preview('chime', 60);
	releaseGestureResume2();
	await new Promise((r) => setTimeout(r, 10));
	assert.equal(scheduled.length, chimeNodeCount, 'only the latest preview plays after the shared resume');
	engine.resume = origResume;
	engine.state = 'running';

	// ④ Cleanup: dispose the plugin's effects (fiber teardown), then verify
	//    the unlock listener is gone — pointerdown should no longer call resume.
	const beforeDispose = unlockResumes;
	const lastDailyTimer = longTimers.at(-1);
	for (const dispose of effects) dispose();
	dispatchDocumentEvent('pointerdown');
	assert.equal(unlockResumes, beforeDispose, 'the unlock listener is removed after the effect is disposed');
	assert.equal(lastDailyTimer.cleared, true, 'disposing the plugin clears the daily update timer');
}

// --- The update copy: one command shape, one destination -----------------------
// A user's only contact with the updater is this row, and every install
// instruction in it gets pasted into a package manager. These assertions pin
// the two things that were already wrong once: the destination (the desktop
// plugin manager is a SIDEBAR panel, not a Settings page) and the version pin
// (a release younger than pnpm's `minimumReleaseAge` window resolves back to
// the previous one when the command names only the package).
{
	const dict = localeRegistrations[0].dicts;
	const fullWidthStop = /[：，。；！？（）]/;
	for (const [key, value] of Object.entries(dict.en)) {
		assert.ok(!fullWidthStop.test(String(value)), `the English copy for "${key}" carries no full-width punctuation`);
	}
	// Both locales, every route, one pinned specifier.
	for (const locale of ['zh', 'en']) {
		for (const key of ['update.desktopGuidance', 'update.webGuidance', 'update.webGuidancePlain']) {
			assert.ok(dict[locale][key].includes('dsh-plugin-notify-sounds@{version}'), `${locale} ${key} pins the version`);
		}
	}
	// The desktop destination is the sidebar panel titled 插件. There is no
	// "Settings → Plugins" page: the plugin manager registers a
	// `sidebar.panellist` entry, and Settings only hosts the built-in list.
	for (const locale of ['zh', 'en']) {
		assert.ok(!dict[locale]['update.desktopGuidance'].includes('设置 → 插件'), `${locale} does not send desktop users to a Settings page`);
		assert.ok(!dict[locale]['update.desktopGuidance'].includes('Settings → Plugins'), `${locale} does not send desktop users to a Settings page`);
	}
	assert.ok(dict.zh['update.desktopGuidance'].includes('左侧栏「插件」'), 'the Chinese guidance names the sidebar panel');
	assert.ok(dict.zh['update.desktopGuidance'].includes('添加插件'), 'and the button to press once there');
	assert.ok(dict.zh['update.versionPinned'].includes('24 小时'), 'a separate line explains why the version has to be pinned');
	assert.ok(dict.en['update.versionPinned'].includes('24 hours'), 'in English too');

	// The self-installer's copy is gone, not merely unreferenced. A dead key is
	// how the last round of dead UI stayed alive: nothing failed, so nothing
	// was deleted.
	const dead = ['update.apply', 'update.updating', 'update.doneDetail', 'update.applyFailed', 'update.retry', 'update.reinstall'];
	for (const key of dead) {
		assert.equal(dict.zh[key], undefined, `"${key}" no longer exists in zh`);
		assert.equal(dict.en[key], undefined, `"${key}" no longer exists in en`);
	}
	assert.ok(!Object.keys(dict.zh).some((key) => key.startsWith('update.stage.')), 'no stage words survive the installer that described them');

	// The failures the row can actually describe now.
	for (const key of ['update.failedDetail', 'update.failedRoute', 'update.failedNetwork', 'update.failedSources', 'update.currentUnknown', 'update.webGuidancePlain', 'custom.unreadable']) {
		assert.ok(typeof dict.zh[key] === 'string' && typeof dict.en[key] === 'string', `"${key}" exists in both dictionaries`);
	}

	// What the user reads, substituted exactly the way the row substitutes it.
	const t = ctx.locale.bind('notify-sounds');
	const filled = t('update.desktopGuidance', { version: '1.8.6' });
	assert.ok(filled.includes('dsh-plugin-notify-sounds@1.8.6'), 'the rendered command carries a bare version');
	assert.ok(!filled.includes('@v1.8.6'), 'and never the display prefix');
	assert.ok(filled.includes('重启 DSH'), 'and still ends with the restart step');

	// The install instruction has exactly two triggers. The second one is the
	// whole point of the "unregistered" prompt: a tree that updated itself in
	// place has the new files and the old lockfile record, so the row has to
	// tell it what to reinstall — pointing at steps it never renders was the
	// bug this pins down.
	assert.equal(exports.installTargetVersion({ updateAvailable: true, latest: '9.9.9', current: '1.8.6' }, true), '9.9.9', 'a newer version is the install target');
	assert.equal(exports.installTargetVersion({ updateAvailable: false, unregistered: true, current: '1.8.6' }, true), '1.8.6', 'an unregistered install re-installs the version already on disk');
	assert.equal(exports.installTargetVersion({ updateAvailable: true, latest: '9.9.9', unregistered: true, current: '1.8.6' }, true), '9.9.9', 'and the newer version wins when both apply');
	assert.equal(exports.installTargetVersion({ updateAvailable: false, unregistered: false, current: '1.8.6' }, true), undefined, 'a plain up-to-date install shows no install steps');
	assert.equal(exports.installTargetVersion({ ok: false, current: undefined }, false), undefined, 'a failed check with no current version has nothing to name');
	assert.equal(exports.installTargetVersion({ unregistered: true, current: undefined }, false), undefined, 'and neither does an unregistered install with no readable version');
	assert.equal(exports.installTargetVersion(undefined, false), undefined, 'nothing is named before an answer arrives');
}

// --- A3 regression: the peak scan visits every sample --------------------------
// A strided scan aliases against content near fs/8: with a stride of 8, a peak
// that lands off every 8th index is never seen, the gain comes out too large and
// the custom sound plays hot. One off-grid sample is enough to tell the two
// scans apart.
{
	const samples = new Float32Array(64).fill(0.01);
	samples[13] = 0.9;
	const gain = exports.normalizedGain({ numberOfChannels: 1, getChannelData: () => samples });
	// `Math.fround`: the buffer holds the Float32 rounding of 0.9, and the gain
	// is derived from what was actually stored.
	assert.equal(gain, Math.min(1 / Math.fround(0.9), 4), 'the peak is found off the stride grid');
	const quiet = new Float32Array(16).fill(0.00001);
	assert.equal(exports.normalizedGain({ numberOfChannels: 1, getChannelData: () => quiet }), 1, 'a near-silent file is not boosted at all');
	const loud = new Float32Array(16).fill(2);
	assert.equal(exports.normalizedGain({ numberOfChannels: 1, getChannelData: () => loud }), 0.5, 'and a loud one is brought down toward full scale');
}

// --- BUG-2 regression: one page speaks, the others stay silent ------------------
// Two tabs (or two windows) of the same GUI are two subscribers to the same
// session facts: without an election, one decision rings twice, raises two
// system notifications and reminds twice. The election rests on a shared claim,
// so a stubbed storage is enough to run two real "pages" against each other.
{
	const store = new Map();
	const peers = new Set();
	globalThis.localStorage = {
		getItem: (key) => (store.has(key) ? store.get(key) : null),
		setItem: (key, value) => void store.set(key, String(value)),
		removeItem: (key) => void store.delete(key),
	};
	globalThis.BroadcastChannel = class {
		constructor() {
			this.onmessage = null;
			peers.add(this);
		}
		postMessage(data) {
			for (const peer of peers) if (peer !== this) peer.onmessage?.({ data });
		}
		close() {
			peers.delete(this);
		}
	};
	const first = exports.createAlertLeader();
	let leaderPromotions = 0;
	const second = exports.createAlertLeader(() => { leaderPromotions += 1; });
	assert.equal(first.isLeader(), true, 'the first page takes the role');
	assert.equal(second.isLeader(), false, 'a second page of the same GUI stays silent');
	assert.equal(leaderPromotions, 0, 'a follower does not fire the leader callback');
	second.refresh();
	assert.equal(second.isLeader(), false, 'refreshing while the claim is fresh does not steal it');
	first.dispose();
	assert.equal(second.isLeader(), true, 'a channel release broadcast lets the survivor take over immediately');
	assert.equal(leaderPromotions, 1, 'becoming the leader fires the callback once for resync');
	assert.ok(store.get('dsh-notify-sounds:leader').length > 0, 'and the new leader writes its claim');
	second.dispose();
	// A holder that died — closed, crashed, frozen — leaves a claim nobody
	// refreshes, and that is what the next page takes over.
	store.set('dsh-notify-sounds:leader', JSON.stringify({ id: 'gone', at: Date.now() - 60_000 }));
	const third = exports.createAlertLeader();
	assert.equal(third.isLeader(), true, 'a stale claim is taken over rather than silencing every page forever');
	store.set('dsh-notify-sounds:leader', JSON.stringify({ id: 'someone-else', at: Date.now() }));
	third.refresh();
	assert.equal(third.isLeader(), false, 'while a fresh claim by another page is respected');
	third.dispose();
	// Storage-only: no BroadcastChannel, same-origin pages still elect one
	// leader, and the survivor takes over via refresh/polling after a release.
	store.clear();
	globalThis.BroadcastChannel = undefined;
	const intervalsBefore = intervals.size;
	const firstOnly = exports.createAlertLeader();
	const secondOnly = exports.createAlertLeader();
	assert.equal(firstOnly.isLeader(), true, 'storage-only: the first page leads');
	assert.equal(secondOnly.isLeader(), false, 'storage-only: the second page stays silent');
	assert.ok(intervals.size >= intervalsBefore + 2, 'storage-only: both pages keep their heartbeat polling timer');
	firstOnly.dispose();
	assert.equal(store.has('dsh-notify-sounds:leader'), false, 'storage-only: dispose releases the stored claim');
	assert.equal(secondOnly.isLeader(), false, 'storage-only: the survivor waits for its poll');
	secondOnly.refresh();
	assert.equal(secondOnly.isLeader(), true, 'storage-only: the next poll takes over');
	secondOnly.dispose();
	// Storage that is readable but rejects writes (private mode / quota full)
	// must not leave every page a follower: the probe rejects it, so each page
	// leads itself just like a page without storage.
	const failingStorage = {
		getItem: () => null,
		setItem: () => { throw new Error('quota'); },
		removeItem: () => {},
	};
	globalThis.localStorage = failingStorage;
	const failedClaim = exports.createAlertLeader();
	assert.equal(failedClaim.isLeader(), true, 'unwritable storage falls back to leading itself');
	failedClaim.refresh();
	assert.equal(failedClaim.isLeader(), true, 'and a retry stays leading itself');
	failedClaim.dispose();
	// A write that begins failing after the probe (quota fills up mid-session)
	// must also fall back to self-leading instead of silencing the page.
	const lateFailingStorage = new Map();
	let allowWrites = true;
	const flakyStorage = {
		getItem: (key) => (lateFailingStorage.has(key) ? lateFailingStorage.get(key) : null),
		setItem: (key, value) => {
			if (!allowWrites) throw new Error('quota');
			lateFailingStorage.set(key, String(value));
		},
		removeItem: (key) => { lateFailingStorage.delete(key); },
	};
	globalThis.localStorage = flakyStorage;
	const lateClaim = exports.createAlertLeader();
	// A fresh claim from another page makes this one a follower; then storage
	// starts refusing writes and its next refresh must recover as self-leader.
	lateFailingStorage.set('dsh-notify-sounds:leader', JSON.stringify({ id: 'other', at: Date.now() + 60_000 }));
	lateClaim.refresh();
	assert.equal(lateClaim.isLeader(), false, 'a fresh foreign claim is respected while storage works');
	allowWrites = false;
	lateFailingStorage.set('dsh-notify-sounds:leader', JSON.stringify({ id: 'other', at: Date.now() - 60_000 }));
	lateClaim.refresh();
	assert.equal(lateClaim.isLeader(), true, 'a later failed claim write falls back to self-leading');
	lateClaim.dispose();

	// A claim overwritten by a racing page between write and read-back loses:
	// only the page whose id is stored after the write owns the role.
	const raceStore = new Map();
	let raceClaims = 0;
	globalThis.localStorage = {
		getItem: (key) => (raceStore.has(key) ? raceStore.get(key) : null),
		setItem: (key, value) => {
			if (key !== 'dsh-notify-sounds:leader') {
				raceStore.set(key, String(value));
				return;
			}
			raceClaims += 1;
			if (raceClaims === 1) raceStore.set(key, JSON.stringify({ id: 'winner', at: Date.now() }));
			else raceStore.set(key, String(value));
		},
		removeItem: (key) => void raceStore.delete(key),
	};
	const racer = exports.createAlertLeader();
	assert.equal(racer.isLeader(), false, 'a claim overwritten by a racing page does not make this page a leader');
	racer.dispose();

	// A storage event hands the role over immediately without BroadcastChannel.
	const handoffStore = new Map([['dsh-notify-sounds:leader', JSON.stringify({ id: 'old-leader', at: Date.now() })]]);
	globalThis.localStorage = {
		getItem: (key) => (handoffStore.has(key) ? handoffStore.get(key) : null),
		setItem: (key, value) => void handoffStore.set(key, String(value)),
		removeItem: (key) => void handoffStore.delete(key),
	};
	const handoff = exports.createAlertLeader();
	assert.equal(handoff.isLeader(), false, 'a fresh foreign claim is followed');
	handoffStore.delete('dsh-notify-sounds:leader');
	dispatchWindowEvent('storage', { key: 'dsh-notify-sounds:leader' });
	assert.equal(handoff.isLeader(), true, 'the storage event hands the role over without waiting for a heartbeat');
	handoff.dispose();
	// Without storage — this harness, a hardened browser context — a page leads
	// itself, which is exactly the behaviour before the election existed.
	globalThis.localStorage = undefined;
	globalThis.BroadcastChannel = undefined;
	assert.equal(exports.createAlertLeader().isLeader(), true, 'a page that cannot coordinate leads itself');
	store.clear();
	peers.clear();
}

// --- BUG-2 end to end: the page that lost the election makes no sound -----------
// The election above is only half the fix: the other half is that a page which is
// not the leader stays quiet. The first instance's effects were disposed with the
// audio checks, so re-applying here puts exactly one page in play — the follower.
{
	const store = new Map([['dsh-notify-sounds:leader', JSON.stringify({ id: 'another-page', at: Date.now() })]]);
	const peers = new Set();
	globalThis.localStorage = {
		getItem: (key) => (store.has(key) ? store.get(key) : null),
		setItem: (key, value) => void store.set(key, String(value)),
		removeItem: (key) => void store.delete(key),
	};
	globalThis.BroadcastChannel = class {
		constructor() {
			this.onmessage = null;
			peers.add(this);
		}
		postMessage(data) {
			for (const peer of peers) if (peer !== this) peer.onmessage?.({ data });
		}
		close() {
			peers.delete(this);
		}
	};
	const disposers = [];
	exports.apply({
		...ctx,
		effect(fn) {
			const dispose = fn();
			disposers.push(dispose);
			return typeof dispose === 'function' ? dispose : () => {};
		},
	});
	form.value = { ...baseValue(), systemNotify: true, decisionSound: 'bell' };
	document.visibilityState = 'hidden';
	scheduled.length = 0;
	notifications.length = 0;
	publish([['f1', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
	publish([['f1', { running: true, pendingInteraction: { kind: 'approval', toolName: 'Bash', reason: 'run it' } }]]);
	assert.equal(scheduled.length, 0, 'the page that lost the election plays no sound');
	assert.equal(notifications.length, 0, 'and raises no system notification');
	// Leaving releases nothing here: this page never held the role.
	for (const dispose of disposers) dispose();
	assert.equal(store.get('dsh-notify-sounds:leader').includes('another-page'), true, 'and it does not release a claim it never owned');
	document.visibilityState = 'visible';
	globalThis.localStorage = undefined;
	globalThis.BroadcastChannel = undefined;
	store.clear();
	peers.clear();
}

// --- Taskbar badge: leader handoff and teardown with an in-flight clear -------
{
	const savedNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
	Object.defineProperty(globalThis, 'navigator', {
		value: {
			platform: 'Win32',
			userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) @deepseek-ai/dsh-desktop/0.4.0 Electron/33.2.0 Safari/537.36',
		},
		configurable: true,
		writable: true,
	});
	const settle = async () => {
		await new Promise((resolve) => { setTimeout(resolve, 10); });
	};
	const badgeCalls = () => fetchCalls.filter((call) => call.input === '/notify-sounds/taskbar');
	const badgePayloads = () => badgeCalls().map((call) => JSON.parse(call.init.body));
	const makePage = () => {
		const disposers = [];
		const listeners = new Set();
		let snapshot = new Map();
		const table = {
			getSnapshot: () => snapshot,
			subscribe(listener) {
				listeners.add(listener);
				return () => listeners.delete(listener);
			},
		};
		exports.apply({
			...ctx,
			effect(fn) {
				const dispose = fn();
				disposers.push(dispose);
				return dispose;
			},
			uiSession: { sessionStatus: table },
		});
		return {
			set(rows) {
				snapshot = new Map(rows);
				for (const listener of [...listeners]) listener();
			},
			dispose() {
				for (const dispose of [...disposers].reverse()) dispose();
			},
		};
	};

	// Two pages (two windows) share the election. The follower accumulates an
	// unread alert without posting; when the leader closes and it is promoted,
	// it immediately publishes that accumulated count.
	{
		const store = new Map();
		const peers = new Set();
		globalThis.localStorage = {
			getItem: (key) => (store.has(key) ? store.get(key) : null),
			setItem: (key, value) => void store.set(key, String(value)),
			removeItem: (key) => void store.delete(key),
		};
		globalThis.BroadcastChannel = class {
			constructor() {
				this.onmessage = null;
				peers.add(this);
			}
			postMessage(data) {
				for (const peer of peers) if (peer !== this) peer.onmessage?.({ data });
			}
			close() {
				peers.delete(this);
			}
		};
		document.visibilityState = 'hidden';
		focusState = false;
		form.value = { ...baseValue(), taskbarBadge: true, taskbarBadgeShowCount: true };
		const pageA = makePage();
		const pageB = makePage();
		await settle();
		fetchCalls.length = 0;
		sessionRowsById.handoff1 = { origin: 'main' };
		pageB.set([['handoff1', { running: true, pendingInteraction: undefined, completionUnread: false }]]);
		await settle();
		pageB.set([['handoff1', { running: false, pendingInteraction: undefined, completionUnread: true }]]);
		await settle();
		assert.equal(badgeCalls().length, 0, 'a follower accumulates unread without posting to the Host');
		pageA.dispose();
		await settle();
		assert.deepEqual(
			badgePayloads().at(-1),
			{ shown: true, count: 1, showCount: true, size: 'medium', description: '1 条未读提醒' },
			'promotion to leader immediately publishes the follower\'s accumulated count',
		);
		pageB.dispose();
		await settle();
		fetchCalls.length = 0;
		globalThis.localStorage = undefined;
		globalThis.BroadcastChannel = undefined;
		document.visibilityState = 'visible';
		focusState = true;
	}

	// If a clear request is still in flight when the page unloads (even when a
	// previous clear was already confirmed), dispose must still send a
	// keepalive clear so the unload does not abort the only pending clear.
	{
		globalThis.localStorage = undefined;
		globalThis.BroadcastChannel = undefined;
		document.visibilityState = 'visible';
		focusState = true;
		form.value = { ...baseValue(), taskbarBadge: true, taskbarBadgeShowCount: true };
		const page = makePage();
		await settle();
		let releaseHung;
		taskbarResponder = () => new Promise((resolve) => { releaseHung = resolve; });
		fetchCalls.length = 0;
		activeLocale = 'en';
		for (const listener of [...localeListeners]) listener();
		assert.equal(badgeCalls().length, 1, 'the forced clear request is in flight');
		assert.notEqual(badgeCalls()[0].init.keepalive, true, 'the regular clear does not use keepalive');
		page.dispose();
		const keepaliveClear = badgeCalls().find((call) => call.init?.keepalive === true);
		assert.ok(keepaliveClear, 'dispose sends a keepalive clear while a clear request is still in flight');
		assert.deepEqual(JSON.parse(keepaliveClear.init.body), { shown: false, count: 0, showCount: false, size: 'medium', description: '' }, 'the keepalive clear carries the clear payload');
		releaseHung?.({ ok: true });
		await settle();
		taskbarResponder = null;
		activeLocale = 'zh';
		fetchCalls.length = 0;
	}

	form.value = baseValue();
	if (savedNavigator === undefined) delete globalThis.navigator;
	else Object.defineProperty(globalThis, 'navigator', savedNavigator);
}

// --- Assertions: the status table is a service since 0.2.3, colon-keyed since 0.4 ---
// Up to 0.2.2 `uiSession.sessionStatus` is a plain member. 0.2.3 registers it as
// the `uiSession.sessionStatus` service and Cordis rejects the member read
// unless that name is in `inject` (issue #8); 0.4 renames associated service
// keys to `uiSession:sessionStatus`. In 0.3 the colon request stays pending;
// in 0.4 both spellings resolve. Answering both can mask a broken dot path.
for (const version of ['0.3', '0.4']) {
	let subscriptions = 0;
	const table = {
		getSnapshot: () => statusSnapshot,
		subscribe(listener) {
			subscriptions += 1;
			return ctx.uiSession.sessionStatus.subscribe(listener);
		},
	};
	const injected = [];
	const disposed = new Set();
	const disposers = [];
	const serviceCtx = {
		...ctx,
		effect(fn) {
			const dispose = fn();
			assert.equal(typeof dispose, 'function', `${version}: an effect body returns a disposer`);
			disposers.push(dispose);
			return dispose;
		},
		uiSession: {
			get sessionStatus() {
				throw new Error('cannot get property "uiSession.sessionStatus" without inject');
			},
		},
		inject(names, callback) {
			injected.push(names);
			if (version === '0.4' || names.includes('uiSession.sessionStatus')) {
				callback({ ...serviceCtx, uiSession: { sessionStatus: table } });
			}
			// Real Cordis returns a Fiber: a thenable that also owns `dispose`.
			// Returning the callback's result here (as the old mock did) hides
			// the invalid-effect bug this replay exists to pin.
			const fiber = {
				dispose() {
					disposed.add(names);
				},
			};
			fiber.then = (resolve) => resolve(fiber);
			return fiber;
		},
	};
	form.value = baseValue();
	scheduled.length = 0;
	publish([['service', { running: true }]]);
	exports.apply(serviceCtx);
	assert.deepEqual(injected, [
		['uiSession', 'uiSession:sessionStatus'],
		['uiSession', 'uiSession.sessionStatus'],
	], 'the watcher asks for the 0.4 colon key and the old dot key');
	assert.equal(subscriptions, 1, `${version}: exactly one status watcher attaches`);
	assert.equal(scheduled.length, 0, `${version}: the running baseline is silent`);
	publish([['service', { running: false, completionUnread: true }]]);
	assert.deepEqual(
		scheduled.map((osc) => osc.frequency.events[0].value),
		exports.SOUND_PRESETS.ding.notes.map((note) => note.freq),
		`${version}: running → idle plays exactly one Ding`,
	);
	for (const dispose of disposers) dispose();
	assert.equal(statusListeners.length, 0, `${version}: disposal removes the status watcher`);
	assert.deepEqual(disposed, new Set(injected), `${version}: disposal releases both fibers, even pending ones`);
}

// --- Assertions: plugin-page bundle matching uses rows first ----------------
{
	const aliasSubject = {
		kind: 'bundle',
		pkg: { name: 'my-alias-plugin', rows: [{ rowId: 'main', moduleName: 'dsh-plugin-notify-sounds', enabled: true }] },
	};
	assert.equal(
		bundleSettings.component({ subject: aliasSubject, ...injected, t: (key) => key })?.type,
		section.component,
		'a dependency alias bundle is recognized by its row module name',
	);
	const rowsMismatch = {
		kind: 'bundle',
		pkg: { name: 'dsh-plugin-notify-sounds', rows: [{ rowId: 'main', moduleName: 'other-plugin', enabled: true }] },
	};
	assert.equal(
		bundleSettings.component({ subject: rowsMismatch, ...injected, t: (key) => key }),
		null,
		'rows are authoritative when a bundle reports them',
	);
	const missingRowsAlias = { kind: 'bundle', pkg: { name: 'my-alias-plugin', rows: [] } };
	assert.equal(
		bundleSettings.component({ subject: missingRowsAlias, ...injected, t: (key) => key }),
		null,
		'an alias with no rows cannot be identified as this plugin',
	);
}

const sectionProps = (overrides = {}) => ({
	useConfig: (selector) => selector(form.getSnapshot()),
	setField: injected.setField,
	preview: injected.preview,
	previewSound: injected.previewSound,
	previewLegacy: injected.previewLegacy,
	onAddSound: injected.onAddSound,
	onRemoveSound: injected.onRemoveSound,
	t: (key) => key,
	...overrides,
});
const el = ReactStub.createElement;

// --- Assertions: unique DOM ids across two mounted section instances --------
{
	form.value = { ...baseValue(), updateAutoCheck: false, renotify: true, renotifyMinutes: 1 };
	const secondForm = { value: { ...baseValue(), updateAutoCheck: false, enabled: false, renotify: true, renotifyMinutes: 30 } };
	const propsFor = (snapshot) => sectionProps({
		useConfig: (selector) => selector({ status: 'ready', value: snapshot.value, writable: true }),
	});
	const app = mountTree(() => el('div', null, el(section.component, propsFor(form)), el(section.component, propsFor(secondForm))));
	app.flush();
	const ids = [];
	const enabledChecks = [];
	walkElements(app.tree, (element) => {
		if (typeof element.props.id === 'string') ids.push(element.props.id);
		if (element.type === 'button' && element.props.role === 'switch' && element.props['aria-label'] === 'enabled.title') {
			enabledChecks.push(element.props['aria-checked']);
		}
	});
	assert.ok(ids.length > 20, 'both instances render their id-bearing controls');
	assert.equal(new Set(ids).size, ids.length, 'no DOM id is duplicated when Settings and the plugin page mount together');
	assert.ok(ids.some((id) => id.endsWith('-1')), 'the first instance keeps its numeric interval option id');
	assert.ok(ids.some((id) => id.endsWith('-30')), 'the second instance keeps its own numeric interval option id');
	assert.deepEqual(enabledChecks, [true, false], 'the two instances read their own independent config forms');
	app.unmount();
	document.activeElement = null;
}

// --- Assertions: Button forwardRef, icons, and meta styles -------------------
{
	const ref = { current: null };
	let clicks = 0;
	const app = mountTree(() => el(exports.Button, {
		ref,
		variant: 'primary',
		size: 'sm',
		icon: el('span', { className: 'test-icon' }),
		onClick: () => { clicks += 1; },
	}, 'Go'));
	app.flush();
	assert.equal(ref.current?.tagName, 'BUTTON', 'Button forwards its ref to the native button');
	assert.equal(ref.current.getAttribute('type'), 'button');
	assert.ok(ref.current.className.includes('dsh-notify-sounds-button-primary'));
	assert.ok(ref.current.className.includes('dsh-notify-sounds-button-sm'));
	assert.equal(ref.current.textContent, 'Go');
	ref.current.click();
	assert.equal(clicks, 1, 'forwarded button still handles clicks');
	const ghostRef = { current: null };
	const ghostApp = mountTree(() => el(exports.Button, { ref: ghostRef }, 'Ghost'));
	ghostApp.flush();
	assert.ok(ghostRef.current.className.includes('dsh-notify-sounds-button-ghost'));
	app.unmount();
	ghostApp.unmount();

	form.value = { ...baseValue(), updateAutoCheck: false };
	const iconTree = renderSection();
	const paths = [];
	walkElements(iconTree, (element) => {
		if (element.type === 'path') paths.push(element);
	});
	assert.ok(paths.some((path) => path.props.strokeWidth === 1 && path.props.vectorEffect === 'non-scaling-stroke'), 'regular icon paths use strokeWidth 1 with non-scaling strokes');
	const chevron = paths.find((path) => typeof path.props.d === 'string' && path.props.d.startsWith('M4 6L7.29289'));
	assert.ok(chevron, 'the chevron path is present');
	assert.equal(chevron.props.strokeWidth, 1.3, 'the medium chevron uses strokeWidth 1.3');
	assert.equal(chevron.props.vectorEffect, 'non-scaling-stroke');
	assert.equal(chevron.props.strokeLinecap, undefined, 'the chevron does not add a linecap absent from the official artwork');
	const navGlyph = icon.component({ size: 16 });
	assert.equal(navGlyph.props.strokeWidth, 1.3);
	assert.equal(navGlyph.props.strokeLinecap, undefined, 'the nav glyph copies the official medium artwork without an extra linecap');
	const navPaths = navGlyph.children.flat(Infinity);
	assert.equal(navPaths.length, 6);
	assert.ok(navPaths.every((path) => path.props.vectorEffect === 'non-scaling-stroke'));
}

// --- Assertions: SegmentedControl radiogroup semantics and keyboard focus ----
{
	const options = [
		{ value: 1, label: '1m' },
		{ value: 5, label: '5m' },
		{ value: 15, label: '15m', disabled: true },
		{ value: 30, label: '30m' },
	];
	let value = 5;
	const changes = [];
	let app;
	app = mountTree(() => el(exports.SegmentedControl, {
		id: 'seg-test',
		label: 'Interval',
		value,
		options,
		onChange: (next) => {
			changes.push(next);
			value = next;
			app.rerender();
		},
	}));
	app.flush();
	const radioByLabel = (label) => {
		let found;
		walkElements(app.tree, (element) => {
			if (element.type === 'button' && element.props.role === 'radio' && element.props.children === label) found = element;
		});
		return found;
	};
	let group;
	const radios = [];
	walkElements(app.tree, (element) => {
		if (element.type === 'div' && element.props.role === 'radiogroup') group = element;
		if (element.type === 'button' && element.props.role === 'radio') radios.push(element);
	});
	assert.ok(group, 'the control is a radiogroup');
	assert.equal(radios.length, 4);
	assert.ok(radios.every((radio) => radio.props['aria-controls'] === undefined), 'radios do not point at nonexistent panels');
	assert.equal(radios.filter((radio) => radio.props['aria-checked'] === true).length, 1);
	assert.equal(radioByLabel('5m').props['aria-checked'], true);
	assert.ok(radios.every((radio) => radio.props.id.startsWith('seg-test-')), 'caller id is prefixed with the instance id');
	assert.ok(radioByLabel('15m').props.disabled === true, 'disabled option stays disabled');
	assert.equal(radioByLabel('5m').props.tabIndex, 0);
	assert.ok(radios.filter((radio) => radio.props['aria-checked'] !== true).every((radio) => radio.props.tabIndex === -1));

	radioByLabel('5m').host.focus();
	assert.equal(document.activeElement, radioByLabel('5m').host);
	const prevented = { called: false };
	radioByLabel('5m').props.onKeyDown({ key: 'ArrowRight', preventDefault() { prevented.called = true; } });
	assert.equal(prevented.called, true);
	assert.equal(value, 30, 'ArrowRight skips the disabled option and wraps to 30');
	assert.deepEqual(changes, [30]);
	app.flush();
	assert.equal(radioByLabel('30m').props['aria-checked'], true);
	assert.equal(document.activeElement, radioByLabel('30m').host, 'focus follows the newly selected radio when focus was inside');

	radioByLabel('30m').props.onKeyDown({ key: 'ArrowLeft', preventDefault() {} });
	app.flush();
	assert.equal(value, 5, 'ArrowLeft skips the disabled option back to 5');
	radioByLabel('5m').props.onKeyDown({ key: 'Home', preventDefault() {} });
	app.flush();
	assert.equal(value, 1, 'Home selects the first enabled option');
	radioByLabel('1m').props.onKeyDown({ key: 'End', preventDefault() {} });
	app.flush();
	assert.equal(value, 30, 'End selects the last enabled option');

	const beforeModifiers = value;
	radioByLabel('30m').props.onKeyDown({ key: 'ArrowLeft', ctrlKey: true, preventDefault() {} });
	radioByLabel('30m').props.onKeyDown({ key: 'ArrowLeft', isComposing: true, preventDefault() {} });
	assert.equal(value, beforeModifiers, 'modified and composing key events are ignored');

	const outside = fakeNode('BUTTON');
	document.activeElement = outside;
	value = 5;
	app.rerender();
	app.flush();
	assert.equal(document.activeElement, outside, 'a value change does not steal focus from outside the control');
	app.unmount();
	document.activeElement = null;

	// The stored value matching a disabled option (or no option) must still
	// leave an enabled radio in the tab order.
	value = 15;
	app = mountTree(() => el(exports.SegmentedControl, {
		id: 'seg-fallback',
		label: 'Interval',
		value,
		options,
		onChange: (next) => { value = next; },
	}));
	app.flush();
	const fallbackRadios = [];
	walkElements(app.tree, (element) => {
		if (element.type === 'button' && element.props.role === 'radio') fallbackRadios.push(element);
	});
	const tabbable = fallbackRadios.filter((radio) => radio.props.tabIndex === 0);
	assert.equal(tabbable.length, 1, 'exactly one enabled radio is tabbable when the stored value is disabled');
	assert.equal(tabbable[0].props.disabled, false, 'the enabled fallback option is the tab stop');
	assert.equal(fallbackRadios.find((radio) => radio.props.children === '15m').props.tabIndex, -1, 'the disabled checked option is not the tab stop');
	app.unmount();
}

// --- Assertions: Menu keyboard, focus, disabled items, and positioning -------
{
	const items = [
		{ id: 'a', label: 'Alpha' },
		{ id: 'b', label: 'Bravo' },
		{ id: 'c', label: 'Charlie', disabled: true },
		{ id: 'd', label: 'Delta' },
	];
	let open = false;
	let selected = 'b';
	const selectedCalls = [];
	let closeCalls = 0;
	let app;
	const renderMenu = () => el(exports.Menu, {
		open,
		align: 'end',
		anchor: el('button', {
			type: 'button',
			'aria-haspopup': 'menu',
			'aria-expanded': open,
			onClick: () => {
				open = !open;
				app.rerender();
			},
		}, 'Pick'),
		items,
		selectedId: selected,
		onSelect: (id) => {
			selectedCalls.push(id);
			selected = id;
			open = false;
			app.rerender();
		},
		onClose: () => {
			closeCalls += 1;
			open = false;
			app.rerender();
		},
	});
	app = mountTree(renderMenu);
	app.flush();
	const findElement = (predicate) => {
		let found;
		walkElements(app.tree, (element) => {
			if (found === undefined && predicate(element)) found = element;
		});
		return found;
	};
	const triggerEl = () => findElement((element) => element.type === 'button' && element.props['aria-haspopup'] === 'menu');
	const listEl = () => findElement((element) => element.type === 'div' && typeof element.props.className === 'string' && element.props.className.includes('dsh-notify-sounds-menuList'));
	const itemEl = (id) => findElement((element) => element.type === 'button' && element.props['data-menu-item'] === id);
	const key = (keyName, extra = {}) => dispatchDocumentEvent('keydown', { key: keyName, ...extra });

	assert.equal(listEl().props.hidden, true, 'closed menu list is hidden');
	triggerEl().host.click();
	app.flush();
	assert.equal(open, true);
	assert.equal(listEl().props.hidden, false);
	assert.equal(listEl().props.role, 'menu');
	assert.equal(document.activeElement, itemEl('b').host, 'opening focuses the selected item');
	assert.deepEqual(itemEl('b').host.scrollIntoViewCalls.at(-1), { block: 'nearest' }, 'opening scrolls the selected item into view');
	assert.ok(itemEl('b').host.scrollIntoViewCalls.length > 0);
	assert.equal(itemEl('b').props.tabIndex, 0, 'selected item holds the roving tab stop');
	assert.equal(itemEl('a').props.tabIndex, -1);
	assert.equal(itemEl('c').props.disabled, true, 'disabled item is rendered disabled');
	assert.equal(itemEl('c').props.tabIndex, -1);
	assert.equal(itemEl('a').children[0].props.className, 'dsh-notify-sounds-menuLabel', 'labels are wrapped in the ellipsis span');

	key('ArrowDown');
	assert.equal(document.activeElement, itemEl('d').host, 'ArrowDown skips the disabled item');
	assert.equal(itemEl('d').host.tabIndex, 0, 'the focused item takes the roving tab stop');
	assert.equal(itemEl('d').host.getAttribute('tabindex'), '0');
	assert.equal(itemEl('b').host.tabIndex, -1, 'the previous item leaves the tab order');
	key('ArrowUp');
	assert.equal(document.activeElement, itemEl('b').host, 'ArrowUp skips the disabled item');
	key('Home');
	assert.equal(document.activeElement, itemEl('a').host);
	key('End');
	assert.equal(document.activeElement, itemEl('d').host);

	const beforeIgnored = document.activeElement;
	key('ArrowUp', { ctrlKey: true });
	key('ArrowUp', { altKey: true });
	key('ArrowUp', { metaKey: true });
	key('ArrowUp', { isComposing: true });
	const preventedEvent = key('ArrowUp', { defaultPrevented: true });
	assert.equal(document.activeElement, beforeIgnored, 'modified, composing, and prevented key events are ignored');
	assert.equal(preventedEvent.defaultPrevented, true);

	triggerEl().host.focus();
	key('ArrowUp');
	assert.equal(document.activeElement, itemEl('d').host, 'ArrowUp from the trigger enters the last enabled item');
	triggerEl().host.focus();
	key('ArrowDown');
	assert.equal(document.activeElement, itemEl('a').host, 'ArrowDown from the trigger enters the first enabled item');
	triggerEl().host.focus();
	key('Home');
	assert.equal(document.activeElement, itemEl('a').host, 'Home from the trigger enters the first item');
	triggerEl().host.focus();
	key('End');
	assert.equal(document.activeElement, itemEl('d').host, 'End from the trigger enters the last item');

	triggerEl().host.focus();
	const tabEvent = key('Tab');
	assert.equal(tabEvent.defaultPrevented, true, 'Tab from the trigger is handled');
	assert.equal(document.activeElement, itemEl('a').host, 'Tab from the trigger enters the first enabled item');

	itemEl('b').host.focus();
	key('Tab', { shiftKey: true });
	app.flush();
	assert.equal(open, false, 'Shift+Tab closes the menu');
	assert.equal(document.activeElement, triggerEl().host, 'Shift+Tab returns focus to the trigger');

	triggerEl().host.click();
	app.flush();
	itemEl('c').host.click();
	assert.equal(selectedCalls.length, 0, 'clicking a disabled item does nothing');
	itemEl('b').host.focus();
	const tabSettle = key('Tab');
	assert.equal(tabSettle.defaultPrevented, true);
	app.flush();
	assert.deepEqual(selectedCalls, ['b'], 'Tab on an item selects it');
	assert.equal(open, false);
	assert.equal(document.activeElement, triggerEl().host, 'selection returns focus to the trigger');

	triggerEl().host.click();
	app.flush();
	itemEl('b').host.focus();
	key('Escape');
	app.flush();
	assert.equal(open, false, 'Escape closes the menu');
	assert.equal(document.activeElement, triggerEl().host, 'Escape returns focus to the trigger');

	// Outside pointerdown closes; so does activating another popup trigger.
	triggerEl().host.click();
	app.flush();
	const outside = fakeNode('DIV');
	dispatchDocumentEvent('pointerdown', { target: outside });
	app.flush();
	assert.equal(open, false, 'outside pointerdown closes the menu');

	triggerEl().host.click();
	app.flush();
	const otherTrigger = fakeNode('BUTTON');
	otherTrigger.setAttribute('aria-haspopup', 'menu');
	dispatchDocumentEvent('click', { target: otherTrigger });
	app.flush();
	assert.equal(open, false, 'clicking another aria-haspopup trigger closes this menu');

	triggerEl().host.click();
	app.flush();
	dispatchDocumentEvent('pointerdown', { target: otherTrigger });
	app.flush();
	assert.equal(open, false, 'pointerdown on another aria-haspopup trigger closes this menu');

	// Re-rendering with a fresh onClose identity must not reinstall document listeners.
	triggerEl().host.click();
	app.flush();
	const keydownBefore = (documentListeners.keydown ?? []).slice();
	const pointerBefore = (documentListeners.pointerdown ?? []).slice();
	const clickBefore = (documentListeners.click ?? []).slice();
	app.rerender();
	app.flush();
	assert.deepEqual(documentListeners.keydown ?? [], keydownBefore, 're-render does not reinstall the keydown listener');
	assert.deepEqual(documentListeners.pointerdown ?? [], pointerBefore, 're-render does not reinstall the pointerdown listener');
	assert.deepEqual(documentListeners.click ?? [], clickBefore, 're-render does not reinstall the click listener');

	// Fixed placement: flips above when the bottom is cramped and clamps to the viewport.
	const triggerHost = triggerEl().host;
	const listHost = listEl().host;
	const originalRect = triggerHost.getBoundingClientRect;
	triggerHost.getBoundingClientRect = () => ({ x: 900, y: 700, top: 700, bottom: 720, left: 900, right: 1000, width: 100, height: 20 });
	listHost.offsetWidth = 220;
	listHost.scrollHeight = 300;
	window.innerWidth = 1024;
	window.innerHeight = 768;
	key('Escape');
	app.flush();
	let maxHeightAtScroll;
	const selectedHost = itemEl('b').host;
	const selectedScrollIntoView = selectedHost.scrollIntoView;
	selectedHost.scrollIntoView = (options) => {
		maxHeightAtScroll = listHost.style.maxHeight;
		selectedScrollIntoView.call(selectedHost, options);
	};
	triggerEl().host.click();
	app.flush();
	assert.equal(listHost.style.position, 'fixed', 'the open menu uses fixed placement when measured');
	assert.equal(maxHeightAtScroll, '684px', 'the selected item is scrolled into view after the menu height is applied');
	selectedHost.scrollIntoView = selectedScrollIntoView;
	assert.equal(listHost.style.top, 'auto');
	assert.equal(listHost.style.bottom, '72px', 'a menu with no room below flips above the trigger');
	assert.equal(listHost.style.maxHeight, '684px');
	assert.equal(listHost.style.left, '780px');
	assert.equal(listHost.style.right, 'auto');

	key('Escape');
	app.flush();
	triggerHost.getBoundingClientRect = () => ({ x: 250, y: 100, top: 100, bottom: 120, left: 250, right: 290, width: 40, height: 20 });
	listHost.scrollHeight = 100;
	window.innerWidth = 300;
	window.innerHeight = 768;
	triggerEl().host.click();
	app.flush();
	assert.equal(listHost.style.left, '68px', 'narrow align=end menu clamps inside the left viewport edge');
	assert.equal(listHost.style.top, '124px');

	// Scrolling or resizing while the menu is open repositions it with the trigger.
	listHost.offsetWidth = 40;
	triggerHost.getBoundingClientRect = () => ({ x: 20, y: 300, top: 300, bottom: 320, left: 20, right: 60, width: 40, height: 20 });
	dispatchDocumentEvent('scroll');
	assert.equal(listHost.style.top, '324px', 'a scroll repositions the fixed menu beside the trigger');
	assert.equal(listHost.style.left, '20px');
	window.innerHeight = 300;
	dispatchWindowEvent('resize');
	assert.equal(listHost.style.top, 'auto', 'a resize flips the repositioned menu above the trigger when space runs out');
	assert.equal(listHost.style.bottom, '12px');
	assert.equal(listHost.style.maxHeight, '276px');
	triggerHost.getBoundingClientRect = originalRect;
	window.innerWidth = 1024;
	window.innerHeight = 768;
	app.unmount();
	document.activeElement = null;
}

// --- Assertions: closed sound picker opens with ArrowDown / ArrowUp -----------
{
	form.value = { ...baseValue(), updateAutoCheck: false, decisionSound: 'bell' };
	const app = mountTree(() => el(section.component, sectionProps()));
	app.flush();
	const findDecisionTrigger = () => {
		let found;
		walkElements(app.tree, (element) => {
			if (element.type === 'button' && element.props['aria-label'] === 'decision.title · sound.bell') found = element;
		});
		return found;
	};
	const trigger = findDecisionTrigger();
	assert.ok(trigger, 'the decision picker trigger is rendered with its row context in the name');
	let prevented = false;
	trigger.props.onKeyDown({ key: 'ArrowDown', preventDefault() { prevented = true; } });
	app.flush();
	assert.equal(prevented, true, 'ArrowDown on a closed picker is handled');
	assert.equal(findDecisionTrigger().props['aria-expanded'], true, 'ArrowDown opens the picker');
	assert.equal(document.activeElement?.getAttribute?.('data-menu-item'), 'bell', 'ArrowDown focuses the first enabled option');
	findDecisionTrigger().host.click();
	app.flush();
	findDecisionTrigger().props.onKeyDown({ key: 'ArrowUp', preventDefault() {} });
	app.flush();
	assert.equal(document.activeElement?.getAttribute?.('data-menu-item'), 'none', 'ArrowUp opens focusing the last enabled option');
	app.unmount();
	document.activeElement = null;
	form.value = baseValue();
	notifyForm();
}

// --- Assertions: Switch async busy guard across rows --------------------------
{
	form.value = { ...baseValue(), updateAutoCheck: false, renotify: true, renotifyMinutes: 5, quietHours: true, systemNotify: true };
	Notification.permission = 'granted';
	const realSet = form.set;
	const pendingWrites = [];
	form.set = (field, value) => {
		formWrites.push({ field, value });
		form.value = { ...form.value, [field]: value };
		return new Promise((resolve) => { pendingWrites.push(() => resolve(true)); });
	};
	const app = mountTree(() => el(section.component, sectionProps()));
	app.flush();
	const findSwitch = (label) => {
		let found;
		walkElements(app.tree, (element) => {
			if (element.type === 'button' && element.props.role === 'switch' && element.props['aria-label'] === label) found = element;
		});
		return found;
	};
	const exerciseRow = async (label, field, nextValue) => {
		const before = formWrites.filter((write) => write.field === field).length;
		const first = findSwitch(label);
		assert.ok(first, `${label} switch is rendered`);
		const pending = first.props.onClick();
		const second = first.props.onClick();
		assert.equal(formWrites.filter((write) => write.field === field).length, before + 1, `${field}: double click submits once`);
		assert.notEqual(findSwitch(label)?.props.disabled, true, `${field}: switch stays focusable (no native disabled) while busy`);
		assert.equal(findSwitch(label)?.props['aria-disabled'], true, `${field}: switch is aria-disabled while busy`);
		assert.equal(findSwitch(label)?.props['aria-busy'], true, `${field}: switch is aria-busy while busy`);
		assert.equal(second, undefined, `${field}: the duplicate click is ignored`);
		pendingWrites.shift()();
		await pending;
		app.flush();
		assert.notEqual(findSwitch(label)?.props['aria-disabled'], true, `${field}: aria-disabled clears after the write settles`);
		assert.equal(findSwitch(label)?.props['aria-busy'], undefined, `${field}: aria-busy clears after the write settles`);
		assert.equal(findSwitch(label)?.props['aria-checked'], nextValue, `${field}: accepted value is rendered`);
	};
	await exerciseRow('renotify.title', 'renotify', false);
	await exerciseRow('quiet.title', 'quietHours', false);
	await exerciseRow('systemNotify.title', 'systemNotify', false);

	// The permission-requesting (turn-on) path is guarded too.
	const realRequestPermission = Notification.requestPermission;
	Notification.requestPermission = () => Promise.resolve('granted');
	const writesBeforeOn = formWrites.filter((write) => write.field === 'systemNotify').length;
	const systemSwitchOn = findSwitch('systemNotify.title');
	const pendingOn = systemSwitchOn.props.onClick();
	const duplicateOn = systemSwitchOn.props.onClick();
	await new Promise((resolve) => { setTimeout(resolve, 0); });
	assert.equal(formWrites.filter((write) => write.field === 'systemNotify').length, writesBeforeOn + 1, 'systemNotify on path: double click submits once');
	assert.equal(duplicateOn, undefined);
	pendingWrites.shift()();
	await pendingOn;
	app.flush();
	Notification.requestPermission = realRequestPermission;
	form.set = realSet;
	form.value = baseValue();
	notifyForm();
	app.unmount();
}

// --- Assertions: volume slider error association -----------------------------
{
	form.value = { ...baseValue(), updateAutoCheck: false, volume: 60 };
	const realSet = form.set;
	form.set = (field, value) => {
		formWrites.push({ field, value });
		if (field === 'volume') return Promise.resolve(false);
		form.value = { ...form.value, [field]: value };
		return Promise.resolve(true);
	};
	const app = mountTree(() => el(section.component, sectionProps()));
	app.flush();
	let slider;
	walkElements(app.tree, (element) => {
		if (element.type === 'input' && element.props.type === 'range') slider = element;
	});
	slider.host.value = '42';
	slider.props.onChange({ currentTarget: slider.host });
	slider.props.onPointerUp();
	await new Promise((resolve) => { setTimeout(resolve, 0); });
	app.flush();
	let failedSlider;
	let errorElement;
	walkElements(app.tree, (element) => {
		if (element.type === 'input' && element.props.type === 'range') failedSlider = element;
		if (element.type === 'div' && element.props.role === 'alert' && element.children?.includes('saveFailed')) errorElement = element;
	});
	assert.ok(errorElement && typeof errorElement.props.id === 'string', 'the volume failure carries an error id');
	assert.ok(failedSlider.props['aria-describedby'].includes(errorElement.props.id), 'the slider error is associated via aria-describedby');
	assert.equal(failedSlider.host.value, '60', 'a refused write snaps the DOM value back');
	assert.equal(failedSlider.host.getAttribute('aria-valuetext'), '60%', 'and the DOM aria-valuetext back');
	assert.equal(failedSlider.host.style['--dsh-notify-sounds-fill'], '60%', 'and repaints the track fill');
	let valueLabelHost;
	walkElements(app.tree, (element) => {
		if (element.type === 'span' && element.props.className === 'dsh-notify-sounds-volumeValue') valueLabelHost = element.host;
	});
	assert.equal(valueLabelHost?.textContent, '60%', 'and restores the visible percentage label');
	form.set = realSet;
	form.value = baseValue();
	notifyForm();
	app.unmount();
}

// --- Assertions: custom sound name input resets on empty/refused rename ------
{
	const storedFile = 'f'.repeat(64) + '.mp3';
	form.value = { ...baseValue(), updateAutoCheck: false, custom1File: storedFile, custom1Name: 'ring' };
	const realSet = form.set;
	form.set = (field, value) => {
		formWrites.push({ field, value });
		if (field === 'custom1Name') return Promise.resolve(false);
		form.value = { ...form.value, [field]: value };
		return Promise.resolve(true);
	};
	const app = mountTree(() => el(section.component, sectionProps()));
	app.flush();
	const findNameInput = () => {
		let found;
		walkElements(app.tree, (element) => {
			if (element.type === 'input' && typeof element.props['aria-label'] === 'string' && element.props['aria-label'].includes('custom.nameLabel')) found = element;
		});
		return found;
	};
	const nameInput = findNameInput();
	assert.equal(nameInput.host.value, 'ring');
	const writesBeforeEmpty = formWrites.length;
	nameInput.host.value = '   ';
	nameInput.props.onBlur({ currentTarget: nameInput.host });
	assert.equal(nameInput.host.value, 'ring', 'an empty rename resets the field to the accepted name');
	assert.equal(formWrites.length, writesBeforeEmpty, 'an empty rename writes nothing');

	nameInput.host.value = 'new-name';
	nameInput.props.onBlur({ currentTarget: nameInput.host });
	await new Promise((resolve) => { setTimeout(resolve, 0); });
	app.flush();
	assert.ok(formWrites.slice(writesBeforeEmpty).some((write) => write.field === 'custom1Name' && write.value === 'new-name'));
	assert.equal(findNameInput().host.value, 'ring', 'a refused rename resets the field to the accepted name');

	form.set = realSet;
	const writesBeforeAccepted = formWrites.length;
	findNameInput().host.value = '  门铃  ';
	findNameInput().props.onBlur({ currentTarget: findNameInput().host });
	await new Promise((resolve) => { setTimeout(resolve, 0); });
	app.rerender();
	app.flush();
	assert.equal(findNameInput().host.value, '门铃', 'an accepted rename updates the field to the trimmed name');
	assert.ok(formWrites.slice(writesBeforeAccepted).some((write) => write.field === 'custom1Name' && write.value === '门铃'));
	form.value = baseValue();
	notifyForm();
	app.unmount();
}

// A stale refused rename must not clobber a newer edit typed while the write
// was still in flight.
{
	const storedFile = 'f'.repeat(64) + '.mp3';
	form.value = { ...baseValue(), updateAutoCheck: false, custom1File: storedFile, custom1Name: 'ring' };
	const realSet = form.set;
	let rejectFirst;
	form.set = (field, value) => {
		formWrites.push({ field, value });
		if (field === 'custom1Name' && value === 'first') {
			return new Promise((resolve) => { rejectFirst = resolve; });
		}
		if (field === 'custom1Name') {
			form.value = { ...form.value, [field]: value };
		}
		return Promise.resolve(true);
	};
	const app = mountTree(() => el(section.component, sectionProps()));
	app.flush();
	const findNameInput = () => {
		let found;
		walkElements(app.tree, (element) => {
			if (element.type === 'input' && typeof element.props['aria-label'] === 'string' && element.props['aria-label'].includes('custom.nameLabel')) found = element;
		});
		return found;
	};
	const input = findNameInput();
	input.host.value = 'first';
	input.props.onBlur({ currentTarget: input.host });
	assert.equal(typeof rejectFirst, 'function', 'the first rename is in flight');
	const editing = findNameInput();
	editing.host.focus();
	editing.host.value = 'second';
	editing.props.onChange?.({ currentTarget: editing.host });
	rejectFirst(false);
	await new Promise((resolve) => { setTimeout(resolve, 0); });
	app.flush();
	assert.equal(findNameInput().host.value, 'second', 'a stale refusal leaves the newer edit intact');
	document.activeElement = null;
	const second = findNameInput();
	second.props.onBlur({ currentTarget: second.host });
	await new Promise((resolve) => { setTimeout(resolve, 0); });
	app.rerender();
	app.flush();
	assert.equal(findNameInput().host.value, 'second', 'and the newer edit commits normally');
	assert.ok(formWrites.some((write) => write.field === 'custom1Name' && write.value === 'second'));
	form.set = realSet;
	form.value = baseValue();
	notifyForm();
	app.unmount();
}

// --- Assertions: UpdateRow live status and stale response protection ----------
{
	form.value = { ...baseValue(), updateAutoCheck: true };
	const realFetch = globalThis.fetch;
	const pendingChecks = [];
	globalThis.fetch = (input, init) => {
		if (String(input).startsWith('/notify-sounds/update/check')) {
			return new Promise((resolve, reject) => {
				pendingChecks.push({ input: String(input), init, resolve, reject });
			});
		}
		return realFetch(input, init);
	};
	const app = mountTree(() => el(section.component, sectionProps()));
	app.flush();
	assert.equal(pendingChecks.length, 1, 'autoCheck starts one check');
	const findUpdateStatus = () => {
		let found;
		walkElements(app.tree, (element) => {
			if (element.type === 'div' && element.props.role === 'status' && element.props['aria-live'] === 'polite'
				&& typeof element.children?.[0] === 'string' && element.children[0].includes('update.')) found = element;
		});
		return found;
	};
	const findCheckButton = () => {
		let found;
		walkElements(app.tree, (element) => {
			if (element.type === 'button' && element.children?.includes('update.check')) found = element;
		});
		return found;
	};
	assert.ok(findUpdateStatus(), 'the update status carries role=status and aria-live');
	assert.notEqual(findCheckButton().props.disabled, true, 'the check button stays focusable while busy');
	assert.equal(findCheckButton().props['aria-disabled'], true, 'and is aria-disabled while a check runs');
	assert.equal(findCheckButton().props['aria-busy'], true, 'and aria-busy while a check runs');
	findCheckButton().props.onClick();
	assert.equal(pendingChecks.length, 1, 'a manual click while a check is already in flight is ignored');
	pendingChecks[0].resolve({ ok: true, json: () => Promise.resolve({ current: '1.0.0', latest: '9.9.9', updateAvailable: true }) });
	await new Promise((resolve) => { setTimeout(resolve, 0); });
	app.flush();
	assert.ok(findUpdateStatus().children[0].includes('update.available'), 'the auto response lands');

	findCheckButton().props.onClick();
	assert.equal(pendingChecks.length, 2, 'manual check starts a second request after the first settles');
	assert.ok(pendingChecks[1].input.includes('force=1'));
	// Turning autoCheck off while a manual check is pending must not cancel it.
	form.value = { ...form.value, updateAutoCheck: false };
	app.rerender();
	app.flush();
	pendingChecks[1].resolve({ ok: true, json: () => Promise.resolve({ current: '2.0.0', latest: '2.0.0', updateAvailable: false }) });
	await new Promise((resolve) => { setTimeout(resolve, 0); });
	app.flush();
	assert.ok(findUpdateStatus().children[0].includes('update.uptodate'), 'the manual response completes after autoCheck is toggled off');

	findCheckButton().props.onClick();
	pendingChecks[2].resolve({ ok: false, status: 503 });
	await new Promise((resolve) => { setTimeout(resolve, 0); });
	app.flush();
	const liveUpdateRegions = [];
	walkElements(app.tree, (element) => {
		if (element.type === 'div' && element.props.role === 'status' && element.props['aria-live'] === 'polite'
			&& typeof element.children?.[0] === 'string' && element.children[0].includes('update.')) liveUpdateRegions.push(element);
	});
	assert.equal(liveUpdateRegions.length, 1, 'failure uses a single live update status region');
	assert.ok(String(liveUpdateRegions[0].children?.[0]).includes('update.failed'), 'the visible status reports the failure');
	let duplicateFailureLiveRegion = false;
	walkElements(app.tree, (element) => {
		if (element.type === 'div' && element.props.role === 'status' && element.props['aria-live'] === 'polite'
			&& element.children?.[0] === 'update.failedDetail') duplicateFailureLiveRegion = true;
	});
	assert.equal(duplicateFailureLiveRegion, false, 'failure explanation lines are not extra live regions');
	app.unmount();

	// Turning autoCheck off invalidates an in-flight auto response.
	form.value = { ...baseValue(), updateAutoCheck: true };
	const secondChecks = [];
	globalThis.fetch = (input, init) => {
		if (String(input).startsWith('/notify-sounds/update/check')) {
			return new Promise((resolve) => { secondChecks.push(resolve); });
		}
		return realFetch(input, init);
	};
	const secondApp = mountTree(() => el(section.component, sectionProps()));
	secondApp.flush();
	assert.equal(secondChecks.length, 1);
	form.value = { ...form.value, updateAutoCheck: false };
	secondApp.rerender();
	secondApp.flush();
	secondChecks[0]({ ok: true, json: () => Promise.resolve({ current: '1.0.0', latest: '1.0.0', updateAvailable: false }) });
	await new Promise((resolve) => { setTimeout(resolve, 0); });
	secondApp.flush();
	let idle = false;
	walkElements(secondApp.tree, (element) => {
		if (element.type === 'div' && element.props.role === 'status' && element.props['aria-live'] === 'polite'
			&& element.children?.[0] === 'update.idle') idle = true;
	});
	assert.ok(idle, 'a late auto response is ignored after autoCheck turns off');
	secondApp.unmount();
	globalThis.fetch = realFetch;
	form.value = baseValue();
	notifyForm();
}

// --- Assertions: migration rollback, cleanup, and disposal -------------------
const makeCustomForm = (initialValue) => {
	const writes = [];
	const accepted = [];
	const listeners = new Set();
	const customForm = {
		value: initialValue,
		writes,
		accepted,
		decide: null,
		getSnapshot() {
			return {
				status: 'ready',
				value: customForm.value,
				writable: customForm.writable ?? true,
				...(customForm.user === undefined ? {} : { user: customForm.user }),
			};
		},
		subscribe(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		set(field, value) {
			writes.push({ field, value });
			const decision = customForm.decide === null ? true : customForm.decide(field, value);
			const commit = (ok) => {
				if (ok === true) {
					accepted.push({ field, value });
					customForm.value = { ...customForm.value, [field]: value };
					for (const listener of [...listeners]) listener();
				}
				return ok;
			};
			if (decision !== null && typeof decision === 'object' && typeof decision.then === 'function') {
				return Promise.resolve(decision).then(commit);
			}
			return Promise.resolve(commit(decision === true));
		},
	};
	return customForm;
};
const runApplyWithForm = (customForm) => {
	const disposers = [];
	const slotRegistrations = [];
	const localCtx = {
		effect(fn) {
			const dispose = fn();
			assert.equal(typeof dispose, 'function', 'local effect returns a disposer');
			disposers.push(dispose);
			return dispose;
		},
		locale: {
			register: () => () => {},
			bind: () => (key) => key,
			subscribe: () => () => {},
			resolveText: (value) => value,
		},
		configForms: {
			get(ns) {
				assert.equal(ns, 'notify-sounds');
				return customForm;
			},
			whileServed(namespaces, register) {
				assert.deepEqual(namespaces, ['notify-sounds']);
				const off = register();
				return () => { if (typeof off === 'function') off(); };
			},
		},
		slots: {
			inject(key, callback) {
				const dispose = callback();
				return typeof dispose === 'function' ? dispose : () => {};
			},
			register(options) {
				slotRegistrations.push(options);
				return () => {};
			},
		},
		uiSession: {
			sessionStatus: {
				getSnapshot: () => new Map(),
				subscribe: () => () => {},
			},
		},
		sessions: {
			list: { getSnapshot: () => ({ byId: {} }) },
		},
	};
	globalThis.localStorage = undefined;
	globalThis.BroadcastChannel = undefined;
	exports.apply(localCtx);
	return {
		settingsInjected() {
			const section = slotRegistrations.find((entry) => entry.name === 'settings.section');
			return section?.inject?.();
		},
		disposeAll() {
			for (const dispose of [...disposers].reverse()) dispose();
		},
	};
};

{
	// slotFile accepted but slotName refused -> roll back slotFile, keep old trigger.
	const fileA = 'd'.repeat(64) + '.mp3';
	const customForm = makeCustomForm({ ...baseValue(), volumeRev: 1, customDecisionFile: fileA, customDecisionName: 'A', decisionSound: 'custom' });
	customForm.decide = (field) => field !== 'custom1Name';
	const harness = runApplyWithForm(customForm);
	await new Promise((resolve) => { setTimeout(resolve, 20); });
	assert.ok(customForm.writes.some((write) => write.field === 'custom1File' && write.value === fileA), 'adopt writes the slot file first');
	assert.ok(customForm.writes.some((write) => write.field === 'custom1File' && write.value === ''), 'a refused slot name rolls the slot file back');
	assert.ok(!customForm.accepted.some((write) => write.field === 'custom1Name'), 'the slot name was refused');
	assert.equal(customForm.value.custom1File, '', 'the slot file ends empty after rollback');
	assert.equal(customForm.value.customDecisionFile, fileA, 'the old per-trigger file stays for a retry');
	assert.equal(customForm.value.decisionSound, 'custom', 'the trigger keeps pointing at the old reference');
	harness.disposeAll();
}

{
	// Inline payload uploaded, adopt refused -> delete the orphaned upload and keep the payload.
	const legacyPayload = btoa('good-audio');
	const customForm = makeCustomForm({ ...baseValue(), volumeRev: 1, customSound: legacyPayload, customSoundName: 'old.mp3', decisionSound: 'custom' });
	customForm.decide = (field) => field !== 'custom1Name';
	const fetchBefore = fetchCalls.length;
	const harness = runApplyWithForm(customForm);
	await new Promise((resolve) => { setTimeout(resolve, 30); });
	const calls = fetchCalls.slice(fetchBefore);
	assert.ok(calls.some((call) => String(call.input) === '/notify-sounds/sound' && call.init?.method === 'POST'), 'the inline payload was uploaded');
	assert.ok(customForm.writes.some((write) => write.field === 'custom1File' && write.value === ''), 'failed inline adopt rolls back its slot file');
	assert.ok(calls.some((call) => String(call.input).startsWith('/notify-sounds/sound?file=') && call.init?.method === 'DELETE'), 'the orphaned upload is deleted after adopt fails');
	assert.equal(customForm.value.customSound, legacyPayload, 'the inline payload is kept after adopt fails');
	assert.ok(!customForm.accepted.some((write) => write.field === 'customSound'), 'the inline payload is not cleared');
	harness.disposeAll();
}

{
	// Disposal during the upload stops every later config write and fetch.
	const legacyPayload = btoa('good-audio');
	const customForm = makeCustomForm({ ...baseValue(), volumeRev: 1, customSound: legacyPayload, customSoundName: 'old.mp3' });
	let releasePost;
	let postStarted = false;
	const realFetch = globalThis.fetch;
	globalThis.fetch = (input, init) => {
		if (String(input) === '/notify-sounds/sound' && init?.method === 'POST') {
			postStarted = true;
			return new Promise((resolve) => {
				releasePost = () => resolve({ ok: true, json: () => Promise.resolve({ file: 'e'.repeat(64) + '.mp3' }) });
			});
		}
		return realFetch(input, init);
	};
	const harness = runApplyWithForm(customForm);
	await new Promise((resolve) => { setTimeout(resolve, 0); });
	assert.equal(postStarted, true, 'migration started its upload');
	const writesAtDispose = customForm.writes.length;
	harness.disposeAll();
	const callsAtDispose = fetchCalls.length;
	releasePost();
	await new Promise((resolve) => { setTimeout(resolve, 20); });
	assert.equal(customForm.writes.length, writesAtDispose, 'disposed migration writes no config after cleanup');
	const afterDispose = fetchCalls.slice(callsAtDispose);
	assert.ok(
		afterDispose.every((call) => String(call.input).startsWith('/notify-sounds/sound?file=') && call.init?.method === 'DELETE'),
		'after disposal only cleanup of the orphaned upload is sent',
	);
	assert.ok(afterDispose.length <= 1, 'at most the orphaned upload cleanup runs after disposal');
	assert.equal(customForm.value.custom1File, undefined, 'no slot was written after disposal');
	globalThis.fetch = realFetch;
}

{
	// Disposal after the sequential marker write landed must not leave the
	// marker set without the scaled volume: the pair is completed.
	const customForm = makeCustomForm({ ...baseValue(), volumeRev: 0, volume: 80 });
	const realSet = customForm.set;
	let releaseMarker;
	let markerStarted = false;
	customForm.set = (field, value) => {
		customForm.writes.push({ field, value });
		if (field === 'volumeRev') {
			markerStarted = true;
			return new Promise((resolve) => {
				releaseMarker = () => {
					customForm.value = { ...customForm.value, volumeRev: 1 };
					resolve(true);
				};
			});
		}
		return realSet.call(customForm, field, value);
	};
	const harness = runApplyWithForm(customForm);
	await new Promise((resolve) => { setTimeout(resolve, 0); });
	assert.equal(markerStarted, true, 'volume migration started its marker write');
	harness.disposeAll();
	releaseMarker();
	await new Promise((resolve) => { setTimeout(resolve, 10); });
	assert.equal(customForm.value.volumeRev, 1, 'the marker is set');
	assert.equal(customForm.value.volume, 40, 'and the scaled volume lands with it instead of being skipped forever');
}

{
	// Fresh default (30, no user override): only the marker is written.
	const freshForm = makeCustomForm({ ...baseValue(), volume: 30, volumeRev: 0 });
	freshForm.user = {};
	const harness = runApplyWithForm(freshForm);
	await new Promise((resolve) => { setTimeout(resolve, 20); });
	assert.equal(freshForm.value.volume, 30, 'the fresh default volume stays 30, not halved to 15');
	assert.equal(freshForm.value.volumeRev, 1, 'and the migration marker is written');
	assert.ok(!freshForm.writes.some((write) => write.field === 'volume'), 'no volume write is sent for the fresh default');
	harness.disposeAll();
}

{
	// Legacy muted volume 0 must stay 0; low values are never increased.
	const mutedForm = makeCustomForm({ ...baseValue(), volume: 0, volumeRev: 0 });
	const harness = runApplyWithForm(mutedForm);
	await new Promise((resolve) => { setTimeout(resolve, 20); });
	assert.equal(mutedForm.value.volume, 0, 'a legacy volume of 0 stays silent after migration');
	assert.equal(mutedForm.value.volumeRev, 1, 'and is marked migrated');
	harness.disposeAll();
}

{
	// An explicit legacy 30 (present in the user layer) is still halved.
	const legacyForm = makeCustomForm({ ...baseValue(), volume: 30, volumeRev: 0 });
	legacyForm.user = { volume: 30 };
	const harness = runApplyWithForm(legacyForm);
	await new Promise((resolve) => { setTimeout(resolve, 20); });
	assert.equal(legacyForm.value.volume, 15, 'an explicit legacy volume of 30 is halved to 15');
	harness.disposeAll();
}

{
	// A read-only profile must not attempt legacy migrations: no volume
	// marker write, no slot writes, no inline upload, no cleanup deletes.
	const legacyPayload = btoa('good-audio');
	const customForm = makeCustomForm({
		...baseValue(),
		volume: 80,
		volumeRev: 0,
		decisionSound: 'custom',
		customDecisionFile: 'f'.repeat(64) + '.mp3',
		customDecisionName: 'decision.mp3',
		completionSound: 'custom',
		customSound: legacyPayload,
		customSoundName: 'old.mp3',
	});
	customForm.writable = false;
	customForm.mutateCalls = [];
	customForm.mutate = async (ops) => {
		customForm.mutateCalls.push(ops);
		return true;
	};
	const fetchBefore = fetchCalls.length;
	const harness = runApplyWithForm(customForm);
	await new Promise((resolve) => { setTimeout(resolve, 30); });
	assert.equal(customForm.writes.length, 0, 'a read-only profile performs no form.set writes during migration');
	assert.equal(customForm.mutateCalls.length, 0, 'a read-only profile performs no atomic mutations during migration');
	const soundWrites = fetchCalls.slice(fetchBefore).filter((call) => {
		const method = call.init?.method;
		return String(call.input).startsWith('/notify-sounds/sound') && (method === 'POST' || method === 'DELETE');
	});
	assert.equal(soundWrites.length, 0, 'a read-only profile uploads and deletes no sound files');
	assert.equal(customForm.value.volumeRev, 0, 'the loudness marker is left untouched on a read-only profile');
	assert.equal(customForm.value.customSound, legacyPayload, 'the legacy inline payload is left untouched on a read-only profile');
	harness.disposeAll();
}

{
	// 0.4 form.mutate: adding a clip writes both slot fields in one mutation,
	// and removing all references writes every reset in one mutation.
	const atomicForm = makeCustomForm({ ...baseValue(), volumeRev: 1 });
	atomicForm.mutateCalls = [];
	atomicForm.mutate = async (ops) => {
		atomicForm.mutateCalls.push(ops);
		for (const op of ops) {
			const field = op.path[0];
			atomicForm.writes.push({ field, value: op.value });
			atomicForm.accepted.push({ field, value: op.value });
			atomicForm.value = { ...atomicForm.value, [field]: op.value };
		}
		return true;
	};
	const harness = runApplyWithForm(atomicForm);
	await new Promise((resolve) => { setTimeout(resolve, 10); });
	const face = harness.settingsInjected();
	const added = await face.onAddSound(new TextEncoder().encode('good-audio'), 'clip');
	assert.equal(added, 'custom1', 'the clip lands in the first slot');
	assert.equal(atomicForm.mutateCalls.length, 1, 'add uses one atomic mutation');
	assert.deepEqual(atomicForm.mutateCalls[0].map((op) => op.path[0]), ['custom1File', 'custom1Name'], 'both slot fields share that mutation');
	await face.onRemoveSound('custom1');
	assert.equal(atomicForm.mutateCalls.length, 2, 'remove uses one atomic mutation');
	assert.ok(atomicForm.mutateCalls[1].some((op) => op.path[0] === 'custom1File' && op.value === ''), 'the slot is cleared in the mutation');
	harness.disposeAll();
}

{
	// Older Client without mutate: if the name write is refused and the slot
	// file cannot be rolled back, the uploaded file must NOT be deleted.
	const rollbackForm = makeCustomForm({ ...baseValue(), volumeRev: 1 });
	rollbackForm.decide = (field, value) => !(field === 'custom1Name' || (field === 'custom1File' && value === ''));
	const harness = runApplyWithForm(rollbackForm);
	await new Promise((resolve) => { setTimeout(resolve, 10); });
	const face = harness.settingsInjected();
	const before = fetchCalls.length;
	let failedAdd = false;
	try {
		await face.onAddSound(new TextEncoder().encode('good-audio'), 'clip');
	} catch {
		failedAdd = true;
	}
	assert.equal(failedAdd, true, 'the refused add fails');
	assert.equal(rollbackForm.value.custom1File, 'a'.repeat(64) + '.mp3', 'the slot still points at the uploaded file');
	assert.equal(
		fetchCalls.slice(before).filter((call) => call.init?.method === 'DELETE').length,
		0,
		'a file the config still references is not deleted by the failed rollback',
	);
	harness.disposeAll();
}

// --- Assertions: AudioContext construction failure is contained --------------
{
	const realAudioContext = window.AudioContext;
	const originalWarn = console.warn;
	const warnings = [];
	console.warn = (...args) => warnings.push(args);
	window.AudioContext = class {
		constructor() {
			throw new Error('audio disabled');
		}
	};
	const disposers = [];
	const failingCtx = {
		...ctx,
		effect(fn) {
			const dispose = fn();
			assert.equal(typeof dispose, 'function');
			disposers.push(dispose);
			return dispose;
		},
		slots: {
			inject(key, callback) {
				const dispose = callback();
				return typeof dispose === 'function' ? dispose : () => {};
			},
			register() {
				return () => {};
			},
		},
	};
	globalThis.localStorage = undefined;
	globalThis.BroadcastChannel = undefined;
	exports.apply(failingCtx);
	form.value = { ...baseValue(), updateAutoCheck: false, titleFlash: true, decisionSound: 'bell', systemNotify: false, enabled: true };
	document.visibilityState = 'hidden';
	sessionRowsById.audioFail = { origin: 'main' };
	sessionRowsById.audioFail2 = { origin: 'main' };
	scheduled.length = 0;
	publish([
		['audioFail', { running: true, pendingInteraction: undefined }],
		['audioFail2', { running: true, pendingInteraction: undefined }],
	]);
	let threw = false;
	try {
		publish([
			['audioFail', { running: true, pendingInteraction: { kind: 'approval', key: 'af-1' } }],
			['audioFail2', { running: true, pendingInteraction: undefined }],
		]);
		publish([
			['audioFail', { running: true, pendingInteraction: { kind: 'approval', key: 'af-1' } }],
			['audioFail2', { running: true, pendingInteraction: { kind: 'approval', key: 'af-2' } }],
		]);
	} catch {
		threw = true;
	}
	assert.equal(threw, false, 'AudioContext construction failure does not escape the session-status read');
	assert.equal(scheduled.length, 0, 'no sound is scheduled when the engine cannot be created');
	assert.equal(warnings.filter((args) => String(args[0]).includes('AudioContext')).length, 1, 'the AudioContext failure warns once');
	assert.ok(document.title.startsWith('待处理 '), 'the session-status read still updates the title flash');
	for (const dispose of [...disposers].reverse()) dispose();
	window.AudioContext = realAudioContext;
	// A construction failure must not disable audio for the rest of the module
	// record after the plugin is re-applied/re-enabled.
	const retryDisposers = [];
	exports.apply({
		...failingCtx,
		effect(fn) {
			const dispose = fn();
			assert.equal(typeof dispose, 'function');
			retryDisposers.push(dispose);
			return dispose;
		},
	});
	form.value = { ...baseValue(), updateAutoCheck: false, titleFlash: false, decisionSound: 'bell', systemNotify: false, enabled: true };
	sessionRowsById.audioRetry = { origin: 'main' };
	scheduled.length = 0;
	publish([['audioRetry', { running: true, pendingInteraction: undefined }]]);
	publish([['audioRetry', { running: true, pendingInteraction: { kind: 'approval', key: 'retry-1' } }]]);
	assert.ok(scheduled.length > 0, 'a later activation retries the audio engine and plays again');
	for (const dispose of [...retryDisposers].reverse()) dispose();
	console.warn = originalWarn;
	form.value = baseValue();
	notifyForm();
	document.visibilityState = 'visible';
}

// --- Assertions: upload failures surface the Host's specific reason ----------
{
	form.value = { ...baseValue(), updateAutoCheck: false };
	const realFetch = globalThis.fetch;
	let uploadError = 'no-profile';
	globalThis.fetch = (input, init) => {
		if (String(input) === '/notify-sounds/sound' && init?.method === 'POST') {
			return Promise.resolve({
				ok: false,
				status: uploadError === 'no-profile' ? 503 : 415,
				json: () => Promise.resolve({ error: uploadError }),
			});
		}
		return realFetch(input, init);
	};
	const app = mountTree(() => el(section.component, sectionProps()));
	app.flush();
	const findFileInput = () => {
		let found;
		walkElements(app.tree, (element) => {
			if (element.type === 'input' && element.props.type === 'file') found = element;
		});
		return found;
	};
	const findCustomAlert = () => {
		let found;
		walkElements(app.tree, (element) => {
			if (element.type === 'div' && element.props.role === 'alert' && typeof element.children?.[0] === 'string'
				&& element.children[0].startsWith('custom.')) found = element.children[0];
		});
		return found;
	};
	const file = { name: 'clip.mp3', size: 10, arrayBuffer: async () => new TextEncoder().encode('good-audio').buffer };
	await findFileInput().props.onChange({ currentTarget: { files: [file], value: 'clip.mp3' } });
	app.flush();
	assert.equal(findCustomAlert(), 'custom.noProfile', 'a 503 no-profile upload explains the missing writable profile');
	uploadError = 'unsupported-format';
	await findFileInput().props.onChange({ currentTarget: { files: [file], value: 'clip.mp3' } });
	app.flush();
	assert.equal(findCustomAlert(), 'custom.undecodable', 'a 415 format rejection points at the unsupported format');
	assert.ok(findFileInput().props.accept.includes('.flac'), 'the file input advertises the formats the store accepts');
	app.unmount();
	globalThis.fetch = realFetch;
	form.value = baseValue();
	notifyForm();
}

console.log('smoke test: all assertions passed');
