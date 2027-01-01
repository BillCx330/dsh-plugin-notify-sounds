/**
 * Client half of `dsh-plugin-notify-sounds`.
 *
 * A Module Loader package: this file is the package's `./client` export,
 * served to the page as a `window.__ModuleLoader__.load({ id, factory })`
 * registration. The factory receives the loader's `require`, so React is
 * resolved from the module table instead of being bundled a second time;
 * controls are implemented locally rather than importing unstable Client
 * packages (the current DSH plugin rule).
 *
 * What it contributes:
 *
 *   - a notification-sound engine over the Web Audio API: nine synthesized
 *     presets (no audio assets, nothing to download), an uploaded custom sound,
 *     and `none`;
 *   - two triggers read `ctx.uiSession.sessionStatus` (service key
 *     `uiSession:sessionStatus` since 0.4), the same facts the shipped
 *     sidebar status dots derive from — a pending approval or question
 *     appearing on a Session ("needs your decision"), and a running → idle
 *     transition ("task finished");
 *   - one `settings.section` page — 提示音 / Sounds — with the master
 *     switch, a volume slider, per-trigger preset pickers with preview, and
 *     a page-hidden-only option. Every row edits this package's volatile
 *     Host Config through `configForms`, exactly like DSH's own preference
 *     rows, so values persist in the profile patch and apply live.
 *
 * @module dsh-plugin-notify-sounds/client
 */

(() => {
/**
 * Stylesheet text shared by every activation of this bundle.
 *
 * DSH 0.2.2-rc.2+ installs module styles from the registration's `meta`
 * (`DocumentStyles` in the renderer), keyed by a path within the owning
 * package. Keeping the text outside the factory lets the metadata producer
 * stay lazy while still sharing one string across reloads; the renderer owns
 * the `<style>` element and removes it when the module record goes away.
 * Older shells ignore `meta`, so a mounted settings section reference-counts
 * a fallback `<style>` node only when no renderer-owned style is present.
 */
const STYLESHEET_PATH = "lib/client.css";
const CSS = [
			".dsh-notify-sounds-section{align-items:stretch;color:var(--dsw-alias-label-primary);flex-direction:column;gap:28px;width:100%;min-width:0;padding:8px 0;display:flex}",
			".dsh-notify-sounds-title{color:var(--dsw-alias-label-primary);margin:0 0 -4px;font-size:18px;font-weight:500;line-height:28px}",
			".dsh-notify-sounds-group{flex-direction:column;gap:10px;min-width:0;display:flex}",
			".dsh-notify-sounds-groupTitle{color:var(--dsw-alias-label-primary);margin:0;font-size:13px;font-weight:500;line-height:22px}",
			".dsh-notify-sounds-card{min-width:0;padding:0 16px;border:.5px solid var(--dsw-alias-settings-card-stroke,var(--dsw-alias-border-l2));border-radius:var(--dsw-radius-xl,20px);background:var(--dsw-alias-settings-card-fill,transparent)}",
			".dsh-notify-sounds-row{border-bottom:.5px solid var(--dsw-alias-border-l2);justify-content:space-between;align-items:center;gap:16px 24px;padding:16px 0;display:flex;flex-wrap:wrap}",
			".dsh-notify-sounds-row>div:first-child{flex:1;min-width:200px}",
			".dsh-notify-sounds-card>:last-child{border-bottom:none}",
			".dsh-notify-sounds-rowTitle{font-size:14px;line-height:20px}",
			".dsh-notify-sounds-rowDescription{color:var(--dsw-alias-label-secondary);margin-top:4px;font-size:12px;line-height:18px}",
			".dsh-notify-sounds-error{color:var(--dsw-alias-state-error-primary);margin-top:4px;font-size:12px;line-height:18px}",
			".dsh-notify-sounds-volume{align-items:center;gap:10px;flex:none;display:flex}",
			".dsh-notify-sounds-slider{-webkit-appearance:none;appearance:none;box-sizing:content-box;height:4px;border-radius:999px;width:168px;outline:none;cursor:pointer;border:none;padding:0;margin:0;--dsh-notify-sounds-fill:60%;background:linear-gradient(to right,var(--dsw-alias-brand-primary) 0%,var(--dsw-alias-brand-primary) var(--dsh-notify-sounds-fill),var(--dsw-alias-border-l1) var(--dsh-notify-sounds-fill),var(--dsw-alias-border-l1) 100%)}",
			".dsh-notify-sounds-slider:disabled{cursor:default;opacity:.5}",
			".dsh-notify-sounds-slider::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-brand-primary);border:none;box-shadow:none;cursor:pointer}",
			".dsh-notify-sounds-slider:disabled::-webkit-slider-thumb{cursor:default}",
			".dsh-notify-sounds-slider::-moz-range-thumb{width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-brand-primary);border:none;box-shadow:none;cursor:pointer}",
			".dsh-notify-sounds-slider:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:4px}",
			".dsh-notify-sounds-volumeValue{color:var(--dsw-alias-label-secondary);min-width:38px;text-align:right;font-size:12px;line-height:18px;font-variant-numeric:tabular-nums}",
			".dsh-notify-sounds-stackControl{align-items:center;justify-content:flex-end;gap:12px;flex-wrap:wrap;display:flex}",
			".dsh-notify-sounds-fileInput{display:none}",
			".dsh-notify-sounds-soundHead{display:flex;align-items:center;gap:10px;flex-wrap:wrap}",
			".dsh-notify-sounds-soundIndex{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;min-width:48px}",
			".dsh-notify-sounds-soundName{width:200px;height:28px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;outline:none}",
			".dsh-notify-sounds-soundName:focus-visible,.dsh-notify-sounds-time:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:1px}",
			".dsh-notify-sounds-soundName:disabled{cursor:default;opacity:.5}",

			".dsh-notify-sounds-customName{color:var(--dsw-alias-label-secondary);max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:18px}",
			".dsh-notify-sounds-time{color:var(--dsw-alias-label-primary);background:transparent;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;font-size:12px;line-height:18px;height:28px;padding:0 8px;font-variant-numeric:tabular-nums;outline:none;cursor:pointer}",
			".dsh-notify-sounds-time:focus-visible{border-color:var(--dsw-alias-brand-primary)}",
			".dsh-notify-sounds-time:disabled{cursor:default;opacity:.5}",
			".dsh-notify-sounds-quietRange{align-items:center;gap:8px;display:flex}",
			".dsh-notify-sounds-quietDash{color:var(--dsw-alias-label-tertiary)}",
			".dsh-notify-sounds-hint{color:var(--dsw-alias-label-tertiary);margin-top:4px;font-size:12px;line-height:18px}",
			".dsh-notify-sounds-button{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:4px;border:0;border-radius:var(--dsw-radius-md,8px);cursor:pointer;font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary);background:transparent;padding:0 14px}",
			".dsh-notify-sounds-button:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:2px}",
			".dsh-notify-sounds-button:disabled,.dsh-notify-sounds-button[aria-disabled='true']{cursor:not-allowed;opacity:.4}",
			".dsh-notify-sounds-button-md{height:36px}",
			".dsh-notify-sounds-button-sm{height:28px;font-size:12px;line-height:18px;padding:0 10px;border-radius:var(--dsw-radius-sm,6px)}",
			".dsh-notify-sounds-button-primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}",
			"@media (hover:hover){.dsh-notify-sounds-button-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}}",
			".dsh-notify-sounds-button-ghost:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active)}",
			"@media (hover:hover){.dsh-notify-sounds-button-ghost:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}}",
			".dsh-notify-sounds-button-outline{border:.5px solid transparent;background:transparent;box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsh-button-outline-color,var(--dsw-alias-border-l3))}",
			"@media (hover:hover){.dsh-notify-sounds-button-outline:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}}",
			".dsh-notify-sounds-button-toolbar{background:var(--dsw-alias-button-tool-bar-fill)}",
			"@media (hover:hover){.dsh-notify-sounds-button-toolbar:hover:not(:disabled){background:var(--dsw-alias-button-tool-bar-hover)}}",
			".dsh-notify-sounds-button-icon{display:inline-flex;width:16px;height:16px;align-items:center;justify-content:center}",
			".dsh-notify-sounds-switch{box-sizing:border-box;position:relative;flex:0 0 auto;width:36px;height:20px;padding:2px;border:0;border-radius:999px;corner-shape:round;background:var(--dsw-alias-border-l3);cursor:pointer}",
			".dsh-notify-sounds-switch[aria-checked='true']{background:var(--dsw-alias-brand-primary)}",
			".dsh-notify-sounds-switch:disabled,.dsh-notify-sounds-switch[aria-disabled='true']{cursor:default;opacity:.5}",
			".dsh-notify-sounds-switch:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}",
			".dsh-notify-sounds-switchThumb{display:block;width:16px;height:16px;border-radius:50%;corner-shape:round;background:var(--dsw-alias-label-primary-foreground);transition:transform 120ms ease}",
			".dsh-notify-sounds-switch[aria-checked='false'] .dsh-notify-sounds-switchThumb{background:var(--dsw-alias-switch-thumb)}",
			".dsh-notify-sounds-switch[aria-checked='true'] .dsh-notify-sounds-switchThumb{transform:translateX(16px)}",
			"@media (prefers-reduced-motion:reduce){.dsh-notify-sounds-switchThumb{transition:none}}",
			".dsh-notify-sounds-segmented{position:relative;display:inline-grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:2px;padding:4px;border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-interactive-bg-hover)}",
			".dsh-notify-sounds-segmentedIndicator{position:absolute;top:4px;left:4px;width:calc((100% - 8px - 2px * (var(--dsh-segment-count) - 1)) / var(--dsh-segment-count));height:calc(100% - 8px);border:0;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-bg-layer-1);box-shadow:var(--dsw-elevation-soft);transform:translateX(calc(var(--dsh-segment-index) * (100% + 2px)));transition:transform 160ms ease;pointer-events:none}",
			".dsh-notify-sounds-segmentedTab{box-sizing:border-box;position:relative;z-index:1;height:28px;padding:0 16px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:20px;font-weight:500;white-space:nowrap;cursor:pointer;transition:color 120ms ease}",
			".dsh-notify-sounds-segmentedTab[aria-checked='true']{color:var(--dsw-alias-label-primary)}",
			"@media (hover:hover){.dsh-notify-sounds-segmentedTab:hover:not(:disabled){color:var(--dsw-alias-label-primary)}}",
			".dsh-notify-sounds-segmentedTab:disabled{cursor:default;opacity:.4}",
			".dsh-notify-sounds-segmentedTab:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}",
			"@media (prefers-reduced-motion:reduce){.dsh-notify-sounds-segmentedIndicator,.dsh-notify-sounds-segmentedTab{transition:none}}",
			".dsh-notify-sounds-menuRoot{position:relative;display:inline-flex}",
			".dsh-notify-sounds-menuList{position:absolute;top:calc(100% + 4px);left:0;z-index:100;box-sizing:border-box;min-width:min(144px,calc(100vw - 24px));max-width:min(360px,calc(100vw - 24px));max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow-y:auto;padding:4px;display:flex;flex-direction:column;border:0;border-radius:var(--dsw-radius-lg,12px);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);background:var(--dsw-menu-surface-fill,var(--dsw-alias-bg-layer-1,Canvas));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.18));--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2)}",
			/* An author `display:flex` outranks the browser's default [hidden] rule, so a closed list must opt out explicitly or every picker renders open at once. */
			".dsh-notify-sounds-menuList[hidden]{display:none}",
			".dsh-notify-sounds-menuList[data-align='end']{left:auto;right:0}",
			".dsh-notify-sounds-menuItem{display:flex;align-items:center;gap:6px;width:100%;min-height:34px;padding:6px 8px;border:0;border-radius:var(--dsw-radius-md,8px);background:transparent;cursor:pointer;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary);text-align:left}",
			"@media (hover:hover){.dsh-notify-sounds-menuItem:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}}",
			".dsh-notify-sounds-menuItem:focus-visible{background:var(--dsw-alias-interactive-bg-hover);outline:none}",
			".dsh-notify-sounds-menuItem:disabled{cursor:not-allowed;opacity:.4}",
			".dsh-notify-sounds-menuLabel{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
			".dsh-notify-sounds-menuCheck{flex:none;width:14px;height:14px;color:var(--dsw-alias-label-primary)}",
].join("");

window.__ModuleLoader__.load({
	id: "dsh-plugin-notify-sounds",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		const React = require("react");
		const { createElement: h, useCallback, useEffect, useRef, useState } = React;

		//#region styles
		/**
		 * Whether this page is running inside the Desktop shell rather than a
		 * real browser.
		 *
		 * Derived from what the page can see: the shell serves the same bundle
		 * over its own `dsh-app:` protocol and ships an Electron user agent,
		 * while a browser serves it over http(s) with no Electron token. Either
		 * signal alone would do; using both keeps one of them changing its mind
		 * from flipping the answer.
		 */
		const isDesktopShell = () => {
			if (typeof location !== "undefined" && location.protocol === "dsh-app:") return true;
			return typeof navigator !== "undefined" && /Electron/i.test(navigator.userAgent ?? "");
		};

		/**
		 * The Desktop's own version, read off the user agent.
		 *
		 * Electron puts the app in the UA as `@deepseek-ai/dsh-desktop/<version>`;
		 * a browser does not, which is exactly the difference that matters —
		 * outside the shell there is no version to branch on.
		 *
		 * @returns `major.minor.patch`, or undefined outside the Desktop.
		 */
		function desktopVersion() {
			const ua = typeof navigator === "undefined" ? "" : String(navigator.userAgent);
			const match = /@deepseek-ai\/dsh-desktop\/(\d+\.\d+\.\d+)/iu.exec(ua);
			return match === null ? undefined : match[1];
		}

		/**
		 * Whether a `major.minor.patch` string is at least `floor`.
		 *
		 * Numeric per segment rather than string order: `0.10.0` is newer than
		 * `0.9.0`, and a lexical compare gets that backwards.
		 *
		 * @param version - the version to test, or undefined when unknown.
		 * @param floor - the lowest version that counts.
		 * @returns whether the version is known and meets the floor.
		 */
		function atLeastVersion(version, floor) {
			if (typeof version !== "string") return false;
			const a = version.split(".").map(Number);
			const b = floor.split(".").map(Number);
			for (let i = 0; i < 3; i += 1) {
				if (a[i] !== b[i]) return a[i] > b[i];
			}
			return true;
		}

		/**
		 * Whether the page is on macOS.
		 *
		 * Note this is a pure OS check: it matches macOS browsers too. The
		 * places that need "macOS DESKTOP SHELL" combine this with
		 * `isDesktopShell()`, because the window chrome that breaks the title
		 * alert (`titleBarStyle: "hiddenInset"`) is the shell's own choice —
		 * a macOS browser tab shows the document title like any other.
		 */
		const isMac = () => typeof navigator !== "undefined" && /Mac/i.test(`${navigator.platform ?? ""} ${navigator.userAgent ?? ""}`);

		/**
		 * Whether the page is on Windows.
		 *
		 * Like {@link isMac}, a bare OS check; the taskbar badge additionally
		 * requires the Desktop shell because a browser has no DSH window in the
		 * Windows taskbar.
		 */
		const isWindows = () => typeof navigator !== "undefined" && /Win/i.test(`${navigator.platform ?? ""} ${navigator.userAgent ?? ""}`);

		/** Whether the native taskbar badge can work in this environment. */
		const taskbarBadgeSupported = () => isWindows() && isDesktopShell();

		/**
		 * Whether the title mark is real on this page but NOT drawn on the title
		 * bar: the macOS Desktop shell.
		 *
		 * `titleBarStyle: "hiddenInset"` removes the bar's text, so the mark
		 * cannot be read where a Windows user reads it. The title itself is
		 * still the window's title, though, and three surfaces read it:
		 *
		 *   - the macOS application menu ships the native Window menu
		 *     (`{ role: "windowMenu" }`), which lists windows by their title;
		 *   - Mission Control and App Exposé label each window with it;
		 *   - the Dock's window list does the same.
		 *
		 * The reason to believe the page title reaches those surfaces, rather
		 * than the shell pinning one of its own, is that the shell never opts
		 * out: its main window registers no `page-title-updated` handler (only
		 * the policy-login window calls `preventDefault`), and the web Client
		 * assigns `document.title` per conversation
		 * (`DocumentTitle.tsx`: `${title} — ${productTitle}`). The same
		 * propagation is what the Host half's Windows raise already depends on
		 * when it finds the window by title.
		 *
		 * So the switch stays ENABLED and only the copy changes: it says where
		 * the mark is visible instead of claiming there is nowhere to look. An
		 * earlier release disabled it, on the assumption that a hidden bar meant
		 * a hidden title; that assumption was wrong and made a working feature
		 * unreachable.
		 *
		 * @returns whether the macOS Desktop's hidden title bar applies.
		 */
		const titleFlashHiddenTitleBar = () => isMac() && isDesktopShell();

		/** Stylesheet class names, one projection the components read. */
		const css = {
			section: "dsh-notify-sounds-section",
			title: "dsh-notify-sounds-title",
			group: "dsh-notify-sounds-group",
			groupTitle: "dsh-notify-sounds-groupTitle",
			card: "dsh-notify-sounds-card",
			row: "dsh-notify-sounds-row",
			rowTitle: "dsh-notify-sounds-rowTitle",
			rowDescription: "dsh-notify-sounds-rowDescription",
			error: "dsh-notify-sounds-error",
			hint: "dsh-notify-sounds-hint",
			volume: "dsh-notify-sounds-volume",
			slider: "dsh-notify-sounds-slider",
			volumeValue: "dsh-notify-sounds-volumeValue",
			stackControl: "dsh-notify-sounds-stackControl",
			fileInput: "dsh-notify-sounds-fileInput",
			customName: "dsh-notify-sounds-customName",
			soundHead: "dsh-notify-sounds-soundHead",
			soundIndex: "dsh-notify-sounds-soundIndex",
			soundName: "dsh-notify-sounds-soundName",
			timeInput: "dsh-notify-sounds-time",
			quietRange: "dsh-notify-sounds-quietRange",
			quietDash: "dsh-notify-sounds-quietDash",
		};

		/** The renderer-owned style element DSH 0.2.2-rc.2+ materializes from `meta.stylesheets`. */
		const RENDERER_STYLE_SELECTOR = 'style[data-plugin="dsh-plugin-notify-sounds"][data-path="lib/client.css"]';
		/** Mounted sections currently borrowing the legacy fallback stylesheet. */
		let legacyStylesheetRefs = 0;
		/** The fallback style element, shared by every mounted section on an older shell. */
		let legacyStylesheetElement = null;

		/**
		 * Keep the settings page styled on shells older than module metadata
		 * styles (DSH 0.2.1 / 0.2.2-rc.1): those ignore registration `meta`, so
		 * the renderer never installs our stylesheet. In 0.2.2-rc.2+ the
		 * renderer's own `<style data-plugin data-path>` is already present and
		 * this does nothing. Ownership stays reference-counted so concurrent
		 * sections share one node and the last unmount removes it.
		 *
		 * @returns the release callback for this borrower.
		 */
		function acquireLegacyStylesheet() {
			if (typeof document === "undefined") return () => {};
			let installed = null;
			try {
				installed = typeof document.querySelector === "function" ? document.querySelector(RENDERER_STYLE_SELECTOR) : null;
			} catch {}
			if (installed !== null && installed !== undefined) return () => {};
			legacyStylesheetRefs += 1;
			if (legacyStylesheetRefs === 1) {
				try {
					const tag = document.createElement("style");
					tag.setAttribute("data-plugin-css", "dsh-plugin-notify-sounds");
					tag.textContent = CSS;
					const host = document.head ?? document.body;
					if (host === null || host === undefined || typeof host.appendChild !== "function") throw new Error("no style host");
					host.appendChild(tag);
					legacyStylesheetElement = tag;
				} catch {
					legacyStylesheetRefs -= 1;
					return () => {};
				}
			}
			let released = false;
			return () => {
				if (released) return;
				released = true;
				legacyStylesheetRefs = Math.max(0, legacyStylesheetRefs - 1);
				if (legacyStylesheetRefs !== 0 || legacyStylesheetElement === null) return;
				const tag = legacyStylesheetElement;
				legacyStylesheetElement = null;
				try {
					if (typeof tag.remove === "function") tag.remove();
					else tag.parentNode?.removeChild?.(tag);
				} catch {}
			};
		}

		//#region local controls
		// DSH's Client packages are not a stable import surface for third-party
		// plugins ("do not require ui-primitives" in the current plugin rules):
		// every package can change shape between releases, and a throwing
		// component blanks the slot it was registered into. These controls copy
		// the small amount of markup, token-driven styling and keyboard
		// behaviour this section needs, under this package's own class prefix.

		/** Fallback unique id when React's `useId` is unavailable (older React/test doubles). */
		let fallbackIdCounter = 0;
		const reactUseId = typeof React.useId === "function" ? React.useId : function useFallbackId() {
			const ref = useRef(null);
			if (ref.current === null) {
				fallbackIdCounter += 1;
				ref.current = `dsh-notify-sounds-${fallbackIdCounter}`;
			}
			return ref.current;
		};
		const useInstanceId = () => reactUseId();
		/** Keep a React id usable in DOM ids and CSS selectors without losing uniqueness. */
		const sanitizeId = (value) => String(value).replace(/[^a-zA-Z0-9_-]/g, "_");

		/** Small current-color product icons, copied from the official artwork. */
		function IconPlayOutlineRegular({ size = 16 }) {
			return h("svg", {
				width: size,
				height: size,
				viewBox: "0 0 16 16",
				fill: "none",
				"aria-hidden": true,
			}, [
				h("path", { key: "ring", d: "M8 14.5C11.5899 14.5 14.5 11.5899 14.5 8C14.5 4.41015 11.5899 1.5 8 1.5C4.41015 1.5 1.5 4.41015 1.5 8C1.5 11.5899 4.41015 14.5 8 14.5Z", stroke: "currentColor", strokeWidth: 1, vectorEffect: "non-scaling-stroke" }),
				h("path", { key: "tri", d: "M10.3329 7.91346C10.3996 7.95195 10.3996 8.04818 10.3329 8.08667L6.78304 10.1362C6.71638 10.1747 6.63304 10.1266 6.63304 10.0496L6.63304 5.95055C6.63304 5.87357 6.71638 5.82546 6.78304 5.86395L10.3329 7.91346Z", stroke: "currentColor", strokeWidth: 1, vectorEffect: "non-scaling-stroke" }),
			]);
		}

		function IconChevronDownOutlineMedium({ size = 14 }) {
			return h("svg", {
				width: size,
				height: size,
				viewBox: "1 1 14 14",
				fill: "none",
				"aria-hidden": true,
			}, h("path", { d: "M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6", stroke: "currentColor", strokeWidth: 1.3, vectorEffect: "non-scaling-stroke" }));
		}

		function IconCheckOutlineRegular({ size = 14 }) {
			return h("svg", {
				width: size,
				height: size,
				viewBox: "0 0 16 16",
				fill: "none",
				"aria-hidden": true,
			}, h("path", { d: "M2.25 8.5L5.49732 11.7473C5.90519 12.1552 6.57263 12.1344 6.95426 11.7018L13.75 4", stroke: "currentColor", strokeWidth: 1, vectorEffect: "non-scaling-stroke" }));
		}

		/** Render the button markup; split out so the forwardRef and fallback paths stay identical. */
		function renderButton({ variant = "ghost", size = "md", icon, trailingIcon, className, children, ref: _ref, ...rest }, ref) {
			const leading = icon != null
				? h("span", { key: "icon", className: "dsh-notify-sounds-button-icon", "aria-hidden": true }, icon)
				: null;
			const trailing = trailingIcon != null
				? h("span", { key: "trailing", className: "dsh-notify-sounds-button-icon", "aria-hidden": true }, trailingIcon)
				: null;
			return h("button", {
				ref,
				type: "button",
				className: ["dsh-notify-sounds-button", `dsh-notify-sounds-button-${variant}`, `dsh-notify-sounds-button-${size}`, className].filter(Boolean).join(" "),
				...rest,
			}, ...[leading, trailing === null ? children : [children, trailing]].flat().filter((part) => part !== null && part !== undefined));
		}

		/** Token-styled button matching the official ghost/outline/primary/toolbar controls. */
		const Button = typeof React.forwardRef === "function"
			? React.forwardRef(function Button(props, ref) { return renderButton(props, ref); })
			: function Button(props) { return renderButton(props, props.ref); };

		/** Two-state switch; `aria-checked` drives the visual state and async handlers own a busy guard. */
		function Switch({ id, checked, onChange, label, disabled = false, title, className, autoFocus, describedBy }) {
			const autoId = useInstanceId();
			const controlId = id ?? autoId;
			const [busy, setBusy] = useState(false);
			const busyRef = useRef(false);
			const activate = () => {
				if (disabled || busyRef.current) return undefined;
				let result;
				try {
					result = onChange(!checked);
				} catch (error) {
					result = Promise.reject(error);
				}
				if (result !== null && typeof result === "object" && typeof result.then === "function") {
					busyRef.current = true;
					setBusy(true);
					return Promise.resolve(result).then(() => {}, () => {}).finally(() => {
						busyRef.current = false;
						setBusy(false);
					});
				}
				return result;
			};
			return h("button", {
				id: controlId,
				type: "button",
				role: "switch",
				"aria-checked": checked,
				"aria-label": label,
				"aria-describedby": describedBy,
				"aria-disabled": disabled || busy ? true : undefined,
				"aria-busy": busy ? true : undefined,
				title,
				// Keep the control focusable while a write is in flight so
				// keyboard users do not lose their place after every toggle;
				// `busyRef` already refuses re-entry.
				disabled,
				autoFocus,
				className: ["dsh-notify-sounds-switch", className].filter(Boolean).join(" "),
				onClick: activate,
			}, h("span", { className: "dsh-notify-sounds-switchThumb" }));
		}

		/** Segmented radiogroup with a sliding indicator and roving tabindex. */
		function SegmentedControl({ id, value, options, onChange, label, disabled = false, className, describedBy }) {
			const autoId = useInstanceId();
			const baseId = `${id ?? "dsh-notify-sounds-segmented"}-${sanitizeId(autoId)}`;
			const listRef = useRef(null);
			const selected = options.findIndex((option) => option.value === value);
			// Keep one enabled radio in the tab order even when the stored
			// value matches a disabled option or no option at all.
			const enabledSelected = options.findIndex((option) => option.value === value && option.disabled !== true);
			const firstEnabled = options.findIndex((option) => option.disabled !== true);
			const tabbableIndex = enabledSelected >= 0 ? enabledSelected : firstEnabled;
			const walkBase = selected >= 0 && options[selected]?.disabled !== true
				? selected
				: tabbableIndex >= 0 ? tabbableIndex : 0;
			const optionAt = (from, step) => {
				for (let offset = 1; offset < options.length; offset += 1) {
					const candidate = options[((from + step * offset) % options.length + options.length) % options.length];
					if (candidate !== undefined && candidate.disabled !== true) return candidate;
				}
				return undefined;
			};
			// A walk key reports the next value and the owner re-renders with it;
			// the keyboard then follows the selection so the roving tabindex stays usable.
			useEffect(() => {
				const root = listRef.current;
				if (root === null || typeof document === "undefined") return;
				if (typeof root.contains === "function" && !root.contains(document.activeElement)) return;
				const active = root.querySelector?.('[role="radio"][tabindex="0"]');
				active?.focus?.();
			}, [value]);
			const onKeyDown = (event) => {
				if (event?.defaultPrevented || event?.isComposing || event?.ctrlKey || event?.altKey || event?.metaKey) return;
				if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event?.key)) return;
				event.preventDefault?.();
				const enabled = options.filter((option) => option.disabled !== true);
				if (enabled.length === 0) return;
				let target;
				if (event.key === "Home") target = enabled[0];
				else if (event.key === "End") target = enabled[enabled.length - 1];
				else target = optionAt(walkBase, event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1);
				if (target !== undefined && target.value !== value) onChange(target.value);
			};
			return h("div", {
				ref: listRef,
				role: "radiogroup",
				"aria-label": label,
				className: ["dsh-notify-sounds-segmented", className].filter(Boolean).join(" "),
				style: { "--dsh-segment-count": String(options.length), "--dsh-segment-index": String(selected >= 0 ? selected : 0) },
			}, [
				h("span", { key: "indicator", "aria-hidden": true, className: "dsh-notify-sounds-segmentedIndicator" }),
				...options.map((option, index) => {
					const checked = option.value === value;
					const tabbable = index === tabbableIndex;
					return h("button", {
						key: String(option.value),
						id: `${baseId}-${option.value}`,
						type: "button",
						role: "radio",
						"aria-checked": checked,
						"aria-describedby": describedBy,
						tabIndex: tabbable ? 0 : -1,
						disabled: disabled || option.disabled === true,
						title: option.title,
						className: "dsh-notify-sounds-segmentedTab",
						onClick: () => { if (!checked) onChange(option.value); },
						onKeyDown,
					}, option.label);
				}),
			]);
		}

		/** Enabled menu items, in DOM order. */
		const menuButtons = (list) => Array.from(list?.querySelectorAll?.('button[role="menuitemradio"]:not(:disabled)') ?? []);

		/** Keep one roving tab stop on the focused (or selected) menu item. */
		const syncMenuRoving = (list, active) => {
			if (list === null || list === undefined || typeof list.querySelectorAll !== "function") return;
			for (const item of list.querySelectorAll('button[role="menuitemradio"]')) {
				const tabIndex = item === active ? 0 : -1;
				item.tabIndex = tabIndex;
				item.setAttribute?.("tabindex", String(tabIndex));
			}
		};

		/** Clear inline positioning applied by the fixed-placement helper. */
		const clearMenuPosition = (list) => {
			if (list === null || list === undefined || list.style === undefined) return;
			for (const property of ["position", "top", "bottom", "left", "right", "maxHeight"]) {
				list.style[property] = "";
			}
		};

		/**
		 * Place an open menu with fixed positioning when layout measurements are
		 * available: keeps it inside the viewport, flips above when there is no
		 * room below, and avoids clipping by an ancestor overflow container.
		 * Without measurements (SSR, a minimal test DOM) the CSS absolute
		 * fallback remains in charge.
		 */
		const positionMenu = (root, list, trigger, align) => {
			if (!list || !trigger || typeof trigger.getBoundingClientRect !== "function") return;
			const rect = trigger.getBoundingClientRect();
			if (rect === null || rect === undefined) return;
			const win = typeof window !== "undefined" ? window : undefined;
			const vw = Number(win?.innerWidth) || Number(document.documentElement?.clientWidth) || 0;
			const vh = Number(win?.innerHeight) || Number(document.documentElement?.clientHeight) || 0;
			if (!(vw > 0 && vh > 0)) return;
			if ((rect.width ?? 0) === 0 && (rect.height ?? 0) === 0 && (rect.top ?? 0) === 0 && (rect.bottom ?? 0) === 0) return;
			const listRect = typeof list.getBoundingClientRect === "function" ? list.getBoundingClientRect() : undefined;
			const width = Number(list.offsetWidth) || Number(listRect?.width) || 0;
			const naturalHeight = Number(list.scrollHeight) || Number(listRect?.height) || 0;
			const margin = 12;
			const gap = 4;
			const below = vh - rect.bottom - gap - margin;
			const above = rect.top - gap - margin;
			const openAbove = below < Math.min(naturalHeight > 0 ? naturalHeight : 160, 160) && above > below;
			list.style.position = "fixed";
			if (openAbove) {
				list.style.top = "auto";
				list.style.bottom = `${Math.max(margin, Math.round(vh - rect.top + gap))}px`;
				list.style.maxHeight = `${Math.max(80, Math.min(vh - 2 * margin, above))}px`;
			} else {
				list.style.bottom = "auto";
				list.style.top = `${Math.max(margin, Math.round(rect.bottom + gap))}px`;
				list.style.maxHeight = `${Math.max(80, Math.min(vh - 2 * margin, below))}px`;
			}
			if (width > 0) {
				const preferred = align === "end" ? rect.right - width : rect.left;
				const clamped = Math.max(margin, Math.min(preferred, Math.max(margin, vw - margin - width)));
				list.style.left = `${Math.round(clamped)}px`;
				list.style.right = "auto";
			} else if (align === "end") {
				list.style.left = "auto";
				list.style.right = `${Math.max(margin, Math.round(vw - rect.right))}px`;
			} else {
				list.style.left = `${Math.max(margin, Math.min(rect.left, vw - margin))}px`;
				list.style.right = "auto";
			}
		};

		/** Anchored dropdown menu with check-mark selection and full keyboard focus handling. */
		function Menu({ open, anchor, items = [], selectedId, onSelect, onClose, align = "start", initialFocus = "selected" }) {
			const rootRef = useRef(null);
			const listRef = useRef(null);
			const closeRef = useRef(onClose);
			closeRef.current = onClose;
			const selectRef = useRef(onSelect);
			selectRef.current = onSelect;
			useEffect(() => {
				if (!open || typeof document === "undefined") return undefined;
				const root = () => rootRef.current;
				const list = () => listRef.current;
				const trigger = () => {
					const current = root();
					return current?.querySelector?.('button[aria-haspopup="menu"]') ?? current?.querySelector?.("button") ?? null;
				};
				const listNode = list();
				// Opening focuses the selected enabled item (or the first enabled
				// one) and scrolls it into view inside a long picker list.
				const initialOptions = menuButtons(listNode);
				const initialSelected = initialOptions.find((item) => item.getAttribute?.("aria-checked") === "true");
				const focusedOption = initialFocus === "last"
					? initialOptions[initialOptions.length - 1]
					: initialFocus === "first"
						? initialOptions[0]
						: initialSelected ?? initialOptions[0];
				if (focusedOption !== undefined) {
					syncMenuRoving(listNode, focusedOption);
					focusedOption.focus?.();
				}
				const inside = (node) => {
					if (node === null || node === undefined) return false;
					const currentRoot = root();
					const currentList = list();
					return currentRoot?.contains?.(node) === true || currentList?.contains?.(node) === true;
				};
				const reposition = (event) => {
					// Scrolling inside the menu (or its own trigger) must not
					// reposition it: clearing maxHeight mid-scroll resets the
					// list's scroll position and fights the user.
					const target = event?.target;
					if (target !== undefined && target !== null && inside(target)) return;
					clearMenuPosition(listNode);
					positionMenu(root(), listNode, trigger(), align);
				};
				reposition();
				if (initialSelected !== undefined) {
					// Scroll only after positioning: applying maxHeight/position
					// afterwards can reset or fight the scroll offset.
					try {
						initialSelected.scrollIntoView?.({ block: "nearest" });
					} catch {}
				}
				if (typeof window !== "undefined" && typeof window.addEventListener === "function") window.addEventListener("resize", reposition);
				document.addEventListener("scroll", reposition, true);
				const onPointerDown = (event) => {
					const target = event?.target;
					if (inside(target)) return;
					closeRef.current?.();
				};
				// Activating another popup trigger closes this menu even when that
				// trigger stops its pointer presses from bubbling.
				const onOtherTrigger = (event) => {
					const target = event?.target;
					const other = typeof target?.closest === "function" ? target.closest("[aria-haspopup]") : null;
					if (other === null || other === undefined) return;
					if (inside(other)) return;
					closeRef.current?.();
				};
				const onKeyDown = (event) => {
					if (event === null || event === undefined) return;
					if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.altKey || event.metaKey) return;
					const currentList = list();
					const currentTrigger = trigger();
					const focused = document.activeElement;
					const insideList = focused !== null && focused !== undefined && currentList?.contains?.(focused) === true;
					const currentRoot = root();
					const onTrigger = focused !== null && focused !== undefined
						&& !insideList
						&& (focused === currentTrigger || currentRoot?.contains?.(focused) === true);
					const anchored = insideList || onTrigger;
					if (event.key === "Escape") {
						event.preventDefault?.();
						closeRef.current?.();
						currentTrigger?.focus?.();
						return;
					}
					if (!anchored) return;
					const options = menuButtons(currentList);
					if (event.key === "Tab") {
						if (event.shiftKey) {
							event.preventDefault?.();
							closeRef.current?.();
							currentTrigger?.focus?.();
							return;
						}
						if (onTrigger) {
							event.preventDefault?.();
							if (options.length > 0) {
								options[0].focus?.();
								syncMenuRoving(currentList, options[0]);
							}
							return;
						}
						// Tab settles the focused row like Enter; the menu then closes
						// and focus returns to the trigger.
						if (insideList && focused?.getAttribute?.("role") === "menuitemradio") {
							event.preventDefault?.();
							if (focused.disabled !== true) {
								focused.click?.();
							} else {
								closeRef.current?.();
								currentTrigger?.focus?.();
							}
						}
						return;
					}
					if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
					if (options.length === 0) return;
					event.preventDefault?.();
					let next;
					if (event.key === "Home") next = options[0];
					else if (event.key === "End") next = options[options.length - 1];
					else if (insideList) {
						const index = options.indexOf(focused);
						const step = event.key === "ArrowDown" ? 1 : -1;
						next = index >= 0
							? options[(index + step + options.length) % options.length]
							: options[event.key === "ArrowDown" ? 0 : options.length - 1];
					} else {
						// From the trigger, ArrowDown enters the first item and
						// ArrowUp enters the last one.
						next = options[event.key === "ArrowDown" ? 0 : options.length - 1];
					}
					if (next !== undefined) {
						next.focus?.();
						syncMenuRoving(currentList, next);
					}
				};
				document.addEventListener("pointerdown", onPointerDown, true);
				document.addEventListener("click", onOtherTrigger, true);
				document.addEventListener("keydown", onKeyDown, true);
				return () => {
					if (typeof window !== "undefined" && typeof window.removeEventListener === "function") window.removeEventListener("resize", reposition);
					document.removeEventListener("scroll", reposition, true);
					document.removeEventListener("pointerdown", onPointerDown, true);
					document.removeEventListener("click", onOtherTrigger, true);
					document.removeEventListener("keydown", onKeyDown, true);
					clearMenuPosition(listNode);
				};
			}, [open, align, initialFocus]);
			const firstEnabled = items.find((item) => item.disabled !== true);
			const selectedEnabled = items.some((item) => item.id === selectedId && item.disabled !== true);
			const tabbableId = selectedEnabled ? selectedId : firstEnabled?.id;
			return h("span", { ref: rootRef, className: "dsh-notify-sounds-menuRoot" }, anchor, h("div", {
				key: "list",
				ref: listRef,
				role: open ? "menu" : undefined,
				hidden: !open,
				className: "dsh-notify-sounds-menuList",
				"data-align": align === "end" ? "end" : "start",
			}, items.map((item) => {
				const selected = item.id === selectedId;
				const itemDisabled = item.disabled === true;
				return h("button", {
					key: item.id,
					type: "button",
					role: "menuitemradio",
					"aria-checked": selected,
					"data-menu-item": item.id,
					disabled: itemDisabled,
					tabIndex: !itemDisabled && item.id === tabbableId ? 0 : -1,
					className: "dsh-notify-sounds-menuItem",
					onClick: () => {
						if (itemDisabled) return;
						selectRef.current?.(item.id);
						triggerRefocus(rootRef);
					},
					onFocus: (event) => {
						syncMenuRoving(listRef.current, event?.currentTarget);
					},
				}, h("span", { key: "label", className: "dsh-notify-sounds-menuLabel" }, item.label), selected ? h("span", { key: "check", className: "dsh-notify-sounds-menuCheck", "aria-hidden": true }, h(IconCheckOutlineRegular, { size: 14 })) : null);
			})));
		}

		/** Hand focus back to the menu trigger after selection or keyboard dismissal. */
		function triggerRefocus(rootRef) {
			const current = rootRef.current;
			const trigger = current?.querySelector?.('button[aria-haspopup="menu"]') ?? current?.querySelector?.("button");
			trigger?.focus?.();
		}
		//#endregion

		//#region locales
		/** Locale namespace owned by this package's copy. */
		const NS = "notify-sounds";

		/** Simplified Chinese dictionary (the key-set source of truth). */
		const zh = {
			"nav": "提示音",
			"title": "提示音",
			"group.sounds": "提示音与音量",
			"group.custom": "自定义音频",
			"group.alerts": "提醒方式",
			"group.taskbar": "任务栏红点",
			"group.repeat": "重复与静音",
			"group.update": "更新",
			"enabled.title": "启用提醒",
			"enabled.description": "关闭后停止一切提醒（提示音、系统通知、窗口标题标记、任务栏红点与重复提醒）",
			"volume.title": "音量",
			"volume.description": "调整提示音的播放音量",
			"decision.title": "需要审批时",
			"decision.description": "智能体发起审批或计划确认时播放",
			"question.title": "收到提问时",
			"question.description": "智能体向你提问时播放",
			"completion.title": "任务完成时",
			"completion.description": "会话由运行转为空闲时播放",
			"goalFinalOnly.title": "目标模式下只在最终轮提醒",
			"goalFinalOnly.description": "目标模式会自动进行多轮；开启后中间轮结束时保持安静，只在目标结束（或暂停、被阻塞）时响一次。普通对话不受影响",
			"subagent.title": "子智能体的提醒",
			"subagent.description": "子智能体（后台任务）完成或需要决策时也提醒；关闭后只提醒主对话",
			"onlyWhenHidden.title": "仅在你离开时提示",
			"onlyWhenHidden.description": "页面隐藏或窗口失去焦点时才提醒（包括提示音、系统通知与重复提醒）；正在使用的窗口保持安静",
			"custom.title": "自定义音频",
			"custom.description": "添加自己的音频，然后在上面的提醒里选用其中一个。支持 mp3 / wav / ogg / m4a / flac，最多 3 个，每个不超过 15 秒、3 MB。",
			"custom.add": "添加音频",
			"custom.limit": "已添加 3 个，移除一个后才能继续添加",
			"custom.index": "音频 {index}",
			"custom.rename": "名称",
			"custom.nameLabel": "名称：{name}",
			"custom.namePlaceholder": "给这个音频起个名字",
			"custom.unused": "还没有提醒使用它",
			"custom.usedBy": "被这些提醒使用：{names}。移除后它们会恢复默认音效。",
			"custom.fallbackName": "自定义音频 {index}",
			"custom.remove": "移除",
			"custom.confirmRemove": "确认移除",
			"custom.removeFailed": "移除失败，请重试",
			"custom.addFailed": "没有保存成功，请重试",
			"custom.ioFailed": "无法写入 DSH profile 目录（可能没有写入权限或磁盘空间不足），请检查后重试",
			"custom.noProfile": "当前安装找不到可用的 DSH profile 目录，无法保存自定义音频",
			"custom.tooLarge": "文件超过 3 MB，请压缩或换一个后重试",
			"custom.tooLong": "这个音频有 {seconds} 秒，超过 15 秒上限，请剪短后重试",
			"custom.silent": "这个音频没有声音，或者短到听不见，请换一个",
			"custom.undecodable": "打不开这个音频：文件可能已损坏，或当前环境无法解码这种格式（支持 mp3 / wav / ogg / m4a / flac）",
			"custom.unreadable": "读不到这个文件：它可能已被移动，或没有读取权限，请重新选择",
			"custom.missing": "音频文件找不到了（可能被删除或被杀毒软件隔离），会改用默认音效。移除这一项后重新添加即可",
			"settings.loading": "正在读取设置…",
			"settings.unavailable": "当前环境未提供提示音设置",
			"settings.readOnly": "当前 profile 为只读，设置无法修改",
			"systemNotify.title": "系统通知",
			"systemNotify.description": "页面处于后台或窗口失去焦点时弹出系统通知，标题通常用当前对话的名字，点击可回到窗口",
			"systemNotify.granted": "已授权系统通知",
			"systemNotify.denied": "通知权限被拒绝，请在浏览器或系统设置中允许后重试",
			"systemNotify.default": "尚未授权系统通知；打开开关时会请求通知权限",
			"systemNotify.retry": "上次弹出系统通知失败；请检查浏览器与系统设置是否允许通知，下一次提醒时会再次尝试",
			"systemNotify.unsupported": "当前环境不支持系统通知",
			"titleFlash.title": "窗口标题提醒",
			"titleFlash.description": "页面隐藏（最小化、被遮挡或切到其他标签页）时，在窗口标题前加文字标记（待处理 / 已完成），便于在任务栏察觉；回到页面后自动清除；仅窗口失焦不会触发",
			"titleFlash.macDescription": "页面隐藏时，在窗口标题前加文字标记（待处理 / 已完成），回到页面后自动清除；仅窗口失焦不会触发",
			"titleFlash.macHint": "macOS 不显示标题栏文字；请到「窗口」菜单、Mission Control 或 Dock 图标的窗口列表里看（标题形如「待处理 会话名 — DeepSeek Harness」）",
			"titleFlash.pending": "待处理",
			"titleFlash.done": "已完成",
			"taskbarBadge.title": "任务栏红点提醒",
			"taskbarBadge.description": "离开 DSH 时，在 Windows 任务栏的 DSH 图标上显示未读红点；回到窗口（可见且聚焦）后自动清除",
			"taskbarBadge.unsupported": "仅 Windows 桌面版可用",
			"taskbarBadgeShowCount.title": "在红点内显示未读数量",
			"taskbarBadgeShowCount.description": "关闭时只显示纯红点；开启时在红点内显示离开期间累计的未读提醒数，超过 9 显示 9+",
			"taskbarBadgeSize.title": "红点大小",
			"taskbarBadgeSize.description": "调整任务栏红点的尺寸；红点内的未读数字会随之一起缩放",
			"taskbarBadgeSize.small": "小",
			"taskbarBadgeSize.medium": "中",
			"taskbarBadgeSize.large": "大",
			"taskbarBadge.dotDescription": "有未读提醒",
			"taskbarBadge.countDescription": "{count} 条未读提醒",
			"renotify.title": "未处理决策重复提醒",
			"renotify.description": "有决策一直未处理时，每隔设定时间重新提醒；只要你已经看过它一眼（它出现时你正在窗口，或之后回到过窗口），就不再重复提醒，即使再切走也一样",
			"renotify.browserHint": "浏览器的后台标签页会节流计时器，重复间隔可能被拉长（1 分钟档尤其明显）",
			"renotify.interval": "重复间隔",
			"renotify.minutes": "{n} 分钟",
			"quiet.title": "静音时段",
			"quiet.description": "每天此时间段内不发出任何提醒（可跨午夜，如 22:00 至次日 08:00；起止时间相同视为未设置静音）",
			"quiet.start": "开始时间",
			"quiet.end": "结束时间",
			"preview": "试听",
			"saveFailed": "保存失败，请重试",
			"sound.none": "无声",
			"sound.bell": "双音铃",
			"sound.chime": "风铃",
			"sound.ding": "单音叮",
			"sound.drop": "水滴",
			"sound.pulse": "脉冲",
			"sound.arc": "上行琶音",
			"sound.coin": "金币",
			"sound.success": "达成",
			"sound.knock": "敲门",
			"sound.custom": "自定义",
			"notify.decision.title": "需要你的决策",
			"notify.decision.body": "智能体正在等待你的决定",
			"notify.decision.event": "需要你的决策：{detail}",
			"notify.completion.title": "任务完成",
			"notify.completion.body": "智能体已完成当前任务",
			"update.title": "更新",
			"update.description": "从 npm 及国内镜像检查本插件的新版本；升级可在左侧栏「插件」完成，或按下方指引操作。",
			"update.auto": "自动检查更新",
			"update.auto.description": "每天最多静默检查一次；发现新版只在下方显示，不会弹出系统通知",
			"update.check": "检查更新",
			"update.current": "当前版本",
			"update.currentUnknown": "无法读取当前版本",
			"update.idle": "尚未检查",
			"update.checking": "检查中…",
			"update.uptodate": "已是最新",
			"update.available": "有新版 {version}",
			"update.failed": "检查失败",
			"update.failedDetail": "npm 官方源与国内镜像都没有给出可用的答复：可能是网络、代理或镜像源临时不可用，稍后重试即可",
			"update.failedRoute": "更新检查服务返回错误（HTTP {status}），请稍后重试",
			"update.failedNetwork": "网络请求失败，请检查网络或代理后重试（{detail}）",
			"update.fetchFailed": "浏览器未能发出请求",
			"update.failedSources": "npm 与国内镜像各自的结果：{detail}",
			"update.sourceTimedOut": "超时",
			"update.sourceTooSlow": "未在等待时限内返回（另一源已先答复）",
			"update.sourceTooLarge": "响应过大",
			"update.sourceMalformed": "响应中没有有效版本号",
			"update.desktopGuidanceInPlace": "升级：左侧栏「插件」→ 找到本插件 → 直接点「更新」，无需卸载重装",
			"update.desktopGuidance": "升级步骤：左侧栏「插件」→ 在「已安装插件」里卸载本插件 → 点「添加插件」→ 粘贴 dsh-plugin-notify-sounds@{version} → 安装 → 重启 DSH",
			"update.versionPinned": "务必带版本号：发布不满 24 小时的版本会被 pnpm 的 minimumReleaseAge 策略挡掉，只写包名会装回上一个版本",
			"update.webGuidance": "在终端执行 dsh plugin --profile {profile} add dsh-plugin-notify-sounds@{version}",
			"update.webGuidancePlain": "在终端执行 dsh plugin add dsh-plugin-notify-sounds@{version}",
			"update.unregistered": "当前安装的版本与包管理器记录不一致（profile 的 lockfile 仍记录 {recorded}），下次安装其他插件时可能被回滚到该版本。请按下面的步骤重新安装一次。",
		};

		/** English dictionary, checked complete against the zh key set. */
		const en = {
			"nav": "Sounds",
			"title": "Notification sounds",
			"group.sounds": "Sounds and volume",
			"group.custom": "Custom audio",
			"group.alerts": "Alert behavior",
			"group.taskbar": "Taskbar dot",
			"group.repeat": "Repeat and quiet hours",
			"group.update": "Updates",
			"enabled.title": "Enable alerts",
			"enabled.description": "Turn off to stop every alert: sounds, system notifications, window-title marks, the taskbar dot, and repeat reminders",
			"volume.title": "Volume",
			"volume.description": "Playback loudness of the notification sounds",
			"decision.title": "Approval needed",
			"decision.description": "Played when the agent raises an approval or plan review",
			"question.title": "Question asked",
			"question.description": "Played when the agent asks you a question",
			"completion.title": "Task finished",
			"completion.description": "Played when a session goes from running to idle",
			"subagent.title": "Sub-agent alerts",
			"subagent.description": "Also alert when a sub-agent finishes or needs a decision; off means only your own conversations",
			"onlyWhenHidden.title": "Only when you are away",
			"onlyWhenHidden.description": "Alert only while the page is hidden or the window has lost focus — sounds, system notifications and repeat reminders alike — so a window you are using stays quiet",
			"custom.title": "Custom audio",
			"custom.description": "Add your own audio clips, then pick one in the alerts above. Supports mp3 / wav / ogg / m4a / flac — up to 3 clips, max 15 seconds and 3 MB each.",
			"custom.add": "Add audio",
			"custom.limit": "Three clips already added — remove one to add another",
			"custom.index": "Sound {index}",
			"custom.rename": "Name",
			"custom.nameLabel": "Name: {name}",
			"custom.namePlaceholder": "Name this clip",
			"custom.unused": "No alert uses it yet",
			"custom.usedBy": "Used by: {names}. Removing it resets those alerts to their default sounds.",
			"custom.fallbackName": "Custom audio {index}",
			"custom.remove": "Remove",
			"custom.confirmRemove": "Confirm remove",
			"custom.removeFailed": "Could not remove it — try again",
			"custom.addFailed": "Could not save it — try again",
			"custom.ioFailed": "Could not write to the DSH profile directory (check permissions or free disk space) and try again",
			"custom.noProfile": "No DSH profile directory was found, so custom audio cannot be saved",
			"custom.tooLarge": "File exceeds 3 MB; compress it or choose another file and try again",
			"custom.tooLong": "This audio is {seconds}s long, over the 15-second limit — trim it and try again",
			"custom.silent": "This sound is silent, or too short to hear — pick another",
			"custom.undecodable": "Could not open this audio: it may be damaged, or this environment cannot decode that format (mp3 / wav / ogg / m4a / flac are supported)",
			"custom.unreadable": "Could not read this file: it may have been moved, or permission was revoked — choose it again",
			"custom.missing": "The audio file is missing (deleted, or quarantined by antivirus), so this alert falls back to its default sound. Remove it and add it again",
			"settings.loading": "Loading settings…",
			"settings.unavailable": "Notification sound settings are not available here",
			"settings.readOnly": "This profile is read-only; settings cannot be changed",
			"systemNotify.title": "System notifications",
			"systemNotify.description": "Show an OS notification while the page is hidden or the window has lost focus — usually titled with the conversation name; click it to focus the window",
			"systemNotify.granted": "Notification permission granted",
			"systemNotify.denied": "Denied — allow notifications in the browser or system settings and retry",
			"systemNotify.default": "Not granted yet — turning this on asks for notification permission",
			"systemNotify.retry": "The last system notification failed. Check that your browser and system settings allow notifications; the next alert will try again",
			"systemNotify.unsupported": "System notifications are unavailable in this environment",
			"titleFlash.title": "Window title alert",
			"titleFlash.description": "While the page is hidden (minimized, covered, or in a background tab), prefix the window title with “Waiting for you” or “Finished” so it shows in the taskbar; cleared when you return. Merely losing focus does not trigger it",
			"titleFlash.macDescription": "While the page is hidden, prefix the window title with “Waiting for you” or “Finished”; cleared when you return. Merely losing focus does not trigger it",
			"titleFlash.macHint": "macOS draws no title-bar text; look in the Window menu, Mission Control, or the Dock icon's window list (the title reads like “Waiting for you <session> — DeepSeek Harness”)",
			"titleFlash.pending": "Waiting for you",
			"titleFlash.done": "Finished",
			"taskbarBadge.title": "Taskbar dot alert",
			"taskbarBadge.description": "While you are away from DSH, show an unread red dot on the Windows taskbar icon; cleared when you return to the window (visible and focused)",
			"taskbarBadge.unsupported": "Windows Desktop only",
			"taskbarBadgeShowCount.title": "Show the unread count in the dot",
			"taskbarBadgeShowCount.description": "Off shows a plain red dot; on shows the unread alerts accumulated while you were away, with 9+ above nine",
			"taskbarBadgeSize.title": "Dot size",
			"taskbarBadgeSize.description": "Adjust the taskbar dot's size; the unread number inside scales with it",
			"taskbarBadgeSize.small": "Small",
			"taskbarBadgeSize.medium": "Medium",
			"taskbarBadgeSize.large": "Large",
			"taskbarBadge.dotDescription": "Unread notifications",
			"taskbarBadge.countDescription": "{count} unread notifications",
			"renotify.title": "Repeat unanswered decisions",
			"renotify.description": "Re-ping decisions that stay unanswered at a fixed interval; once you have seen one — it appeared while you were at the window, or you came back to it — it never repeats, even if you leave again",
			"renotify.browserHint": "Background browser tabs throttle timers, so the interval can stretch (most visible at the 1-minute setting)",
			"renotify.interval": "Interval",
			"renotify.minutes": "{n} min",
			"quiet.title": "Quiet hours",
			"goalFinalOnly.title": "Only alert on the final goal round",
			"goalFinalOnly.description": "A goal runs several automatic rounds; with this on, intermediate rounds stay silent and one chime marks the end of the goal (or a pause or block). Ordinary sessions are unaffected",
			"quiet.description": "No alerts during this daily time range (may wrap past midnight, e.g. 22:00 to 08:00; identical start and end means no quiet range)",
			"quiet.start": "Start time",
			"quiet.end": "End time",
			"preview": "Preview",
			"saveFailed": "Could not save. Please try again.",
			"sound.none": "None",
			"sound.bell": "Bell",
			"sound.chime": "Chime",
			"sound.ding": "Ding",
			"sound.drop": "Drop",
			"sound.pulse": "Pulse",
			"sound.arc": "Arc",
			"sound.coin": "Coin",
			"sound.success": "Success",
			"sound.knock": "Knock",
			"sound.custom": "Custom",
			"notify.decision.title": "Your decision is needed",
			"notify.decision.body": "The agent is waiting for your decision",
			"notify.decision.event": "Your decision is needed: {detail}",
			"notify.completion.title": "Task finished",
			"notify.completion.body": "The agent has finished the current task",
			"update.title": "Updates",
			"update.description": "Check npm and its mainland mirror for a newer version; install updates from the Plugins page or follow the guidance below.",
			"update.auto": "Check for updates automatically",
			"update.auto.description": "At most one quiet check per day; a newer version is only shown in this row, with no notification",
			"update.check": "Check now",
			"update.current": "This version",
			"update.currentUnknown": "This version could not be read",
			"update.idle": "Not checked yet",
			"update.checking": "Checking…",
			"update.uptodate": "Up to date",
			"update.available": "Update available: {version}",
			"update.failed": "Check failed",
			"update.failedDetail": "Neither npm nor its mainland mirror returned a usable answer — the network, a proxy or a mirror may be temporarily unavailable. Try again later.",
			"update.failedRoute": "The update check failed with HTTP {status}. Please try again later.",
			"update.failedNetwork": "The network request failed — check your connection or proxy and try again ({detail}).",
			"update.fetchFailed": "the request could not be made",
			"update.failedSources": "npm and mirror results: {detail}",
			"update.sourceTimedOut": "timed out",
			"update.sourceTooSlow": "no answer in time (the other source replied first)",
			"update.sourceTooLarge": "response too large",
			"update.sourceMalformed": "no valid version in the response",
			"update.desktopGuidanceInPlace": "To update: Plugins in the sidebar → find this plugin → click Update. No uninstall needed.",
			"update.desktopGuidance": "To update: sidebar Plugins → uninstall this plugin under Installed plugins → Add plugin → paste dsh-plugin-notify-sounds@{version} → Install → restart DSH",
			"update.versionPinned": "Keep the version: pnpm's minimumReleaseAge policy blocks a release for its first 24 hours, so the bare name resolves to the previous version",
			"update.webGuidance": "Run dsh plugin --profile {profile} add dsh-plugin-notify-sounds@{version} in a terminal",
			"update.webGuidancePlain": "Run dsh plugin add dsh-plugin-notify-sounds@{version} in a terminal",
			"update.unregistered": "This installation does not match the version the package manager recorded (the profile's lockfile still lists {recorded}), so a later plugin install may roll it back to that version. Reinstall once with the steps below.",
		};
		//#endregion

		//#region sounds
		/** Sound ids in display order; must match the Host half's Config union. */
		const SOUND_IDS = ["bell", "chime", "ding", "drop", "pulse", "arc", "coin", "success", "knock", "custom1", "custom2", "custom3", "custom", "none"];

		/** Taskbar dot sizes, in display order; matches the Host Config union. */
		const TASKBAR_BADGE_SIZES = ["small", "medium", "large"];

		/** Normalize a stored taskbar size, falling back to medium. */
		const taskbarBadgeSize = (raw) => (TASKBAR_BADGE_SIZES.includes(raw) ? raw : "medium");

		/** The three slots the user's own sounds live in, in display order. */
		const CUSTOM_SLOTS = ["custom1", "custom2", "custom3"];

		/** How many of the user's own sounds the library holds. */
		const CUSTOM_SLOT_LIMIT = CUSTOM_SLOTS.length;

		/**
		 * Synthesized presets. Each note schedules one oscillator: `freq` in Hz,
		 * `at` the start offset in seconds, `dur` the decay length, `gain` the
		 * relative level, `type` the waveform, and an optional `glideTo` for a
		 * downward frequency ramp. Octave partials give the bell tones their
		 * body without any audio assets.
		 */
		const SOUND_PRESETS = {
			bell: { notes: [
				{ freq: 987.77, at: 0, dur: 0.55, gain: 1 },
				{ freq: 1975.53, at: 0, dur: 0.28, gain: 0.24 },
				{ freq: 1318.51, at: 0.19, dur: 0.65, gain: 0.9 },
				{ freq: 2637.02, at: 0.19, dur: 0.3, gain: 0.18 },
			] },
			chime: { notes: [
				{ freq: 659.25, at: 0, dur: 0.42, gain: 0.85 },
				{ freq: 830.61, at: 0.13, dur: 0.46, gain: 0.9 },
				{ freq: 987.77, at: 0.26, dur: 0.62, gain: 1 },
			] },
			ding: { notes: [
				{ freq: 830.61, at: 0, dur: 0.62, gain: 1 },
				{ freq: 1661.22, at: 0, dur: 0.34, gain: 0.26 },
			] },
			drop: { notes: [
				{ freq: 1046.5, at: 0, dur: 0.34, gain: 0.95, glideTo: 755 },
				{ freq: 783.99, at: 0.17, dur: 0.5, gain: 0.8 },
			] },
			pulse: { notes: [
				{ freq: 523.25, at: 0, dur: 0.16, gain: 0.8, type: "triangle" },
				{ freq: 523.25, at: 0.22, dur: 0.22, gain: 0.8, type: "triangle" },
			] },
			arc: { notes: [
				{ freq: 523.25, at: 0, dur: 0.28, gain: 0.65 },
				{ freq: 659.25, at: 0.1, dur: 0.3, gain: 0.78 },
				{ freq: 783.99, at: 0.2, dur: 0.34, gain: 0.9 },
				{ freq: 1046.5, at: 0.3, dur: 0.55, gain: 1 },
			] },
			coin: { notes: [
				{ freq: 987.77, at: 0, dur: 0.09, gain: 0.42, type: "square" },
				{ freq: 1318.51, at: 0.085, dur: 0.4, gain: 0.42, type: "square" },
			] },
			success: { notes: [
				{ freq: 587.33, at: 0, dur: 0.1, gain: 0.7, type: "triangle" },
				{ freq: 739.99, at: 0.08, dur: 0.1, gain: 0.75, type: "triangle" },
				{ freq: 880, at: 0.16, dur: 0.42, gain: 0.85, type: "triangle" },
			] },
			knock: { notes: [
				{ freq: 172, at: 0, dur: 0.11, gain: 0.95, glideTo: 148 },
				{ freq: 172, at: 0.21, dur: 0.13, gain: 0.9, glideTo: 148 },
			] },
		};

		/** One lazily created AudioContext for the page's lifetime. */
		let audioContext;
		/** In-flight resume requested by a user gesture; previews in that gesture may await it. */
		let audioResumeAttempt;
		/** Set when this environment cannot construct an AudioContext; retried after teardown, warned once. */
		let audioEngineUnavailable = false;
		/** Whether the one-time AudioContext construction warning was logged. */
		let audioEngineWarningLogged = false;

		/**
		 * Resume a suspended context once, sharing the promise across the
		 * gesture capture handler and the click preview that follows it.
		 *
		 * @param engine - the page's AudioContext.
		 * @returns a promise settling when the resume attempt finishes.
		 */
		function requestAudioResume(engine) {
			if (engine === undefined || engine === null || engine.state === "running") return Promise.resolve();
			if (audioResumeAttempt !== undefined) return audioResumeAttempt;
			let pending;
			try {
				pending = Promise.resolve(engine.resume());
			} catch {
				return Promise.resolve();
			}
			const attempt = pending.catch(() => {}).finally(() => {
				if (audioResumeAttempt === attempt) audioResumeAttempt = undefined;
			});
			audioResumeAttempt = attempt;
			return attempt;
		}

		/**
		 * Resolve the page's AudioContext, creating it on first use.
		 *
		 * A browser that refuses construction (an unsupported context, a
		 * sandboxed page, a broken test double) must not take the whole
		 * session-status read down with it: remember the failure, warn once,
		 * and answer undefined so every caller degrades to silence.
		 *
		 * @returns the context, or `undefined` when the browser (or a test
		 *   environment) offers none or construction failed.
		 */
		function audioEngine() {
			if (typeof window === "undefined" || audioEngineUnavailable) return undefined;
			const Ctor = window.AudioContext ?? window.webkitAudioContext;
			if (typeof Ctor !== "function") {
				audioEngineUnavailable = true;
				return undefined;
			}
			if (audioContext === undefined) {
				try {
					audioContext = new Ctor();
				} catch (error) {
					audioEngineUnavailable = true;
					audioContext = undefined;
					if (!audioEngineWarningLogged) {
						audioEngineWarningLogged = true;
						console.warn("notify-sounds: could not create an AudioContext; alerts stay silent", error);
					}
					return undefined;
				}
			}
			return audioContext;
		}

		/** Upload cap and length cap for a custom sound. */
		const SOUND_MAX_BYTES = 3 * 1024 * 1024;
		const SOUND_MAX_SECONDS = 15;
		/** Where the Host keeps uploaded sounds. */
		const SOUND_ROUTE = "/notify-sounds/sound";

		/** Decoded stored sounds, keyed by their content-addressed file name. */
		const soundCache = new Map();
		/** Whether the fallback warning has been logged; one line, not one per alert. */
		let customFailureLogged = false;
		/** Decoded legacy inline payload, kept apart from `soundCache` (it has no file name). */
		let legacySoundCache;

		/** Raise and lowercase a slot name for its config field, e.g. `decision` → `Decision`. */
		const slotSuffix = (slot) => slot.charAt(0).toUpperCase() + slot.slice(1);

		/** Sources currently sounding; preview sources are a subset a preview may stop. */
		const liveSources = new Set();
		/** Sources started by a preview, so a new preview silences only previews, never real alerts. */
		const previewSources = new Set();
		/** Bumped when a preview starts, so a preview decode still in flight knows it lost. */
		let previewToken = 0;
		/** Bumped when the audio engine is released, so in-flight decodes stop touching it. */
		let audioGeneration = 0;

		/** Remember one scheduled source, run its cleanup, and forget it once it ends. */
		function trackSource(source, cleanup, preview = false) {
			liveSources.add(source);
			if (preview) previewSources.add(source);
			try {
				source.onended = () => {
					liveSources.delete(source);
					previewSources.delete(source);
					cleanup?.();
				};
			} catch {
				// A source that refuses the handler still plays; it just stays
				// tracked until the next stop clears the set.
			}
		}

		/**
		 * Silence the preview that is playing and invalidate any preview decode
		 * that has not reached the speakers yet.
		 *
		 * Only preview-owned sources are stopped: a real alert is never
		 * cancelled by clicking Preview. Without the token a second preview
		 * click could still overlap: the first click's file is decoded
		 * asynchronously, so stopping the sources that exist at click time
		 * misses the one that is about to be created.
		 */
		function stopPreview() {
			previewToken += 1;
			for (const source of previewSources) {
				try {
					source.stop();
				} catch {
					// Already ended — stopping twice throws, and there is nothing
					// left to silence.
				}
				liveSources.delete(source);
			}
			previewSources.clear();
		}

		/**
		 * Peak of one preset's summed voices, measured once at load.
		 *
		 * The presets were written with `note.gain * 0.25` per voice and nothing
		 * held them to each other: `coin` peaked at 0.105 while `ding` reached
		 * 0.315, a 9.5 dB spread, and every one of them sat far below a decoded
		 * clip (whose peak is normalized to 1). At 100% a preset played at
		 * -16 dBFS while the user's own file played at -4 — the same slider
		 * value was two different loudnesses.
		 *
		 * This walks each preset's envelope at 2 ms resolution and returns the
		 * loudest sum, so every voice can be scaled to one target instead.
		 *
		 * @param preset - one entry of SOUND_PRESETS.
		 * @returns the peak the summed envelopes reach, before any level.
		 */
		function presetPeak(preset) {
			const ATTACK = 0.012;
			const value = (note, t) => {
				if (t < note.at) return 0;
				const peak = note.gain * 0.25;
				const attackEnd = note.at + ATTACK;
				if (t <= attackEnd) {
					// exponentialRampToValueAtTime from 0.0001, same as playback
					return 0.0001 * Math.pow(peak / 0.0001, (t - note.at) / ATTACK);
				}
				const end = note.at + note.dur;
				if (t >= end) return 0;
				return peak * Math.pow(0.0001 / peak, (t - attackEnd) / (end - attackEnd));
			};
			let peak = 0;
			for (let t = 0; t < 2; t += 0.002) {
				let sum = 0;
				for (const note of preset.notes) sum += value(note, t);
				if (sum > peak) peak = sum;
			}
			return peak;
		}

		/**
		 * RMS-to-peak ratio of each waveform, at the frequencies these presets use.
		 *
		 * A sine peaks at √2 times its RMS; a square's RMS is its peak. So at
		 * the same peak a square carries 3 dB more energy — which is exactly why
		 * `coin` (two square notes) sounded louder than `ding` (two sines) once
		 * both were normalized to one peak. Triangle sits below the sine, but it
		 * is not scaled up: that would push its peak through the ceiling.
		 */
		const WAVEFORM_RMS = { sine: Math.SQRT1_2, triangle: Math.sqrt(1 / 3), square: 1 };

		/**
		 * One level per preset, chosen so every preset lands at the same
		 * loudness rather than the same peak.
		 *
		 * The headline number is still a peak ceiling (0.95), because that is
		 * what keeps the output from clipping; the waveform's own RMS ratio is
		 * then folded in as a crest-factor correction. Anything quieter per peak
		 * (triangle) is capped at the peak target instead of being pushed past
		 * it, so the correction only ever pulls a preset down.
		 */
		const PRESET_LEVEL = Object.fromEntries(
			Object.entries(SOUND_PRESETS).map(([id, preset]) => {
				const crest = Math.max(
					...preset.notes.map((note) => (WAVEFORM_RMS[note.type ?? "sine"] ?? Math.SQRT1_2) / Math.SQRT1_2),
				);
				return [id, 0.95 / (presetPeak(preset) * Math.max(1, crest))];
			}),
		);

		/**
		 * Build the output end of one playback.
		 *
		 * @param engine - the page's AudioContext.
		 * @param loudness - 0–1, already clamped by the caller.
		 * @param level - the preset's own leveling factor (1 for clips).
		 * @returns the node the sources connect to, and every node to release.
		 */
		function outputChain(engine, loudness, level) {
			const master = engine.createGain();
			master.gain.value = loudness * 0.6 * level;
			master.connect(engine.destination);
			return { master, nodes: [master] };
		}

		/** Play one decoded buffer at a loudness in percent, through a peak-normalized gain. */
		function playBuffer(engine, buffer, normGain, volumePercent, preview = false) {
			const percent = Number.isFinite(volumePercent) ? volumePercent : DEFAULT_VOLUME;
			const loudness = Math.max(0, Math.min(100, percent)) / 100;
			if (loudness === 0) return;
			const source = engine.createBufferSource();
			const gain = engine.createGain();
			source.buffer = buffer;
			gain.gain.value = normGain;
			const { master, nodes } = outputChain(engine, loudness, 1);
			source.connect(gain);
			gain.connect(master);
			// A clip's nodes outlive its buffer unless something disconnects
			// them; the Web Audio graph keeps every connected node alive.
			trackSource(source, () => {
				for (const node of [gain, ...nodes]) {
					try {
						node.disconnect();
					} catch {}
				}
			}, preview);
			source.start(engine.currentTime + 0.02);
		}

		/**
		 * Play one trigger's own sound: the stored file when there is one, else
		 * the legacy inline payload, else the trigger's default preset.
		 *
		 * Every failure — a missing file, a Host that will not answer, a payload
		 * that will not decode — falls back to the preset. Silence is the one
		 * outcome an alert must never produce, and before 1.9.0 a damaged
		 * payload silenced all three triggers with nothing in the UI to say so.
		 *
		 * @param engine - the page's AudioContext.
		 * @param file - stored file name from the config, or empty.
		 * @param legacyBase64 - pre-1.9.0 inline payload, or empty.
		 * @param volumePercent - loudness clamped to 0–100.
		 * @param fallbackId - preset to play when the custom sound cannot be had.
		 */
		async function playCustomSound(engine, file, legacyBase64, volumePercent, fallbackId, token) {
			// `token` is set only for previews. Real alerts pass undefined so a
			// preview click can never cancel a decode that belongs to an alert.
			const stale = () => token !== undefined && token !== previewToken;
			const preview = token !== undefined;
			const generation = audioGeneration;
			// Either a newer preview superseded this one or the plugin tore the
			// engine down while we waited: drop the work instead of playing on a
			// closed context or constructing a fresh one after disposal.
			const dropped = () => stale() || generation !== audioGeneration;
			const fallback = () => {
				if (dropped()) return;
				playSound(fallbackId, volumePercent, { preview, token });
			};
			const playable = () => !dropped() && engine.state === "running";
			if (typeof engine.decodeAudioData !== "function") {
				fallback();
				return;
			}
			// A decode takes several awaits; if the context was suspended during
			// the wait, scheduling on its frozen timeline would fire later as a
			// delayed phantom (the same reason whenRunning drops suspended triggers).
			try {
				if (dropped()) return;
				if (typeof file === "string" && file !== "") {
					const cached = soundCache.get(file);
					if (cached !== undefined) {
						if (!playable()) return;
						playBuffer(engine, cached.buffer, cached.normGain, volumePercent, preview);
						return;
					}
					const response = await fetch(`${SOUND_ROUTE}?file=${encodeURIComponent(file)}`, { method: "GET" });
					if (!response.ok) throw new Error(`sound ${response.status}`);
					const buffer = await engine.decodeAudioData(await response.arrayBuffer());
					if (dropped()) return;
					const normGain = normalizedGain(buffer);
					soundCache.set(file, { buffer, normGain });
					if (!playable()) return;
					playBuffer(engine, buffer, normGain, volumePercent, preview);
					return;
				}
				if (typeof legacyBase64 === "string" && legacyBase64 !== "") {
					if (legacySoundCache !== undefined && legacySoundCache.source === legacyBase64) {
						if (!playable()) return;
						playBuffer(engine, legacySoundCache.buffer, legacySoundCache.normGain, volumePercent, preview);
						return;
					}
					// `atob` throws synchronously on a malformed payload, and this
					// runs inside the session-status diff: an escaping throw would
					// abort the whole read, taking the title flash and the reminder
					// tracker with it.
					const bytes = base64ToBytes(legacyBase64);
					if (bytes === undefined) throw new Error("legacy payload");
					const buffer = await engine.decodeAudioData(bytes);
					if (dropped()) return;
					const normGain = normalizedGain(buffer);
					legacySoundCache = { source: legacyBase64, buffer, normGain };
					if (!playable()) return;
					playBuffer(engine, buffer, normGain, volumePercent, preview);
					return;
				}
				if (!dropped()) playSound(fallbackId, volumePercent, { preview, token });
			} catch {
				// A stale preview that failed to decode is already discarded; it
				// must neither log nor fall back over the newer preview.
				if (dropped()) return;
				// One line, not one per alert: a broken custom sound would
				// otherwise fill the console at every reminder.
				if (!customFailureLogged) {
					customFailureLogged = true;
					console.warn("notify-sounds: custom sound unavailable, playing the default preset instead");
				}
				fallback();
			}
		}

		/**
		 * Decode one ArrayBuffer for upload validation.
		 *
		 * @param bytes - the chosen file's bytes.
		 * @returns the decoded buffer, or undefined when it cannot be decoded.
		 */
		async function validateCustomSoundBytes(bytes) {
			const engine = audioEngine();
			if (engine === undefined || typeof engine.decodeAudioData !== "function") return undefined;
			try {
				return await engine.decodeAudioData(bytes.slice(0));
			} catch {
				return undefined;
			}
		}

		/**
		 * The loudest sample in one decoded buffer.
		 *
		 * Every sample is visited, deliberately. An earlier version stepped
		 * through the buffer taking every 8th frame and claimed the peak would
		 * be caught anyway because "neighbouring samples carry the same
		 * magnitude" — that only holds for a heavily oversampled signal. At
		 * 44.1 kHz a 10 kHz component has about 4.4 samples per period, so a
		 * stride of 8 aliases against it and can systematically miss the real
		 * peak; a tone near fs/8 is the extreme case. Under-reporting the peak
		 * means the upload check below accepts a silent file, and the gain
		 * computed from it would boost a real one too hard.
		 *
		 * The cost is not on a playback path: this runs once per uploaded file,
		 * right after `decodeAudioData` (which costs far more).
		 *
		 * @param buffer - the decoded audio.
		 * @returns the peak magnitude, or 0 when it cannot be read.
		 */
		function bufferPeak(buffer) {
			try {
				let peak = 0;
				for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
					const data = buffer.getChannelData(channel);
					for (let i = 0; i < data.length; i++) {
						const magnitude = Math.abs(data[i]);
						if (magnitude > peak) peak = magnitude;
					}
				}
				return peak;
			} catch {
				return 0;
			}
		}

		/**
		 * Peak-normalization gain for one decoded buffer: scales the loudest
		 * sample toward full scale, boosting at most 4× so near-silent files
		 * do not get blown up.
		 *
		 * @param buffer - the decoded audio.
		 * @returns the gain to multiply the mix level by.
		 */
		function normalizedGain(buffer) {
			const peak = bufferPeak(buffer);
			if (peak <= 0.0001) return 1;
			return Math.min(1 / peak, 4);
		}

		/** Decode base64 back to an ArrayBuffer, or undefined when it is malformed. */
		function base64ToBytes(base64) {
			try {
				const binary = atob(base64);
				const bytes = new Uint8Array(binary.length);
				for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
				return bytes.buffer;
			} catch {
				// `atob` throws on a payload that is not base64 — a hand-edited
				// config can carry one. Callers treat undefined as "no sound".
				return undefined;
			}
		}


		/**
		 * Run `play` on an AudioContext that is actually running.
		 *
		 * A suspended context has a FROZEN `currentTime`: scheduling sources on
		 * it parks them on the timeline and they all fire together whenever the
		 * context later resumes — the opposite of an alert. Background triggers
		 * while not running are therefore dropped. A user-triggered PREVIEW is
		 * different: its pointerdown/keydown capture handler is already
		 * resuming the context in the same gesture, so the preview may await
		 * that pending resume (still guarded by its preview token).
		 *
		 * @param engine - the page's AudioContext.
		 * @param play - schedules the sound.
		 * @param options - `{ preview: true, token }` for a user-initiated preview.
		 */
		function whenRunning(engine, play, options = {}) {
			if (engine.state === "running") {
				play();
				return;
			}
			if (options.preview !== true) return;
			const pending = audioResumeAttempt;
			if (pending === undefined) return;
			void pending.then(() => {
				if (options.token !== undefined && options.token !== previewToken) return;
				if (engine.state === "running") play();
			});
		}

		/**
		 * Play one preset (or the uploaded sound) at a loudness in percent.
		 *
		 * Nothing is scheduled while the AudioContext cannot play — see
		 * `whenRunning`. Peaks stay far below clipping even with every preset
		 * voice summed.
		 *
		 * @param id - preset id; `none` and unknown ids are silent no-ops.
		 * @param volumePercent - loudness clamped to 0–100; a non-finite value
		 *   (a hand-edited YAML `.nan`/`.inf`) falls back to the default rather
		 *   than reaching Web Audio, where a non-finite gain would throw.
		 * @param options - `{ preview }` marks the scheduled sources as
		 *   preview-owned so a new preview can silence them without touching
		 *   a real alert.
		 */
		function playSound(id, volumePercent, options = {}) {
			if (id === "none" || id === undefined) return;
			const engine = audioEngine();
			if (engine === undefined) return;
			const preset = SOUND_PRESETS[id];
			if (preset === undefined) return;
			const percent = Number.isFinite(volumePercent) ? volumePercent : DEFAULT_VOLUME;
			const loudness = Math.max(0, Math.min(100, percent)) / 100;
			if (loudness === 0) return;
			const preview = options.preview === true;
			whenRunning(engine, () => {
				// Every preset is scaled to the same peak, so a slider value
				// means one loudness whichever sound is selected.
				const { master, nodes } = outputChain(engine, loudness, PRESET_LEVEL[id] ?? 1);
				const t0 = engine.currentTime + 0.02;
				let tail = 0;
				for (const note of preset.notes) {
					const osc = engine.createOscillator();
					const gain = engine.createGain();
					osc.type = note.type ?? "sine";
					const start = t0 + note.at;
					osc.frequency.setValueAtTime(note.freq, start);
					if (note.glideTo !== undefined) {
						osc.frequency.exponentialRampToValueAtTime(note.glideTo, start + note.dur * 0.85);
					}
					const peak = Math.max(0.0002, note.gain * 0.25);
					gain.gain.setValueAtTime(0.0001, start);
					gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
					gain.gain.exponentialRampToValueAtTime(0.0001, start + note.dur);
					osc.connect(gain);
					gain.connect(master);
					trackSource(osc, undefined, preview);
					osc.start(start);
					osc.stop(start + note.dur + 0.05);
					tail = Math.max(tail, note.at + note.dur);
				}
				// Release the master gain once the tail has faded. Without
				// this, every play leaves a gain node permanently wired to
				// the destination — a slow audio-node leak on long sessions.
				const remaining = () => (t0 + tail + 0.1 - engine.currentTime) * 1000;
				const release = (rechecked) => {
					try {
						// The delay was computed when this was scheduled, and a
						// suspended context freezes `currentTime`: without this
						// second look, a timer that comes due during a freeze
						// disconnects a tail that is still playing. Re-check
						// once — not in a loop, so a clock that never advances
						// (a test's frozen mock, a context suspended for good)
						// still ends with the node released.
						if (!rechecked && remaining() > 5) {
							setTimeout(() => release(true), remaining() + 50);
							return;
						}
						for (const node of nodes) node.disconnect();
					} catch {}
				};
				const timer = setTimeout(() => release(false), Math.max(0, remaining() + 50));
				timer.unref?.();
			}, { preview, token: options.token });
		}

		/**
		 * Release the page's audio engine. Called when this plugin's fiber
		 * tears down — most importantly when the module is hot-replaced — so
		 * each discarded bundle's context is closed instead of stranding an
		 * audio thread per reload.
		 */
		function releaseAudioEngine() {
			// Invalidate every in-flight decode (real or preview) before tearing
			// the context down, and stop whatever is still sounding so nothing
			// outlives this activation.
			audioGeneration += 1;
			previewToken += 1;
			for (const source of [...liveSources]) {
				try {
					source.stop?.();
				} catch {}
			}
			liveSources.clear();
			previewSources.clear();
			// Decoded buffers belong to the old context and cannot be played on
			// a new one, so they are dropped with it. A transient construction
			// failure is also cleared so a re-enabled/replaced plugin retries.
			soundCache.clear();
			legacySoundCache = undefined;
			audioResumeAttempt = undefined;
			audioEngineUnavailable = false;
			if (audioContext === undefined) return;
			const engine = audioContext;
			audioContext = undefined;
			try {
				Promise.resolve(engine.close?.()).catch(() => {});
			} catch {}
		}
		//#endregion

		//#region runtime helpers
		/**
		 * Whether the user is actually at this window right now.
		 *
		 * A visible but unfocused window is not "watched": the user is typing
		 * in another app and has not seen a decision or a finish that appeared
		 * there. Seen/unread bookkeeping therefore shares {@link pageIsAway}'s
		 * visibility-plus-focus predicate; the title mark itself still keys off
		 * `visibilityState` (a visible window already shows its own title).
		 *
		 * @returns whether the page is visible and focused.
		 */
		function pageIsWatched() {
			return !pageIsAway();
		}

		/**
		 * Whether the user is away from this window right now.
		 *
		 * `visibilityState` alone covers minimized, tray-hidden and — through
		 * Chromium's occlusion tracking — a window completely covered by another
		 * app. What it does NOT cover is a window sitting in plain sight while
		 * the user types in a different app: that still reports "visible", so a
		 * notification gated on visibility alone never fires. That is exactly
		 * the case reported on issue #5 ("only fires once DSH is in the
		 * background"), and the reason this predicate looks at focus too.
		 *
		 * @returns whether the window is hidden or merely unfocused.
		 */
		function pageIsAway() {
			if (typeof document === "undefined") return false;
			if (document.visibilityState !== "visible") return true;
			return typeof document.hasFocus === "function" && document.hasFocus() === false;
		}

		/**
		 * Text the title alert writes in front of the window title, per state.
		 *
		 * Plain words rather than a symbol: the taskbar is read by people, and a
		 * localized word says which of the two situations this is without having
		 * to learn what a mark means. The labels come from the section's own
		 * dictionary (so the English UI says "Waiting for you" / "Finished"),
		 * which is why they are passed in rather than held here — the translator
		 * is bound inside `apply`.
		 *
		 * @param t - the bound translator for this package's namespace.
		 * @returns the label per state.
		 */
		function titleAlerts(t) {
			return { pending: t("titleFlash.pending"), done: t("titleFlash.done") };
		}

		/**
		 * Take the alert prefix back off the title.
		 *
		 * The prefix in effect is REMEMBERED when it is written rather than
		 * re-derived from the labels: the labels move — a language switch
		 * replaces every word — and clearing or rewriting has to find the word
		 * that is really on the title. Deriving it from the current labels left
		 * the previous language's word glued in front of the title after a
		 * switch, and the teardown that should have cleaned it up went looking
		 * for the new word, found nothing, and left the title dirty for the
		 * life of the window.
		 */
		function stripTitleAlert() {
			const prefix = titleAlertPrefixText;
			titleAlertPrefixText = undefined;
			if (prefix === undefined || typeof document === "undefined") return;
			if (document.title.startsWith(`${prefix} `)) document.title = document.title.slice(prefix.length + 1);
		}

		/**
		 * Apply or clear the title-bar alert prefix.
		 *
		 * The prefix is purely additive, but the app is not: DSH's own title
		 * component ASSIGNS the whole string (`document.title = \`${title} —
		 * ${productTitle}\``), so a session-title change erases the prefix and
		 * nothing would put it back until the next status or visibility event.
		 * While an alert is wanted, a `MutationObserver` on `<title>` restores
		 * it; the observer is disconnected first so restoring cannot loop.
		 *
		 * @param state - `pending`, `done`, or undefined to clear it.
		 * @param alerts - the labels in effect.
		 */
		function applyTitleFlash(state, alerts) {
			if (typeof document === "undefined") return;
			titleAlertLabels = alerts;
			const wanted = state === "pending" || state === "done" ? state : undefined;
			if (wanted === undefined) {
				stopObservingTitle();
				titleAlertState = undefined;
				stripTitleAlert();
				return;
			}
			const prefix = alerts[wanted];
			// Already in place: most calls recompute unchanged facts (every
			// sessionStatus emission re-runs the flash), and each rewrite is a
			// title mutation that the app's own writer and this observer both
			// see. Nothing to do also means nothing to disturb.
			if (titleAlertState === wanted && titleAlertPrefixText === prefix && document.title.startsWith(`${prefix} `)) {
				observeTitle();
				return;
			}
			titleAlertState = wanted;
			writeTitleAlert();
			observeTitle();
		}

		/**
		 * Put the wanted prefix in front of the app's own title, replacing another.
		 */
		function writeTitleAlert() {
			if (titleAlertState === undefined || typeof document === "undefined") return;
			const prefix = titleAlertLabels?.[titleAlertState];
			if (typeof prefix !== "string" || prefix === "") return;
			stripTitleAlert();
			document.title = `${prefix} ${document.title}`;
			titleAlertPrefixText = prefix;
		}

		/**
		 * Watch the title while an alert is wanted, so the app cannot erase it.
		 */
		function observeTitle() {
			if (titleObserver !== undefined || typeof MutationObserver === "undefined") return;
			const title = document.querySelector("title");
			// A page with no <title> element yet: leave `titleObserver` unset
			// so a later call can try again once one appears. Creating the
			// observer before this check used to park it assigned but never
			// observing, and every later call then took the early return —
			// the alert could never be defended again for the life of the
			// page.
			if (title === null) return;
			titleObserver = new MutationObserver(() => {
				const prefix = titleAlertPrefixText;
				if (prefix !== undefined && document.title.startsWith(`${prefix} `)) return;
				// Disconnect before writing: the assignment below is itself a
				// title mutation, and an active observer would re-enter here.
				stopObservingTitle();
				writeTitleAlert();
				observeTitle();
			});
			titleObserver.observe(title, { childList: true, characterData: true, subtree: true });
		}

		/** Which alert the title currently wants, while one is wanted. */
		let titleAlertState;

		/** Label set in effect (`{ pending, done }`); refreshed on a language switch. */
		let titleAlertLabels;

		/** Alert prefix currently written in front of the title, or undefined when none. */
		let titleAlertPrefixText;

		/** Stop watching the title and release the observer. */
		function stopObservingTitle() {
			if (titleObserver === undefined) return;
			titleObserver.disconnect();
			titleObserver = undefined;
		}

		/** Active title observer, while a title alert is wanted. */
		let titleObserver;

		/**
		 * Parse "HH:MM" into minutes past midnight; `NaN` when malformed.
		 *
		 * Deliberately as strict as the Host's `TIME_OF_DAY` pattern: two-digit
		 * hours, two-digit minutes. A hand-edited `9:05` is refused by the
		 * Config schema, so accepting it here would mean the row claims a value
		 * is fine while the plugin itself declines to load — one field, two
		 * verdicts.
		 *
		 * @param text - the stored value.
		 * @returns minutes past midnight, or NaN.
		 */
		function timeOfDayToMinutes(text) {
			if (typeof text !== "string") return NaN;
			const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
			if (match === null) return NaN;
			return Number(match[1]) * 60 + Number(match[2]);
		}

		/**
		 * Whether `now` falls inside the configured daily quiet range. A
		 * wrap-around range ("22:00"–"08:00") spans midnight; a malformed or
		 * empty range never quiets anything.
		 *
		 * @param now - the moment to test.
		 * @param startText - range start, "HH:MM".
		 * @param endText - range end, "HH:MM".
		 * @returns whether the moment is inside the range.
		 */
		function inQuietHours(now, startText, endText) {
			const start = timeOfDayToMinutes(startText);
			const end = timeOfDayToMinutes(endText);
			if (!Number.isFinite(start) || !Number.isFinite(end) || start === end) return false;
			const minutes = now.getHours() * 60 + now.getMinutes();
			return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
		}

		/**
		 * Every OS notification this page has shown, held strongly, oldest first.
		 *
		 * A `Notification` whose last reference is gone can be collected while
		 * its toast is still displayed, and the click handler goes with it: the
		 * toast stays up as a DEAD button, and clicking it dismisses it with no
		 * event at all — which is exactly the "clicked the notification and
		 * nothing happened" symptom.
		 *
		 * So a live-only set is not enough, on either edge:
		 *
		 *   - `tag` collapses repeats within one trigger kind, so a repeat
		 *     reminder REPLACES the previous toast and closes the generation it
		 *     superseded — a click can still arrive for that older object;
		 *   - clicking a toast once does not mean the platform dismissed it, so
		 *     the same toast can be clicked a second time.
		 *
		 * Every generation stays reachable instead, bounded at
		 * `NOTIFICATION_MEMORY`: far beyond the toasts any one session leaves
		 * behind, and every toast still on screen keeps a handler that answers.
		 */
		const shownNotifications = [];

		/** How many notification objects stay reachable for a late click. */
		const NOTIFICATION_MEMORY = 24;

		/**
		 * The notification currently on screen per collapse tag.
		 *
		 * Repeats within one trigger kind are collapsed here, by this package
		 * rather than by the platform's `tag` replacement: superseding a toast
		 * through the tag closes the generation being replaced, and a click can
		 * arrive for that older object and be dropped with it. Closing the old
		 * toast first leaves exactly one live toast per kind, always a fresh
		 * object with its own handler.
		 */
		const liveNotifications = new Map();

		/** Route the Host half serves for notification clicks; must match the Host half's FOCUS_PATH. */
		const FOCUS_PATH = "/notify-sounds/focus";

		/** Route the Host half answers the update check on; must match the Host half's UPDATE_CHECK_PATH. */
		const UPDATE_CHECK_PATH = "/notify-sounds/update/check";

		/** Route the Host half answers a session's goal phase on; must match the Host half's GOAL_PHASE_PATH. */
		const GOAL_PHASE_PATH = "/notify-sounds/goal";

		/** Route the Host half applies Windows taskbar badge updates on; must match the Host half's TASKBAR_PATH. */
		const TASKBAR_PATH = "/notify-sounds/taskbar";

		/** `v1.2.3` for display, `?` when the Host reported no version. */
		const formatVersion = (text) => (typeof text === "string" && text !== "" ? `v${text}` : "?");

		/**
		 * The version as a package specifier segment: `1.2.3`, never `v1.2.3`.
		 *
		 * The display form and the installable form are deliberately different.
		 * Every install instruction this package prints is pasted into a package
		 * manager, and `pkg@v1.2.3` only works because semver tolerates the
		 * prefix — not because anything promises it. A command that fails to
		 * parse is worse than a slightly plainer one.
		 */
		const packageVersion = (text) => (typeof text === "string" && text !== "" ? text : "");

		/**
		 * The version an install instruction should name, or undefined when
		 * there is nothing to install.
		 *
		 * Only these two states need an instruction, and both have to name a
		 * version or the command runs into `minimumReleaseAge` and quietly
		 * installs the previous release:
		 *
		 *   - a newer version exists → install that one;
		 *   - the install is not recorded by the profile's lockfile → install
		 *     the version already on disk, so the record catches up.
		 *
		 * When both hold, the newer version is the target: reinstalling it
		 * fixes the record at the same time. A plain "up to date" install
		 * yields undefined, so the row stays quiet.
		 *
		 * @param payload - the Host's answer, or undefined before one arrives.
		 * @param currentKnown - whether `payload.current` is a usable version.
		 * @returns the version string, as a package specifier segment.
		 */
		const installTargetVersion = (payload, currentKnown) => {
			if (payload?.updateAvailable === true && typeof payload.latest === "string" && payload.latest !== "") return payload.latest;
			if (payload?.unregistered === true && currentKnown && typeof payload.current === "string" && payload.current !== "") return payload.current;
			return undefined;
		};

		/** Channel name and claim key shared by every page of this origin. */
		const ALERT_CHANNEL = "dsh-notify-sounds:alerts";
		const ALERT_LEADER_KEY = "dsh-notify-sounds:leader";
		/** How often the leader re-asserts, and when a quiet claim is considered abandoned. */
		const ALERT_HEARTBEAT_MS = 5000;
		const ALERT_STALE_MS = 15000;

		/**
		 * `localStorage`, when this page can actually read AND write it.
		 *
		 * Reading is not enough: Safari private mode and a full quota can allow
		 * `getItem` and reject `setItem`, which would leave every page unable
		 * to claim the election and therefore silent. A disposable write/remove
		 * probe catches that up front; a page without usable storage simply
		 * leads itself.
		 *
		 * @returns the storage, or undefined.
		 */
		const safeAlertStorage = () => {
			try {
				if (typeof localStorage === "undefined") return undefined;
				const probe = `${ALERT_LEADER_KEY}:probe`;
				localStorage.getItem(ALERT_LEADER_KEY);
				localStorage.setItem(probe, "1");
				localStorage.removeItem(probe);
				return localStorage;
			} catch {
				return undefined;
			}
		};

		/**
		 * Elect one page among the tabs — and windows — of this GUI to be the one
		 * that speaks.
		 *
		 * Two pages are two independent subscribers to the same session facts:
		 * left alone, one decision rings the sound twice, raises two system
		 * notifications and runs two repeat reminders. (The daily update check
		 * is deduplicated by the Host instead, not by this election.) The election
		 * is a claim in `localStorage`, which every page of this origin shares,
		 * refreshed by a heartbeat; a claim that stops being refreshed is taken
		 * over, so a closed, crashed or frozen tab hands the role on within a few
		 * seconds. `BroadcastChannel` only makes a claim heard sooner — the
		 * correctness rests on the stored claim, because whoever wrote it last
		 * owns the role and every page re-reads it rather than trusting a message.
		 *
		 * The title mark is deliberately NOT gated by this: each window and each
		 * tab has its own title, so marking them all is right, while a sound and
		 * a toast belong to the machine.
		 *
		 * Pages without usable storage — the smoke harness, a hardened browser
		 * context — lead themselves, which is the behaviour before this
		 * existed. A page WITH storage still elects without BroadcastChannel:
		 * the stored claim and the heartbeat polling are the correctness, and
		 * the channel is only an optional fast path.
		 *
		 * @returns `{ isLeader, refresh, dispose }`, where `refresh` re-runs the
		 *   election (the tests drive it instead of waiting for a heartbeat).
		 */
		function createAlertLeader(onLeaderChange) {
			const storage = safeAlertStorage();
			if (storage === undefined) {
				return { isLeader: () => true, refresh: () => {}, dispose: () => {} };
			}
			const Channel = typeof BroadcastChannel === "function" ? BroadcastChannel : undefined;
			const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
			let channel;
			if (Channel !== undefined) {
				try {
					channel = new Channel(ALERT_CHANNEL);
				} catch {
					channel = undefined;
				}
			}
			let leader = false;
			/** Set when a later write fails after the startup probe (for example, quota fills up). */
			let storageBroken = false;
			const setLeader = (next) => {
				if (leader === next) return;
				leader = next;
				if (next && typeof onLeaderChange === "function") {
					try {
						onLeaderChange();
					} catch {}
				}
			};
			const readClaim = () => {
				try {
					const parsed = JSON.parse(storage.getItem(ALERT_LEADER_KEY) ?? "null");
					return parsed !== null && typeof parsed?.id === "string" && Number.isFinite(parsed?.at) ? parsed : undefined;
				} catch {
					return undefined;
				}
			};
			const claim = () => {
				try {
					storage.setItem(ALERT_LEADER_KEY, JSON.stringify({ id, at: Date.now() }));
				} catch {
					// The shared claim can no longer be written (quota, revoked
					// storage). Stop depending on it: this page leads itself,
					// the same safe fallback as a page with no storage at all.
					storageBroken = true;
					setLeader(true);
					return;
				}
				// Read the claim back: two pages claiming at the same moment both
				// write, and only the one whose write is still stored owns the
				// role. Without this the loser kept believing it had won until
				// its next heartbeat, so duplicate sounds overlapped.
				setLeader(readClaim()?.id === id);
				try {
					channel?.postMessage({ id });
				} catch {}
			};
			const refresh = () => {
				if (storageBroken) {
					setLeader(true);
					return;
				}
				const current = readClaim();
				if (current === undefined || current.id === id) {
					claim();
					return;
				}
				// Somebody else holds a claim. While it is fresh this page stays
				// silent; once it goes stale its holder is gone and this page
				// takes over.
				if (Date.now() - current.at < ALERT_STALE_MS) {
					setLeader(false);
					return;
				}
				claim();
			};
			if (channel !== undefined) {
				channel.onmessage = (event) => {
					if (event?.data?.id !== id) refresh();
				};
			}
			// Without BroadcastChannel the `storage` event is what tells a
			// follower that the leader released its claim, so handoff is
			// immediate rather than waiting up to one heartbeat.
			const onStorage = (event) => {
				if (event !== undefined && event !== null && event.key !== ALERT_LEADER_KEY && event.key !== null) return;
				refresh();
			};
			const watchedWindow = typeof window !== "undefined" && typeof window.addEventListener === "function" ? window : undefined;
			if (watchedWindow !== undefined) {
				try {
					watchedWindow.addEventListener("storage", onStorage);
				} catch {}
			}
			const timer = setInterval(refresh, ALERT_HEARTBEAT_MS);
			timer.unref?.();
			refresh();
			return {
				isLeader: () => storageBroken || leader,
				refresh,
				dispose: () => {
					clearInterval(timer);
					try {
						watchedWindow?.removeEventListener?.("storage", onStorage);
					} catch {}
					try {
						if (!storageBroken && leader && readClaim()?.id === id) storage.removeItem(ALERT_LEADER_KEY);
					} catch {}
					try {
						channel?.postMessage({ id, release: true });
					} catch {}
					try {
						channel?.close();
					} catch {}
				},
			};
		}

		/**
		 * Show one OS notification; every failure mode is silent.
		 *
		 * `tag` is our OWN collapse key — we close the previous notification
		 * ourselves rather than handing the tag to the platform, because a
		 * superseded toast can swallow clicks aimed at it. `silent` keeps the
		 * OS from layering its own sound on top of ours.
		 *
		 * @param title - notification title.
		 * @param body - notification body.
		 * @param tag - our internal key for closing the previous generation;
		 *   deliberately NOT passed to the platform (see the comment inside).
		 */
		function showSystemNotification(title, body, tag) {
			try {
				if (typeof Notification === "undefined") return;
				if (Notification.permission !== "granted") return;
				// Replace the previous generation OURSELVES. Relying on `tag`
				// to collapse repeats means the platform closes the toast that
				// is being superseded — and a click that arrives for that older
				// toast can be dropped with it, which is one whole class of
				// "clicked the notification and nothing happened". The tag is
				// only our own key for closing the previous generation, which
				// is why it is not passed to the constructor below either.
				const previous = liveNotifications.get(tag);
				if (previous !== undefined) {
					liveNotifications.delete(tag);
					try {
						previous.close();
					} catch {}
				}
				const notification = new Notification(title, { body, silent: true });
				// The constructor worked, so this environment can build a toast
				// after all. Clearing the flag matters: it is what disables the
				// row (see SystemNotifyRow), and one transient refusal must not
				// leave the switch dead for the life of the page.
				if (notificationConstructionFailed) {
					notificationConstructionFailed = false;
					notifyNotificationStateChanged();
				}
				liveNotifications.set(tag, notification);
				// Held here — and deliberately NOT released on click or close.
				// Releasing it was what left a replaced (or twice-clicked) toast
				// standing with no handler behind it.
				shownNotifications.push(notification);
				if (shownNotifications.length > NOTIFICATION_MEMORY) shownNotifications.shift();
				notification.onclick = () => {
					// The focus request is the FIRST thing the click does, and
					// it is not gated on anything that can throw:
					// `notification.close()` and `window.focus()` are cosmetic
					// here, and in a sandboxed renderer either can raise. When
					// they ran ahead of the fetch, a throw left the click a
					// silent no-op with no request ever sent.
					// The Host can see the window but not the page: a window
					// that is merely behind another app and one left "fake
					// visible" by an earlier raise look identical over Win32.
					// Only this side knows which it is, so the click carries it.
					try {
						const vis = typeof document !== "undefined" && document.visibilityState === "visible" ? "visible" : "hidden";
						fetch(`${FOCUS_PATH}?vis=${vis}`, { method: "POST" }).catch(() => {});
					} catch {}
					// `window.focus()` only focuses the page, not the OS
					// window. The route above restores and focuses the real
					// window from the Host process instead.
					try {
						notification.close();
					} catch {}
					try {
						window.focus();
					} catch {}
				};
			} catch (error) {
				// `new Notification` is what can throw here, when the
				// environment refuses to construct one — nearly every mobile
				// browser does exactly that, while still reporting a
				// "granted" permission. So this is not just a log line: it is
				// recorded and shown, because the Settings row otherwise reads
				// `Notification.permission` and proudly says "granted" for a
				// switch that can never do anything.
				if (!notificationConstructionFailed) {
					notificationConstructionFailed = true;
					notifyNotificationStateChanged();
				}
				if (!warnedNotificationFailure) {
					warnedNotificationFailure = true;
					console.warn("notify-sounds: could not show a system notification", error);
				}
			}
		}

		/** Whether the one-time notification-construction warning has been logged. */
		let warnedNotificationFailure = false;

		/**
		 * Whether this environment refused to construct a Notification.
		 *
		 * Set by the first real attempt, read by the settings row: permission
		 * being "granted" proves nothing about whether a toast can actually be
		 * built (MDN: the constructor throws in nearly all mobile browsers).
		 */
		let notificationConstructionFailed = false;

		/** Settings rows watching notification permission/construction state. */
		const notificationStateListeners = new Set();

		/** Tell a mounted settings row that notification capability changed. */
		function notifyNotificationStateChanged() {
			for (const listener of [...notificationStateListeners]) {
				try {
					listener();
				} catch {}
			}
		}

		/** Longest conversation title a toast shows before it is trimmed. */
		const NOTIFICATION_TITLE_MAX = 48;

		/**
		 * The conversation's own name, for a notification title.
		 *
		 * Every DSH release since 0.2.0 puts both fields on the session row we
		 * already read: `title` is the persisted name (empty until one is set),
		 * `displayTitle` falls back to the workspace folder and then the raw id.
		 * A toast that says only "任务完成" makes the user open the window to
		 * learn WHICH conversation finished; this is the name they already know
		 * from the sidebar.
		 *
		 * Falls back to "" — the caller then keeps its own event title — so a
		 * runtime that renames or drops these fields loses the nicety rather
		 * than printing a raw id.
		 *
		 * @param sessionId - the session the alert is about.
		 * @param rows - the pass's session rows, when the runtime has them.
		 * @returns the name to show, or "" when there is none.
		 */
		function conversationTitle(sessionId, rows) {
			const row = rows?.[sessionId];
			if (row === null || typeof row !== "object") return "";
			const named = typeof row.title === "string" ? row.title.trim() : "";
			const cwd = typeof row.cwd === "string" ? row.cwd : "";
			const shown = typeof row.displayTitle === "string" ? row.displayTitle.trim() : "";
			// DSH's own fallback names a session after its working directory
			// ("Working directory: ..."). Some sessions keep that string as their
			// title; it is 40+ characters of path that says no more than the folder
			// name and puts the path on the lock screen, so it counts as unnamed —
			// the folder's last segment is the useful part.
			const lower = named.toLowerCase();
			const restatesCwd = named === "" || named === cwd || lower.startsWith("working directory:");
			const folder = cwd === "" ? "" : cwd.split(/[\\/]/u).filter(Boolean).pop() ?? "";
			// Prefer the name the sidebar shows, but never hand back the same
			// restatement we just rejected; the folder alone is shorter and says
			// the same thing.
			const fallback = shown !== "" && shown !== sessionId && shown !== named ? shown : folder;
			const name = restatesCwd ? fallback : named;
			if (name === "") return "";
			// A title taken from the first message can be several lines long (a
			// pasted prompt) or carry tabs; a toast title is one line, so the
			// whitespace is collapsed rather than shown as ragged breaks.
			const flat = name.replace(/\s+/gu, " ").trim();
			if (flat.length <= NOTIFICATION_TITLE_MAX) return flat;
			// Do not cut between a surrogate pair: half an emoji renders as a
			// replacement character in the toast.
			let cut = NOTIFICATION_TITLE_MAX - 1;
			const code = flat.charCodeAt(cut - 1);
			if (code >= 0xd800 && code <= 0xdbff) cut -= 1;
			return `${flat.slice(0, cut)}…`;
		}

		/**
		 * Human-readable summary of one pending interaction, for notification
		 * bodies: the approval's localized reason first, then its raw reason,
		 * then the first question's text, then the requesting tool's name.
		 *
		 * The reason fields are package text: DSH writes them as either a plain
		 * string or a `{ en, zh }` map, so both go through the locale's own
		 * resolver — a map read as a string would put "[object Object]" in the
		 * notification.
		 *
		 * @param interaction - a pendingInteraction object, or nothing.
		 * @param resolve - resolves package text to the active language.
		 * @returns the best summary, or `undefined`.
		 */
		function interactionSummary(interaction, resolve) {
			if (interaction === null || typeof interaction !== "object") return undefined;
			const text = typeof resolve === "function" ? resolve : (value) => value;
			const display = typeof interaction.displayReason === "string" ? interaction.displayReason : text(interaction.displayReason);
			if (typeof display === "string" && display !== "") return display;
			const reason = typeof interaction.reason === "string" ? interaction.reason : text(interaction.reason);
			if (typeof reason === "string" && reason !== "") return reason;
			const questions = interaction.questions;
			if (Array.isArray(questions) && questions.length > 0) {
				const first = questions[0];
				if (first !== null && typeof first === "object" && typeof first.question === "string" && first.question !== "") return first.question;
			}
			if (typeof interaction.toolName === "string" && interaction.toolName !== "") return interaction.toolName;
			return undefined;
		}
		//#endregion

		//#region settings rows
		/**
		 * The Settings section: the row list, the write helper every row shares,
		 * and the "this field was refused" marker they render.
		 *
		 * @param props - the form snapshot hook, the field writer, the preview
		 *   player, and the locale seat.
		 * @returns the Settings section element tree.
		 */
		function NotifySoundsSection({ useConfig, setField, preview, previewSound, previewLegacy, onAddSound, onRemoveSound, t, embedded = false }) {
			const instanceId = useInstanceId();
			const idPrefix = "dsh-notify-sounds-" + sanitizeId(instanceId);
			useEffect(() => acquireLegacyStylesheet(), []);
			const state = useConfig((snapshot) => snapshot);
			const value = state.status === "ready" ? state.value : undefined;
			const disabled = state.writable !== true;
			const [failedFields, setFailedFields] = useState(() => new Set());
			const writeSeq = useRef(new Map());

			/** Mark or clear one field's refusal without disturbing other rows. */
			const markFieldFailed = useCallback((field, failedNow) => {
				setFailedFields((previous) => {
					if (previous.has(field) === failedNow) return previous;
					const next = new Set(previous);
					if (failedNow) next.add(field);
					else next.delete(field);
					return next;
				});
			}, []);

			/** Write one field, surfacing a refusal as that row's error; resolves once settled. */
			const write = useCallback((field, next) => {
				const seq = (writeSeq.current.get(field) ?? 0) + 1;
				writeSeq.current.set(field, seq);
				markFieldFailed(field, false);
				const settle = (saved) => {
					// A newer write to the same field owns its outcome: a late
					// refusal from the older one must not mark the accepted value.
					if (writeSeq.current.get(field) === seq) markFieldFailed(field, !saved);
					return saved;
				};
				let pending;
				try {
					pending = setField(field, next);
				} catch {
					return Promise.resolve(settle(false));
				}
				return Promise.resolve(pending).then((accepted) => settle(accepted === true), () => settle(false));
			}, [setField, markFieldFailed]);

			const volume = Number.isFinite(value?.volume) ? value.volume : DEFAULT_VOLUME;

			/** The presets a picker offers, in display order; the user's own sounds are appended. */
			const presetIds = SOUND_IDS.filter((id) => id !== "custom" && !CUSTOM_SLOTS.includes(id) && id !== "none");

			/** The user's sounds that hold a file right now, in slot order. */
			const library = CUSTOM_SLOTS
				.filter((slot) => typeof value?.[`${slot}File`] === "string" && value[`${slot}File`] !== "")
				.map((slot) => ({ id: slot, file: value[`${slot}File`], name: typeof value?.[`${slot}Name`] === "string" ? value[`${slot}Name`] : "" }));

			/**
			 * What one of the user's sounds is called: its own name, or its
			 * position in the LIST. Using the slot number would show "自定义音频 2"
			 * for the first row when slot 1 happens to be empty.
			 */
			const soundLabel = (entry) => (entry.name.trim() !== "" ? entry.name : t("custom.fallbackName", { index: library.indexOf(entry) + 1 }));

			/**
			 * Whether a trigger still points at the pre-1.9.0 inline payload or
			 * 1.9.0's per-trigger file. Playback treats `custom` as usable when
			 * either exists, so the picker must show it instead of falling back
			 * to a preset the user never chose.
			 */
			const legacyAvailable = (kind) => {
				const suffix = slotSuffix(kind);
				const file = typeof value?.[`custom${suffix}File`] === "string" ? value[`custom${suffix}File`] : "";
				const inline = typeof value?.customSound === "string" ? value.customSound : "";
				return file !== "" || inline !== "";
			};
			const anyLegacy = ["decision", "question", "completion"].some((kind) => legacyAvailable(kind));

			/** Menu entries: presets, then the user's sounds, then legacy custom, then Off. */
			const soundItems = [
				...presetIds.map((id) => ({ id, label: t("sound." + id) })),
				...library.map((entry) => ({ id: entry.id, label: soundLabel(entry) })),
				...(anyLegacy ? [{ id: "custom", label: t("sound.custom") }] : []),
				{ id: "none", label: t("sound.none") },
			];

			/**
			 * Accept a stored value the menu can show, else fall back.
			 *
			 * A slot whose sound was deleted is no longer offered, so a picker
			 * left pointing at it falls back here — the same answer playback
			 * gives, so the menu and the sound never disagree.
			 */
			const soundValue = (raw, fallback, kind) => {
				if (typeof raw !== "string") return fallback;
				if (raw === "none" || presetIds.includes(raw)) return raw;
				if (raw === "custom") return legacyAvailable(kind) ? "custom" : fallback;
				if (CUSTOM_SLOTS.includes(raw)) return library.some((entry) => entry.id === raw) ? raw : fallback;
				return fallback;
			};

			const [customError, setCustomError] = useState(null);
			const [customBusy, setCustomBusy] = useState(false);
			const customInput = useRef(null);
			const customFull = library.length >= CUSTOM_SLOT_LIMIT;

			/** Preview whichever sound the picker names, including legacy custom payloads. */
			const previewChoice = (kind, id) => {
				if (CUSTOM_SLOTS.includes(id)) {
					previewSound(id, volume);
				} else if (id === "custom" && typeof previewLegacy === "function") {
					previewLegacy(kind, volume);
				} else {
					preview(id, volume);
				}
			};

			/** Read one chosen file, validate it, and add it to the library. */
			const handleAddSound = async (event) => {
				const input = event.currentTarget;
				const file = input.files?.[0];
				if (typeof input.value === "string") input.value = "";
				if (file === undefined) return;
				if (file.size > SOUND_MAX_BYTES) {
					setCustomError({ key: "custom.tooLarge" });
					return;
				}
				setCustomError(null);
				setCustomBusy(true);
				try {
					let bytes;
					try {
						bytes = await file.arrayBuffer();
					} catch {
						setCustomError({ key: "custom.unreadable" });
						return;
					}
					const decoded = await validateCustomSoundBytes(bytes);
					if (decoded === undefined) {
						setCustomError({ key: "custom.undecodable" });
						return;
					}
					if (decoded.duration > SOUND_MAX_SECONDS) {
						setCustomError({ key: "custom.tooLong", values: { seconds: Math.ceil(decoded.duration) } });
						return;
					}
					if (decoded.duration < 0.15 || bufferPeak(decoded) < 0.001) {
						setCustomError({ key: "custom.silent" });
						return;
					}
					try {
						await onAddSound(bytes, file.name.replace(/\.[^.]+$/u, ""));
					} catch (error) {
						if (error?.code === "no-profile") setCustomError({ key: "custom.noProfile" });
						else if (error?.code === "io-error") setCustomError({ key: "custom.ioFailed" });
						else if (error?.code === "unsupported-format" || error?.code === "empty") setCustomError({ key: "custom.undecodable" });
						else if (error?.code === "too-large") setCustomError({ key: "custom.tooLarge" });
						else setCustomError({ key: "custom.addFailed" });
					}
				} finally {
					setCustomBusy(false);
				}
			};

			/** Remove one of the user's sounds, surfacing a refusal on its row. */
			const handleRemoveSound = async (slot) => {
				markFieldFailed(`${slot}Remove`, false);
				try {
					await onRemoveSound(slot);
				} catch {
					markFieldFailed(`${slot}Remove`, true);
				}
			};
			// The interval in force, snapped to a value the control offers — the
			// same call the reminder timer makes, so the row cannot promise a
			// cadence the timer does not keep.
			const renotifyMinutes = renotifyInterval(value?.renotifyMinutes);
			const quietStart = Number.isNaN(timeOfDayToMinutes(value?.quietStart)) ? "22:00" : value.quietStart;
			const quietEnd = Number.isNaN(timeOfDayToMinutes(value?.quietEnd)) ? "08:00" : value.quietEnd;
			const settingsNotice = state.status === "loading"
				? t("settings.loading")
				: state.status !== "ready"
					? t("settings.unavailable")
					: state.writable !== true ? t("settings.readOnly") : undefined;

			/** One titled group with a bordered card around its rows, like the shipped Settings pages. */
			const groupSection = (key, labelKey, rows) => {
				const headingId = `${idPrefix}-group-${key}`;
				return h("section", { className: css.group, key: `group-${key}`, "aria-labelledby": headingId },
					h("h3", { className: css.groupTitle, key: "heading", id: headingId }, t(labelKey)),
					h("div", { className: css.card, key: "card" }, ...rows));
			};

			const soundRows = [
				h(SwitchRow, {
					key: "enabled",
					t,
					title: t("enabled.title"),
					description: t("enabled.description"),
					label: t("enabled.title"),
					checked: value?.enabled !== false,
					disabled,
					failed: failedFields.has("enabled"),
					onChange: (next) => write("enabled", next),
				}),
				h(VolumeRow, {
					key: "volume",
					t,
					value: volume,
					disabled,
					failed: failedFields.has("volume"),
					onCommit: (next) => write("volume", next),
				}),
				h(SoundRow, {
					key: "decision",
					t,
					title: t("decision.title"),
					description: t("decision.description"),
					selected: soundValue(value?.decisionSound, "bell", "decision"),
					items: soundItems,
					disabled,
					failed: failedFields.has("decisionSound"),
					onSelect: (id) => {
						write("decisionSound", id);
						previewChoice("decision", id);
					},
					onPreview: (id) => previewChoice("decision", id),
				}),
				h(SoundRow, {
					key: "question",
					t,
					title: t("question.title"),
					description: t("question.description"),
					selected: soundValue(value?.questionSound, "chime", "question"),
					items: soundItems,
					disabled,
					failed: failedFields.has("questionSound"),
					onSelect: (id) => {
						write("questionSound", id);
						previewChoice("question", id);
					},
					onPreview: (id) => previewChoice("question", id),
				}),
				h(SoundRow, {
					key: "completion",
					t,
					title: t("completion.title"),
					description: t("completion.description"),
					selected: soundValue(value?.completionSound, "ding", "completion"),
					items: soundItems,
					disabled,
					failed: failedFields.has("completionSound"),
					onSelect: (id) => {
						write("completionSound", id);
						previewChoice("completion", id);
					},
					onPreview: (id) => previewChoice("completion", id),
				}),
			];

			const customRows = [
				h("div", { className: css.row, key: "custom" }, [
					h("div", { key: "text" }, [
						h("div", { className: css.rowTitle, key: "title" }, t("custom.title")),
						h("div", { className: css.rowDescription, key: "description", id: `${idPrefix}-custom-desc` }, t("custom.description")),
						customError !== null ? h("div", { className: css.error, role: "alert", key: "validation", id: `${idPrefix}-custom-error` }, t(customError.key, customError.values)) : null,
						customFull ? h("div", { className: css.hint, key: "limit", id: `${idPrefix}-custom-limit` }, t("custom.limit")) : null,
					]),
					h("div", { className: css.stackControl, key: "control" }, [
						h("input", {
							key: "file",
							id: `${idPrefix}-custom-file`,
							type: "file",
							accept: ".mp3,.wav,.ogg,.m4a,.flac,audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/flac",
							ref: customInput,
							className: css.fileInput,
							"aria-hidden": "true",
							"aria-describedby": `${idPrefix}-custom-desc`,
							tabIndex: -1,
							onChange: handleAddSound,
						}),
						h(Button, {
							key: "add",
							variant: "outline",
							size: "sm",
							disabled: disabled || customBusy || customFull,
							"aria-busy": customBusy || undefined,
							"aria-describedby": [
								`${idPrefix}-custom-desc`,
								customFull ? `${idPrefix}-custom-limit` : undefined,
								customError !== null ? `${idPrefix}-custom-error` : undefined,
							].filter(Boolean).join(" "),
							onClick: () => {
								setCustomError(null);
								customInput.current?.click?.();
							},
						}, t("custom.add")),
					]),
				]),
				...library.map((entry, index) => {
					const usedBy = ["decision", "question", "completion"]
						.filter((kind) => value?.[`${kind}Sound`] === entry.id)
						.map((kind) => t(kind + ".title"));
					return h(CustomSoundItem, {
						key: "custom-item-" + entry.id,
						t,
						index: index + 1,
						name: entry.name,
						file: entry.file,
						used: usedBy.length > 0,
						usedBy,
						disabled,
						failed: failedFields.has(`${entry.id}Name`) || failedFields.has(`${entry.id}Remove`),
						failedMessage: failedFields.has(`${entry.id}Remove`) ? t("custom.removeFailed") : t("saveFailed"),
						onRename: (next) => write(`${entry.id}Name`, next),
						onRemove: () => handleRemoveSound(entry.id),
						onPreview: () => previewSound(entry.id, volume),
					});
				}),
			];

			const taskbarSupported = taskbarBadgeSupported();
			const alertRows = [
				h(SwitchRow, {
					key: "subagent",
					t,
					title: t("subagent.title"),
					description: t("subagent.description"),
					label: t("subagent.title"),
					checked: value?.subagentAlerts === true,
					disabled,
					failed: failedFields.has("subagentAlerts"),
					onChange: (next) => write("subagentAlerts", next),
				}),
				h(SwitchRow, {
					key: "goalFinalOnly",
					t,
					title: t("goalFinalOnly.title"),
					description: t("goalFinalOnly.description"),
					label: t("goalFinalOnly.title"),
					checked: value?.goalFinalOnly === true,
					disabled,
					failed: failedFields.has("goalFinalOnly"),
					onChange: (next) => write("goalFinalOnly", next),
				}),
				h(SystemNotifyRow, {
					key: "systemNotify",
					t,
					checked: value?.systemNotify === true,
					disabled,
					failed: failedFields.has("systemNotify"),
					onChange: (next) => write("systemNotify", next),
				}),
				h(SwitchRow, {
					key: "titleFlash",
					t,
					title: t("titleFlash.title"),
					// macOS DESKTOP shell only: its title bar is hiddenInset,
					// so the mark is not drawn there — but the window title
					// itself still reaches the Window menu, Mission Control
					// and the Dock's window list, so the switch stays ON and
					// only the copy says where to look. A macOS BROWSER tab
					// shows the document title like any other, so this is not
					// applied there. iOS Safari's UA also contains "like
					// Mac OS X" — `isDesktopShell` keeps it out.
					description: titleFlashHiddenTitleBar() ? t("titleFlash.macDescription") : t("titleFlash.description"),
					hint: titleFlashHiddenTitleBar() ? t("titleFlash.macHint") : undefined,
					label: t("titleFlash.title"),
					checked: value?.titleFlash === true,
					disabled,
					failed: failedFields.has("titleFlash"),
					onChange: (next) => write("titleFlash", next),
				}),
				h(SwitchRow, {
					key: "onlyWhenHidden",
					t,
					title: t("onlyWhenHidden.title"),
					description: t("onlyWhenHidden.description"),
					label: t("onlyWhenHidden.title"),
					checked: value?.onlyWhenHidden === true,
					disabled,
					failed: failedFields.has("onlyWhenHidden"),
					onChange: (next) => write("onlyWhenHidden", next),
				}),
			];

			const taskbarRows = [
				h(SwitchRow, {
					key: "taskbarBadge",
					t,
					title: t("taskbarBadge.title"),
					description: t("taskbarBadge.description"),
					hint: taskbarSupported ? undefined : t("taskbarBadge.unsupported"),
					label: t("taskbarBadge.title"),
					checked: value?.taskbarBadge === true,
					disabled: disabled === true || !taskbarSupported,
					failed: failedFields.has("taskbarBadge"),
					onChange: (next) => write("taskbarBadge", next),
				}),
				h(SwitchRow, {
					key: "taskbarBadgeShowCount",
					t,
					title: t("taskbarBadgeShowCount.title"),
					description: t("taskbarBadgeShowCount.description"),
					label: t("taskbarBadgeShowCount.title"),
					checked: value?.taskbarBadgeShowCount === true,
					disabled: disabled === true || !taskbarSupported || value?.taskbarBadge !== true,
					failed: failedFields.has("taskbarBadgeShowCount"),
					onChange: (next) => write("taskbarBadgeShowCount", next),
				}),
				h(TaskbarSizeRow, {
					key: "taskbarBadgeSize",
					t,
					value: taskbarBadgeSize(value?.taskbarBadgeSize),
					disabled: disabled === true || !taskbarSupported || value?.taskbarBadge !== true,
					failed: failedFields.has("taskbarBadgeSize"),
					onChange: (next) => write("taskbarBadgeSize", next),
				}),
			];

			const repeatRows = [
				h(RenotifyRow, {
					key: "renotify",
					t,
					on: value?.renotify === true,
					minutes: renotifyMinutes,
					disabled,
					failed: failedFields.has("renotify") || failedFields.has("renotifyMinutes"),
					onToggle: (next) => write("renotify", next),
					onInterval: (minutes) => write("renotifyMinutes", minutes),
				}),
				h(QuietHoursRow, {
					key: "quiet",
					t,
					on: value?.quietHours === true,
					start: quietStart,
					end: quietEnd,
					disabled,
					failed: failedFields.has("quietHours") || failedFields.has("quietStart") || failedFields.has("quietEnd"),
					onToggle: (next) => write("quietHours", next),
					onStart: (time) => write("quietStart", time),
					onEnd: (time) => write("quietEnd", time),
				}),
			];

			const updateRows = [
				h(SwitchRow, {
					key: "updateAutoCheck",
					t,
					title: t("update.auto"),
					description: t("update.auto.description"),
					label: t("update.auto"),
					checked: value?.updateAutoCheck !== false,
					disabled,
					failed: failedFields.has("updateAutoCheck"),
					onChange: (next) => write("updateAutoCheck", next),
				}),
				h(UpdateRow, {
					key: "update",
					t,
					autoCheck: value === undefined ? undefined : value.updateAutoCheck !== false,
				}),
			];

			// The Plugins page already shows the plugin name and icon above this
			// tab, so the embedded instance skips the repeated page heading.
			return h("div", { className: css.section },
				...(embedded ? [] : [h("h2", { className: css.title, key: "title" }, t("title"))]),
				...(settingsNotice === undefined
					? []
					: [h("p", { className: css.hint, key: "settings-status", role: "status" }, settingsNotice)]),
				groupSection("sounds", "group.sounds", soundRows),
				groupSection("custom", "group.custom", customRows),
				groupSection("alerts", "group.alerts", alertRows),
				groupSection("taskbar", "group.taskbar", taskbarRows),
				groupSection("repeat", "group.repeat", repeatRows),
				groupSection("update", "group.update", updateRows));
		}

		/**
		 * The plugin page's own Settings tab (0.4's `plugins.bundle.settings`
		 * slot) renders the same settings section as Settings and the
		 * component row's Configure page. The slot is shared by every bundle
		 * page, so only this bundle gets a body; every other subject returns
		 * null.
		 *
		 * @param props - the slot's owner subject plus the injected section face.
		 * @returns the settings page for this plugin's bundle, or null.
		 */
		function BundleSettingsSection(props) {
			const subject = props.subject;
			if (subject?.kind !== "bundle") return null;
			const pkg = subject.pkg;
			const rows = Array.isArray(pkg?.rows) ? pkg.rows : [];
			// Rows are authoritative when the bundle reports them: a dependency
			// alias changes `pkg.name` but not the row's module name. Fall back
			// to the package name only when a subject carries no rows at all.
			if (rows.length > 0) {
				if (!rows.some((row) => row?.moduleName === "dsh-plugin-notify-sounds")) return null;
			} else if (pkg?.name !== "dsh-plugin-notify-sounds") {
				return null;
			}
			return h(NotifySoundsSection, { ...props, embedded: true });
		}

		/**
		 * One label/description row with a Switch on the right — the General
		 * section's own row geometry. The Switch itself owns the in-flight busy
		 * guard for async writers, so every row that passes a promise is
		 * protected from a double-tap without repeating the state.
		 *
		 * @param props - copy, the accepted value, the writer, and an optional
		 * hint line under the description (used where the effect is not where
		 * the row's own words would lead a reader to look).
		 * @returns the row element tree.
		 */
		function SwitchRow({ t, title, description, hint, label, checked, disabled, failed, onChange }) {
			const uid = useInstanceId();
			const prefix = "dsh-notify-sounds-" + sanitizeId(uid);
			const descId = `${prefix}-desc`;
			const hintId = `${prefix}-hint`;
			const errorId = `${prefix}-error`;
			return h("div", { className: css.row }, [
				h("div", { key: "text" }, [
					h("div", { className: css.rowTitle, key: "title" }, title),
					h("div", { className: css.rowDescription, key: "description", id: descId }, description),
					hint === undefined ? null : h("div", { className: css.hint, key: "hint", id: hintId }, hint),
					failed ? h("div", { className: css.error, role: "alert", key: "error", id: errorId }, t("saveFailed")) : null,
				]),
				h(Switch, {
					key: "switch",
					checked,
					disabled,
					label,
					describedBy: [descId, hint === undefined ? undefined : hintId, failed ? errorId : undefined].filter(Boolean).join(" "),
					onChange,
				}),
			]);
		}

		/**
		 * The volume row: a DSH-styled range input that commits on release, with
		 * the live percentage beside it.
		 *
		 * The input is deliberately uncontrolled. A controlled `value` round-trips
		 * every pointer move through React state, and a commit that lands after
		 * the native thumb has moved on snaps the thumb back — the classic
		 * controlled-range stutter. Here a drag only writes one CSS custom
		 * property (`--dsh-notify-sounds-fill`, which the stylesheet's gradient
		 * reads) and the label text through refs; React re-renders exactly once,
		 * when the accepted value changes.
		 *
		 * @param props - copy, the accepted value, and the commit writer.
		 * @returns the row element tree.
		 */
		function VolumeRow({ t, value, disabled, failed, onCommit }) {
			const uid = useInstanceId();
			const uidPrefix = "dsh-notify-sounds-" + sanitizeId(uid);
			const sliderId = `${uidPrefix}-slider`;
			const valueId = `${uidPrefix}-value`;
			const descId = `${uidPrefix}-desc`;
			const errorId = `${uidPrefix}-error`;
			const inputRef = useRef(null);
			const labelRef = useRef(null);
			/** The accepted value as of the last render, readable from closures. */
			const accepted = useRef(value);
			accepted.current = value;
			/** The value already committed for this gesture, so pointer-up and the blur that follows it do not double-write. */
			const committed = useRef(null);
			/** The last value this control sent but has not yet seen accepted. */
			const pendingCommit = useRef(null);
			/** True between pointer-down and pointer-up: an in-flight drag whose thumb must never be yanked. */
			const dragging = useRef(false);

			/** Paint one position into the track fill, the ARIA value, and the percentage label. */
			const paint = (input, at) => {
				const text = at + "%";
				input.style.setProperty("--dsh-notify-sounds-fill", text);
				input.setAttribute?.("aria-valuetext", text);
				if (labelRef.current !== null) labelRef.current.textContent = text;
			};

			/** Put the control back on the accepted value, unless a drag owns the thumb. */
			const resync = () => {
				const input = inputRef.current;
				if (input === null || dragging.current) return;
				if (Number(input.value) !== value) input.value = String(value);
				paint(input, value);
			};

			// Mirror accepted changes that arrive from outside this control —
			// a Host write landing, or the row mounting fresh. A drag in
			// progress keeps its own position; its commit supersedes.
			useEffect(() => {
				if (pendingCommit.current !== null && value === pendingCommit.current) pendingCommit.current = null;
				resync();
			}, [value]);

			// A refused write snaps the control back beside the error row, so
			// the display never keeps a value the profile rejected. (The drag
			// guard covers a new gesture started while the failure lands.)
			useEffect(() => {
				if (failed) {
					pendingCommit.current = null;
					resync();
				}
			}, [failed]);

			/** Commit the gesture's final value once. */
			const commit = () => {
				dragging.current = false;
				const input = inputRef.current;
				if (input === null) return;
				const next = Number(input.value);
				if (committed.current === next) return;
				committed.current = next;
				// Compare against the last requested value too: dragging 60→70
				// (write in flight) and straight back to 60 must still send 60,
				// otherwise the pending 70 lands and the thumb jumps.
				const baseline = pendingCommit.current ?? accepted.current;
				if (next === baseline) return;
				pendingCommit.current = next;
				onCommit(next);
			};

			return h("div", { className: css.row }, [
				h("div", { key: "text" }, [
					h("div", { className: css.rowTitle, key: "title" }, t("volume.title")),
					h("div", { className: css.rowDescription, key: "description", id: descId }, t("volume.description")),
					failed ? h("div", { className: css.error, role: "alert", key: "error", id: errorId }, t("saveFailed")) : null,
				]),
				h("div", { className: css.volume, key: "control" }, [
					h("input", {
						key: "slider",
						id: sliderId,
						type: "range",
						min: 0,
						max: 100,
						step: 1,
						ref: inputRef,
						defaultValue: value,
						disabled,
						className: css.slider,
						"aria-label": t("volume.title"),
						"aria-valuetext": value + "%",
						"aria-describedby": [descId, failed ? errorId : undefined].filter(Boolean).join(" "),
						onChange: (event) => {
							// A new gesture begins: re-arm the once-per-gesture
							// commit guard, then paint without re-rendering.
							committed.current = null;
							paint(event.currentTarget, Number(event.currentTarget.value));
						},
						onPointerDown: () => {
							dragging.current = true;
						},
						onPointerUp: commit,
						onPointerCancel: commit,
						onKeyUp: commit,
						onBlur: commit,
					}),
					// The ref owns this text (paint/resync write it) so a React
					// re-render cannot overwrite a drag's live percentage.
					h("span", { className: css.volumeValue, key: "value", id: valueId, ref: labelRef }),
				]),
			]);
		}

		/**
		 * One sound-picker row: label/description on the left, and on the
		 * right a preview button plus a dropdown built from this package's
		 * local Menu control (check-mark selection, roving tabindex, keyboard
		 * walking, and outside-click/Escape dismissal). A dropdown keeps
		 * ten-plus presets inside the panel width where a segmented control
		 * would force the settings panel to scroll sideways.
		 *
		 * @param props - copy, the accepted preset, the ids to offer (the
		 *   section adds `custom` only while legacy data exists), and the
		 *   select/preview actions.
		 * @returns the row element tree.
		 */
		function SoundRow({ t, title, description, selected, items, disabled, failed, onSelect, onPreview }) {
			const uid = useInstanceId();
			const uidPrefix = "dsh-notify-sounds-" + sanitizeId(uid);
			const descId = `${uidPrefix}-desc`;
			const errorId = `${uidPrefix}-error`;
			const [open, setOpen] = useState(false);
			const [openFocus, setOpenFocus] = useState("selected");
			// Menu entries carry their text in `label` (`text` is reserved
			// for group-heading entries typed `{ type: "label" }`). The caller
			// builds them so the user's own sounds can appear under their names.
			//
			// The closed trigger reads its text from the same list: a preset has
			// a `sound.<id>` entry in the dictionary, but one of the user's own
			// sounds has no dictionary entry at all — its label is its name, and
			// looking it up as `t("sound.custom1")` printed the raw key.
			const selectedLabel = items.find((item) => item.id === selected)?.label ?? t("sound." + selected);
			return h("div", { className: css.row }, [
				h("div", { key: "text" }, [
					h("div", { className: css.rowTitle, key: "title" }, title),
					h("div", { className: css.rowDescription, key: "description", id: descId }, description),
					failed ? h("div", { className: css.error, role: "alert", key: "error", id: errorId }, t("saveFailed")) : null,
				]),
				h("div", { className: css.stackControl, key: "control" }, [
					h(Button, {
						key: "preview",
						variant: "outline",
						size: "sm",
						disabled,
						icon: h(IconPlayOutlineRegular, { size: 14 }),
						"aria-label": title + " · " + t("preview"),
						"aria-describedby": [descId, failed ? errorId : undefined].filter(Boolean).join(" "),
						onClick: () => {
							onPreview(selected);
						},
					}, t("preview")),
					h(Menu, {
						key: "menu",
						open,
						initialFocus: openFocus,
						anchor: h(Button, {
							key: "trigger",
							variant: "outline",
							size: "sm",
							disabled,
							"aria-haspopup": "menu",
							"aria-expanded": open,
							"aria-label": `${title} · ${selectedLabel}`,
							"aria-describedby": [descId, failed ? errorId : undefined].filter(Boolean).join(" "),
							trailingIcon: h(IconChevronDownOutlineMedium, { size: 14 }),
							onClick: () => {
								if (open) {
									setOpen(false);
									return;
								}
								setOpenFocus("selected");
								setOpen(true);
							},
							onKeyDown: (event) => {
								if (event?.defaultPrevented || event?.isComposing || event?.ctrlKey || event?.altKey || event?.metaKey) return;
								if (event?.key !== "ArrowDown" && event?.key !== "ArrowUp") return;
								event.preventDefault?.();
								setOpenFocus(event.key === "ArrowDown" ? "first" : "last");
								setOpen(true);
							},
						}, selectedLabel),
						items,
						selectedId: selected,
						onSelect: (id) => {
							setOpen(false);
							onSelect(id);
						},
						onClose: () => {
							setOpen(false);
						},
						align: "end",
					}),
				]),
			]);
		}

		/**
		 * The custom-sound row: a hidden file input behind a choose button,
		 * the uploaded file's name, and preview/remove actions. Validation
		 * (size cap, decode check) reports through the row's own error line;
		 * the write itself surfaces through the shared failure marker.
		 *
		 * @param props - copy, the accepted file name, and the
		 *   upload/remove/preview actions.
		 * @returns the row element tree.
		 */
		/**
		 * One of the user's own sounds, listed under the 自定义音频 row.
		 *
		 * The name is an editable field: renaming is what makes three slots
		 * usable, because "自定义 2" says nothing about the recording. The write
		 * happens on blur (or Enter), not on every keystroke.
		 *
		 * @param props - copy, the slot's position, its name, its stored file,
		 *   whether any trigger uses it, and the row's actions.
		 * @returns the row element tree.
		 */
		function CustomSoundItem({ t, index, name, file, used, usedBy = [], disabled, failed, failedMessage, onRename, onRemove, onPreview }) {
			const uid = useInstanceId();
			const uidPrefix = "dsh-notify-sounds-" + sanitizeId(uid);
			const nameInputRef = useRef(null);
			const nameId = `${uidPrefix}-name`;
			const missingId = `${uidPrefix}-missing`;
			const unusedId = `${uidPrefix}-unused`;
			const usedId = `${uidPrefix}-used`;
			const errorId = `${uidPrefix}-error`;
			const clipLabel = name.trim() !== "" ? name.trim() : t("custom.index", { index });
			// Removing a clip deletes its file and resets the alerts that use it,
			// so it takes a second click on the same row to confirm.
			const [confirmingRemove, setConfirmingRemove] = useState(false);
			const confirmTimer = useRef(null);
			useEffect(() => () => clearTimeout(confirmTimer.current), []);
			const armRemove = () => {
				setConfirmingRemove(true);
				clearTimeout(confirmTimer.current);
				confirmTimer.current = setTimeout(() => setConfirmingRemove(false), 4000);
				confirmTimer.current?.unref?.();
			};
			const confirmedRemove = () => {
				clearTimeout(confirmTimer.current);
				setConfirmingRemove(false);
				return onRemove();
			};
			// A stored name can outlive its file (deleted by hand, quarantined by
			// antivirus, or restored from a patch backup without the store). The
			// HEAD says so on the row instead of leaving the user to wonder why
			// this one sounds like a preset. Only a definite "not found" counts:
			// a transient auth/network/storage failure must not tell the user to
			// re-add a file that is still there.
			const [missing, setMissing] = useState(false);
			useEffect(() => {
				if (file === "") {
					setMissing(false);
					return () => {};
				}
				let cancelled = false;
				// `no-store` keeps a cached immutable GET response from answering
				// this HEAD after the file was deleted or quarantined.
				fetch(`${SOUND_ROUTE}?file=${encodeURIComponent(file)}`, { method: "HEAD", cache: "no-store" }).then((response) => {
					if (cancelled) return;
					if (response.ok) setMissing(false);
					else if (response.status === 404 || response.status === 400) setMissing(true);
				}, () => {});
				return () => {
					cancelled = true;
				};
			}, [file]);
			/** Latest accepted name, readable from stale async rename callbacks. */
			const acceptedName = useRef(name);
			acceptedName.current = name;
			/** Invalidates older rename responses when a newer rename starts. */
			const renameSeq = useRef(0);
			/** Whether the user changed the field since the last commit. */
			const nameDirty = useRef(false);
			/** Whether the user is still editing (focused or dirty). */
			const nameEditing = () => nameDirty.current
				|| (typeof document !== "undefined" && document.activeElement === nameInputRef.current);
			/** Restore the field to the latest accepted name. */
			const resetName = (input) => {
				const current = acceptedName.current;
				const field = input ?? nameInputRef.current;
				if (field !== null && field !== undefined && typeof field.value === "string") field.value = current;
				if (nameInputRef.current !== null && nameInputRef.current !== field) nameInputRef.current.value = current;
			};
			// Keep the uncontrolled field in step with an accepted rename and
			// snap it back beside the failure marker when a write was refused,
			// unless the user has already started a newer edit.
			useEffect(() => {
				if (!nameEditing()) resetName();
			}, [name]);
			useEffect(() => {
				if (failed && !nameEditing()) resetName();
			}, [failed]);
			/** Commit a rename once the field is left, ignoring an empty or unchanged value. */
			const commitName = (input) => {
				const next = typeof input?.value === "string" ? input.value.trim() : "";
				nameDirty.current = false;
				if (next === "" || next === acceptedName.current) {
					resetName(input);
					return;
				}
				const seq = ++renameSeq.current;
				let result;
				try {
					result = onRename(next);
				} catch {
					if (seq === renameSeq.current && !nameEditing()) resetName(input);
					return;
				}
				const settle = (accepted) => {
					if (seq !== renameSeq.current) return;
					if (accepted === true) acceptedName.current = next;
					if (nameEditing()) return;
					resetName();
				};
				if (result !== null && typeof result === "object" && typeof result.then === "function") {
					Promise.resolve(result).then(settle, () => settle(false));
				} else {
					settle(result === true);
				}
			};
			const describedBy = [
				missing ? missingId : undefined,
				!used && !missing ? unusedId : undefined,
				used && usedBy.length > 0 ? usedId : undefined,
				failed ? errorId : undefined,
			].filter(Boolean).join(" ") || undefined;
			return h("div", { className: css.row }, [
				h("div", { key: "text" }, [
					h("div", { className: css.soundHead, key: "head" }, [
						h("span", { className: css.soundIndex, key: "index" }, t("custom.index", { index })),
						h("input", {
							key: "name",
							id: nameId,
							ref: nameInputRef,
							type: "text",
							className: css.soundName,
							defaultValue: name,
							placeholder: t("custom.namePlaceholder"),
							disabled,
							"aria-label": t("custom.nameLabel", { name: clipLabel }),
							"aria-describedby": describedBy,
							onChange: () => {
								nameDirty.current = true;
							},
							onBlur: (event) => commitName(event.currentTarget),
							onKeyDown: (event) => {
								if (event.isComposing || event.keyCode === 229) return;
								if (event.key === "Enter") event.currentTarget.blur?.();
							},
						}),
					]),
					missing ? h("div", { className: css.error, role: "alert", key: "missing", id: missingId }, t("custom.missing")) : null,
					!used && !missing ? h("div", { className: css.hint, key: "unused", id: unusedId }, t("custom.unused")) : null,
					used && usedBy.length > 0 ? h("div", { className: css.hint, key: "used", id: usedId }, t("custom.usedBy", { names: usedBy.join(" / ") })) : null,
					failed ? h("div", { className: css.error, role: "alert", key: "error", id: errorId }, failedMessage ?? t("saveFailed")) : null,
				]),
				h("div", { className: css.stackControl, key: "control" }, [
					h(Button, {
						key: "preview",
						variant: "outline",
						size: "sm",
						disabled: disabled || missing,
						icon: h(IconPlayOutlineRegular, { size: 14 }),
						"aria-label": `${clipLabel} · ${t("preview")}`,
						"aria-describedby": describedBy,
						onClick: onPreview,
					}, t("preview")),
					h(Button, {
						key: "remove",
						variant: "outline",
						size: "sm",
						disabled,
						"aria-label": `${clipLabel} · ${confirmingRemove ? t("custom.confirmRemove") : t("custom.remove")}`,
						"aria-describedby": describedBy,
						// Returns the promise: the handler reports its own failures, and
						// a test can await the write instead of racing it.
						onClick: () => (confirmingRemove ? confirmedRemove() : armRemove()),
					}, confirmingRemove ? t("custom.confirmRemove") : t("custom.remove")),
				]),
			]);
		}

		/**
		 * The system-notification row: a switch that requests the browser's
		 * notification permission when turned on, plus a live permission
		 * hint under the description.
		 *
		 * @param props - copy, the accepted value, and the writer.
		 * @returns the row element tree.
		 */
		function SystemNotifyRow({ t, checked, disabled, failed, onChange }) {
			const uid = useInstanceId();
			const uidPrefix = "dsh-notify-sounds-" + sanitizeId(uid);
			const hintId = `${uidPrefix}-hint`;
			const descId = `${uidPrefix}-desc`;
			const errorId = `${uidPrefix}-error`;
			// Permission and constructor failures are mutable outside React;
			// subscribe to their changes so the hint updates live.
			const [, setNotificationTick] = useState(0);
			useEffect(() => {
				const refresh = () => setNotificationTick((tick) => tick + 1);
				notificationStateListeners.add(refresh);
				if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
					window.addEventListener("focus", refresh);
				}
				return () => {
					notificationStateListeners.delete(refresh);
					if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
						window.removeEventListener("focus", refresh);
					}
				};
			}, []);
			const apiPresent = typeof Notification !== "undefined";
			const permission = apiPresent ? Notification.permission : "unsupported";
			// `typeof Notification` alone is not enough: nearly every mobile
			// browser exposes the API and happily reports "granted", yet the
			// constructor throws every time. That failure is recoverable (the
			// row keeps the switch enabled so turning it off and on retries),
			// unlike an environment with no Notification API at all.
			const hintKey = !apiPresent ? "systemNotify.unsupported"
				: notificationConstructionFailed ? "systemNotify.retry"
				: permission === "denied" ? "systemNotify.denied"
				: permission === "granted" ? "systemNotify.granted"
				: "systemNotify.default";
			return h("div", { className: css.row }, [
				h("div", { key: "text" }, [
					h("div", { className: css.rowTitle, key: "title" }, t("systemNotify.title")),
					h("div", { className: css.rowDescription, key: "description", id: descId }, t("systemNotify.description")),
					h("div", { className: css.hint, key: "hint", id: hintId, role: "status", "aria-live": "polite" }, t(hintKey)),
					failed ? h("div", { className: css.error, role: "alert", key: "error", id: errorId }, t("saveFailed")) : null,
				]),
				h(Switch, {
					key: "switch",
					checked,
					disabled: disabled || !apiPresent,
					label: t("systemNotify.title"),
					describedBy: [descId, hintId, failed ? errorId : undefined].filter(Boolean).join(" "),
					onChange: (next) => {
						if (!next || !apiPresent) return Promise.resolve(onChange(next));
						return Promise.resolve().then(() => Notification.requestPermission()).then((result) => {
							notifyNotificationStateChanged();
							return onChange(result === "granted");
						}, () => {
							// A refused permission request is a denial by any
							// other name: keep the switch off instead of leaving
							// an unhandled rejection behind and a toggle that
							// claims an enable nothing will honour.
							notifyNotificationStateChanged();
							return onChange(false);
						});
					},
				}),
			]);
		}

		/** Re-ping interval choices, in minutes. */
		const RENOTIFY_INTERVALS = [1, 5, 15, 30];

		/**
		 * The interval actually in force, snapped to a value the control offers.
		 *
		 * The schema accepts any whole minute from 1 to 60, while the control
		 * offers four; a hand-edited `7` therefore has to be reconciled
		 * somewhere. It is reconciled HERE, once, and both the row and the
		 * reminder use this function — snapping only for display made the
		 * control say "5 min" while reminders fired every seven, which is the
		 * one outcome a settings row must never produce.
		 *
		 * @param value - the stored preference, possibly absent or out of range.
		 * @returns one of `RENOTIFY_INTERVALS`.
		 */
		const renotifyInterval = (value) => {
			const raw = Number.isFinite(value) ? value : 5;
			if (RENOTIFY_INTERVALS.includes(raw)) return raw;
			return RENOTIFY_INTERVALS.reduce((best, option) => (
				Math.abs(option - raw) < Math.abs(best - raw) ? option : best
			), RENOTIFY_INTERVALS[0]);
		};

		/**
		 * The repeat-reminder row: its toggle and, beside it, the interval
		 * SegmentedControl (disabled until the toggle is on).
		 *
		 * @param props - copy, the accepted toggle and interval, and the writers.
		 * @returns the row element tree.
		 */
		function RenotifyRow({ t, on, minutes, disabled, failed, onToggle, onInterval }) {
			const uid = useInstanceId();
			const uidPrefix = "dsh-notify-sounds-" + sanitizeId(uid);
			const descId = `${uidPrefix}-desc`;
			const hintId = `${uidPrefix}-hint`;
			const errorId = `${uidPrefix}-error`;
			const options = RENOTIFY_INTERVALS.map((value) => ({ value, label: t("renotify.minutes", { n: value }) }));
			const describedBy = [descId, isDesktopShell() ? undefined : hintId, failed ? errorId : undefined].filter(Boolean).join(" ");
			return h("div", { className: css.row }, [
				h("div", { key: "text" }, [
					h("div", { className: css.rowTitle, key: "title" }, t("renotify.title")),
					h("div", { className: css.rowDescription, key: "description", id: descId }, t("renotify.description")),
					// Only where it is true: the Desktop shell runs this timer
					// in a real window that is never throttled, so the caveat
					// would only confuse its users.
					isDesktopShell() ? null : h("div", { className: css.hint, key: "hint", id: hintId }, t("renotify.browserHint")),
					failed ? h("div", { className: css.error, role: "alert", key: "error", id: errorId }, t("saveFailed")) : null,
				]),
				h("div", { className: css.stackControl, key: "control" }, [
					h(Switch, { key: "switch", checked: on, disabled, label: t("renotify.title"), describedBy, onChange: onToggle }),
					h(SegmentedControl, {
						key: "interval",
						label: t("renotify.interval"),
						value: minutes,
						options,
						disabled: disabled || !on,
						describedBy,
						onChange: onInterval,
					}),
				]),
			]);
		}

		/**
		 * The taskbar-dot size row: a SegmentedControl with small / medium /
		 * large choices, disabled while the dot itself is off.
		 *
		 * @param props - copy, the accepted size, and the writer.
		 * @returns the row element tree.
		 */
		function TaskbarSizeRow({ t, value, disabled, failed, onChange }) {
			const uid = useInstanceId();
			const uidPrefix = "dsh-notify-sounds-" + sanitizeId(uid);
			const descId = `${uidPrefix}-desc`;
			const errorId = `${uidPrefix}-error`;
			const options = TASKBAR_BADGE_SIZES.map((size) => ({ value: size, label: t("taskbarBadgeSize." + size) }));
			return h("div", { className: css.row }, [
				h("div", { key: "text" }, [
					h("div", { className: css.rowTitle, key: "title" }, t("taskbarBadgeSize.title")),
					h("div", { className: css.rowDescription, key: "description", id: descId }, t("taskbarBadgeSize.description")),
					failed ? h("div", { className: css.error, role: "alert", key: "error", id: errorId }, t("saveFailed")) : null,
				]),
				h("div", { className: css.stackControl, key: "control" }, [
					h(SegmentedControl, {
						key: "size",
						label: t("taskbarBadgeSize.title"),
						value,
						options,
						disabled,
						describedBy: [descId, failed ? errorId : undefined].filter(Boolean).join(" "),
						onChange,
					}),
				]),
			]);
		}

		/**
		 * Commit one quiet-hours time input.
		 *
		 * A cleared field is the control being emptied, not a value the schema
		 * can accept (it wants "HH:MM"): the write would be refused for certain
		 * and report a confusing "save failed" on a row the user was only
		 * half-way through editing. Snap the DOM back to the accepted value
		 * instead — the input is controlled, but with no state change no
		 * re-render is coming to do it.
		 *
		 * @param input - the DOM input to read (and restore when empty).
		 * @param accepted - the currently accepted value.
		 * @param write - the writer for a usable value.
		 */
		function commitTimeOfDay(input, accepted, write) {
			const next = input.value;
			if (next === "") {
				input.value = accepted;
				return;
			}
			write(next);
		}

		/**
		 * The quiet-hours row: label/description on the left, and on the
		 * right its toggle and the start/end time inputs (disabled until
		 * the toggle is on).
		 *
		 * @param props - copy, the accepted toggle and range, and the writers.
		 * @returns the row element tree.
		 */
		function QuietHoursRow({ t, on, start, end, disabled, failed, onToggle, onStart, onEnd }) {
			const uid = useInstanceId();
			const uidPrefix = "dsh-notify-sounds-" + sanitizeId(uid);
			const descId = `${uidPrefix}-desc`;
			const errorId = `${uidPrefix}-error`;
			const describedBy = [descId, failed ? errorId : undefined].filter(Boolean).join(" ");
			return h("div", { className: css.row }, [
				h("div", { key: "text" }, [
					h("div", { className: css.rowTitle, key: "title" }, t("quiet.title")),
					h("div", { className: css.rowDescription, key: "description", id: descId }, t("quiet.description")),
					failed ? h("div", { className: css.error, role: "alert", key: "error", id: errorId }, t("saveFailed")) : null,
				]),
				h("div", { className: css.stackControl, key: "control" }, [
					h(Switch, { key: "switch", checked: on, disabled, label: t("quiet.title"), describedBy, onChange: onToggle }),
					h("div", { className: css.quietRange, key: "range" }, [
						h("input", {
							key: "start",
							id: `${uidPrefix}-start`,
							type: "time",
							value: start,
							disabled: disabled || !on,
							className: css.timeInput,
							"aria-label": t("quiet.start"),
							"aria-describedby": describedBy,
							onChange: (event) => {
								commitTimeOfDay(event.currentTarget, start, onStart);
							},
						}),
						h("span", { className: css.quietDash, key: "dash" }, "–"),
						h("input", {
							key: "end",
							id: `${uidPrefix}-end`,
							type: "time",
							value: end,
							disabled: disabled || !on,
							className: css.timeInput,
							"aria-label": t("quiet.end"),
							"aria-describedby": describedBy,
							onChange: (event) => {
								commitTimeOfDay(event.currentTarget, end, onEnd);
							},
						}),
					]),
				]),
			]);
		}

		/**
		 * What one failed check actually reported, in the row's own words.
		 *
		 * A route that answers with a non-2xx status, a request that never got
		 * an answer, and a Host that answered but reached no registry are three
		 * different failures; `update.failedDetail` covers all of them, so this
		 * names the one that happened.
		 *
		 * @param state - the row's own check state.
		 * @param payload - the Host's answer, when one came back.
		 * @returns the dictionary key and values, or undefined when there is nothing to add.
		 */
		/** Human wording for one registry's failure token, keeping unknown codes as-is. */
		function describeSourceError(error, t) {
			if (typeof error !== "string" || error === "") return t("update.sourceMalformed");
			if (error === "timed out") return t("update.sourceTimedOut");
			if (error === "no answer in time") return t("update.sourceTooSlow");
			if (error === "response too large") return t("update.sourceTooLarge");
			if (error === "no version in the answer" || error === "response has no body") return t("update.sourceMalformed");
			return error;
		}

		/** Collapse the browser's generic fetch rejection into a readable phrase. */
		function fetchFailureDetail(reason, t) {
			const text = String(reason ?? "");
			return /failed to fetch|networkerror|load failed|network request failed/iu.test(text.toLowerCase())
				? t("update.fetchFailed")
				: text;
		}

		function failureDetail(state, payload, t) {
			if (state.phase === "failed" && state.httpStatus !== undefined) return { key: "update.failedRoute", values: { status: state.httpStatus } };
			if (state.phase === "failed" && state.reason !== undefined) return { key: "update.failedNetwork", values: { detail: fetchFailureDetail(state.reason, t) } };
			if (payload?.ok === false && Array.isArray(payload.sources)) {
				const parts = payload.sources.map((source) => `${String(source.registry).replace(/^https:\/\//u, "")}: ${describeSourceError(source.error, t)}`);
				return { key: "update.failedSources", values: { detail: parts.join(" · ") } };
			}
			return undefined;
		}

		/**
		 * The update row: what this installation runs, what npm has, and one
		 * button to ask.
		 *
		 * The check is a read-only question to this plugin's own Host route.
		 * Installing is the package manager's job (since 1.8.0), so the row
		 * reports and points rather than acting; the route takes no input from
		 * here, and the Host answers from a cache, so opening the section
		 * costs no network at all.
		 *
		 * @param props - copy.
		 * @returns the row element tree.
		 */
		function UpdateRow({ t, autoCheck }) {
			const [state, setState] = useState({ phase: "idle" });
			const requestSeq = useRef(0);
			const checkingRef = useRef(false);
			const checkingSource = useRef(null);
			const alive = useRef(true);
			useEffect(() => {
				alive.current = true;
				return () => {
					alive.current = false;
					requestSeq.current += 1;
					checkingRef.current = false;
					checkingSource.current = null;
				};
			}, []);
			/** Start one request unless unmounted or already checking; returns its request id. */
			const startCheck = (force, source) => {
				if (!alive.current || checkingRef.current) return undefined;
				const seq = ++requestSeq.current;
				checkingRef.current = true;
				checkingSource.current = source;
				setState({ phase: "checking" });
				void (async () => {
					try {
						const response = await fetch(UPDATE_CHECK_PATH + (force ? "?force=1" : ""), { method: "GET" });
						if (seq !== requestSeq.current || !alive.current) return;
						if (!response.ok) {
							setState({ phase: "failed", httpStatus: response.status });
							return;
						}
						const payload = await response.json();
						if (seq !== requestSeq.current || !alive.current) return;
						setState({ phase: "done", payload });
					} catch (error) {
						if (seq !== requestSeq.current || !alive.current) return;
						setState({ phase: "failed", reason: String(error?.message ?? error) });
					} finally {
						if (seq === requestSeq.current) {
							checkingRef.current = false;
							checkingSource.current = null;
						}
					}
				})();
				return seq;
			};
			// A cached answer makes this free; only a cold Host reaches out.
			// `=== true` (not `!== false`), because during the loading frame
			// `undefined` must not be treated as permission to reach out.
			useEffect(() => {
				if (autoCheck !== true) return undefined;
				const seq = startCheck(false, "auto");
				// A preference change invalidates only the auto-check request it
				// started; a manual Check now stays in flight across the toggle.
				return () => {
					if (seq === undefined || requestSeq.current !== seq || checkingSource.current !== "auto") return;
					requestSeq.current += 1;
					checkingRef.current = false;
					checkingSource.current = null;
					setState((previous) => (previous.phase === "checking" ? { phase: "idle" } : previous));
				};
			}, [autoCheck]);
			const payload = state.payload;
			const latest = payload?.latest === undefined ? undefined : formatVersion(payload.latest);
			// A payload without a readable current version is NOT "up to date":
			// that would turn "I could not read it" into a claim, and hide the
			// one state where reinstalling is the actual fix.
			const currentKnown = payload !== undefined && typeof payload.current === "string" && payload.current !== "";
			// Only an answer that actually came back can report a failure. A
			// forced re-check must not keep showing the previous failure while
			// the new request is in the air.
			const failed = state.phase === "failed" || (state.phase === "done" && payload?.ok === false);
			let status;
			if (state.phase === "checking") status = t("update.checking");
			else if (failed) status = t("update.failed");
			else if (payload === undefined) status = t("update.idle");
			else if (!currentKnown) status = t("update.currentUnknown");
			else if (payload.updateAvailable === true) status = t("update.available", { version: latest });
			else status = t("update.uptodate");
			const detail = currentKnown && !failed
				? `${t("update.current")} ${formatVersion(payload.current)} · ${status}`
				: status;
			// The install belongs to the package manager now: each line below
			// spells out the one route that applies here, and every one of them
			// pins the version. A release younger than pnpm's
			// `minimumReleaseAge` window is otherwise resolved back to the
			// previous one — which is exactly what "I upgraded but the version
			// did not move" looks like from the outside.
			// Two different reasons to send someone to the package manager, and
			// both need the steps spelled out:
			//
			//   - a newer version exists (`updateAvailable`);
			//   - the install is not registered (`unregistered`) — the state a
			//     self-updated tree is in: the files say 1.8.6, the lockfile
			//     still records 1.7.0, and the next plugin operation would roll
			//     it back. This is the one prompt that makes an in-app update
			//     permanent, so it must not point at steps that are not shown.
			const installTarget = installTargetVersion(payload, currentKnown);
			const lines = [];
			if (failed) {
				// The Host's own `error` is one fixed English sentence; this
				// line says what it means, without claiming a cause it cannot
				// know (an offline machine and a mirror returning HTML look
				// identical from here).
				lines.push(h("div", { className: css.hint, key: "why" }, t("update.failedDetail")));
				const detail = failureDetail(state, payload, t);
				if (detail !== undefined) lines.push(h("div", { className: css.hint, key: "detail" }, t(detail.key, detail.values)));
			}
			if (payload?.unregistered === true) {
				lines.push(h("div", { className: css.hint, key: "unregistered" }, t("update.unregistered", {
					recorded: formatVersion(payload.recorded),
				})));
			}
			if (installTarget !== undefined && installTarget !== "") {
				const version = packageVersion(installTarget);
				let guidance;
				// 0.2.2 updates a third-party package from the plugin page
				// itself, so the uninstall-and-add steps are the long way round
				// there. Version-branch rather than time-branch: plenty of
				// installs stay on 0.2.1, where those steps are still the only
				// route.
				const inPlace = isDesktopShell() && atLeastVersion(desktopVersion(), "0.2.2");
				if (inPlace) {
					guidance = t("update.desktopGuidanceInPlace");
				} else if (isDesktopShell()) {
					guidance = t("update.desktopGuidance", { version });
				} else if (typeof payload.profile === "string" && payload.profile !== "") {
					guidance = t("update.webGuidance", { profile: payload.profile, version });
				} else {
					// No profile name is known, so the command must not invent
					// one: `--profile web` pointed at a profile that does not
					// exist and failed for a reason that had nothing to do with
					// the install.
					guidance = t("update.webGuidancePlain", { version });
				}
				lines.push(h("div", { className: css.hint, key: "howto" }, guidance));
				// Its own line: the steps above are what to do, this is why the
				// version cannot be dropped — and a parcel of text this long
				// reads as one dense block when it is glued onto the steps. The
				// in-place route types no version at all, so the note would only
				// puzzle.
				if (!inPlace) lines.push(h("div", { className: css.hint, key: "pinned" }, t("update.versionPinned")));
			}
			return h("div", { className: css.row }, [
				h("div", { key: "text" }, [
					h("div", { className: css.rowTitle, key: "title" }, t("update.title")),
					h("div", { className: css.rowDescription, key: "description" }, t("update.description")),
					h("div", { className: css.hint, key: "status", role: "status", "aria-live": "polite", "aria-atomic": "true" }, detail, ...lines),
				]),
				h("div", { className: css.stackControl, key: "control" }, [
					h(Button, {
						key: "check",
						variant: "outline",
						size: "sm",
						"aria-busy": state.phase === "checking" || undefined,
						"aria-disabled": state.phase === "checking" || undefined,
						onClick: () => {
							startCheck(true, "manual");
						},
					}, t("update.check")),
				]),
			]);
		}
		//#endregion

		//#region settings nav icon
		/**
		 * The section's nav glyph.
		 *
		 * 0.2.2 added `settings.section.icon`: one component per section id,
		 * rendered inside the nav cell and sized by the shell. That is the
		 * supported route (and the only one this release registers); 0.2.1 has
		 * no such slot and falls back to the shell's default settings gear.
		 *
		 * An older release also swapped that gear from the DOM with a
		 * MutationObserver on the body and the settings panel. Current plugin
		 * rules forbid writing DOM outside the component (and React-managed
		 * nodes are not stable to replace), so that fallback is gone.
		 */

		/**
		 * The section's glyph: the official `IconAlarmClockOutlineMedium`
		 * artwork copied path-for-path, with its 16-unit viewBox, 1.3 medium
		 * stroke, no extra linecap, and non-scaling strokes.
		 */
		const NAV_ICON_PATHS = [
			"M4.09372 11.9895L3.11865 14.0387",
			"M12.1392 11.9895L13.1143 14.0387",
			"M8.11646 4.78442V8.03442L10.6165 9.53442",
			"M8.11646 13.4094C11.154 13.4094 13.6165 10.947 13.6165 7.90942C13.6165 4.87186 11.154 2.40942 8.11646 2.40942C5.07889 2.40942 2.61646 4.87186 2.61646 7.90942C2.61646 10.947 5.07889 13.4094 8.11646 13.4094Z",
			"M1.75952 4.74323C2.30657 3.65639 3.12646 2.73047 4.12926 2.05542",
			"M14.3345 4.74323C13.7874 3.65639 12.9675 2.73047 11.9647 2.05542",
		];

		/**
		 * The section's nav glyph as a component.
		 *
		 * @param props - `size` in pixels and whether the section is `active`.
		 * @returns the glyph.
		 */
		function NotifySoundsNavIcon({ size = 16 }) {
			return h("svg", {
				width: size,
				height: size,
				viewBox: "0 0 16 16",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.3,
				"aria-hidden": true,
			}, NAV_ICON_PATHS.map((d) => h("path", { key: d, d, vectorEffect: "non-scaling-stroke" })));
		}
		//#endregion

		//#region plugin
		/** Settings namespace this package's Host entry serves. */
		const SETTINGS_NAMESPACE = "notify-sounds";

		/** Default loudness when no accepted value has arrived yet (new-scale default). */
		const DEFAULT_VOLUME = 30;

		/** Minimum spacing between two sounds of the same trigger, in ms. */
		const RETRIGGER_COOLDOWN_MS = 2000;

		/** How often the repeat reminder checks for unanswered decisions. */
		const RENOTIFY_CHECK_MS = 15000;

		/** Required services: the status facts, the session list (for classification), the settings forms, the slot registry, and copy. */
		const inject = ["uiSession", "sessions", "configForms", "slots", "locale"];

		/**
		 * Install the dictionaries, the session-status sound triggers, and the
		 * Settings section.
		 *
		 * @param ctx - the Client root context.
		 */
		function apply(ctx) {
			// Styles are owned by the renderer through the registration's `meta`
			// stylesheet descriptors (see the top of this file).
			// One page per browser profile speaks (see createAlertLeader): a
			// sound and a toast belong to the machine, and a second tab of the
			// same GUI must not raise them a second time.
			let onAlertLeaderChange = () => {};
			const alertLeader = createAlertLeader(() => onAlertLeaderChange());
			ctx.effect(() => alertLeader.dispose, "notify-sounds: alert leader");
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), "notify-sounds: dictionaries");
			const t = ctx.locale.bind(NS);
			// The platform's own resolver for package text, which may be a plain
			// string or a `{ en, zh }` map. Interaction reasons are package text
			// owned by other packages, so they need this rather than our `t`.
			const resolvePackageText = (value) => {
				try {
					return ctx.locale.resolveText(value);
				} catch {
					return value;
				}
			};

			// The audio engine is page-scoped state; releasing it on teardown
			// (fiber restart or a hot-replaced bundle) closes the AudioContext
			// instead of stranding one audio thread per reload.
			ctx.effect(() => releaseAudioEngine, "notify-sounds: audio engine");

			const form = ctx.configForms.get(SETTINGS_NAMESPACE);

			/** The preset a trigger falls back to when its own sound cannot be played. */
			const fallbackPreset = (kind) => (kind === "completion" ? "ding" : kind === "question" ? "chime" : "bell");

			/** The stored file behind one of the user's sounds, or empty. */
			const soundFileOf = (value, id) => {
				if (!CUSTOM_SLOTS.includes(id)) return "";
				const raw = value?.[`${id}File`];
				return typeof raw === "string" ? raw : "";
			};

			/** The display name behind one of the user's sounds, or empty. */
			const soundNameOf = (value, id) => {
				if (!CUSTOM_SLOTS.includes(id)) return "";
				const raw = value?.[`${id}Name`];
				return typeof raw === "string" ? raw : "";
			};


			/**
			 * Play one trigger's alert: the user's own sound when it picked one,
			 * otherwise a preset.
			 *
			 * A picker pointing at a slot whose sound was deleted falls back to
			 * the trigger's default preset — deleting a recording must never
			 * silence an alert.
			 *
			 * @param kind - `decision`, `question` or `completion`.
			 * @param value - the config snapshot.
			 * @param volume - loudness in percent.
			 */
			const playAlert = (kind, value, volume) => {
				const fallback = fallbackPreset(kind);
				const id = typeof value?.[`${kind}Sound`] === "string" ? value[`${kind}Sound`] : fallback;
				if (id === "custom") {
					// 1.9.0's per-trigger reference, still reachable if the
					// migration could not run. Its file lives in the old field,
					// and its payload may still be the pre-1.9.0 inline base64.
					const suffix = kind.charAt(0).toUpperCase() + kind.slice(1);
					const file = typeof value?.[`custom${suffix}File`] === "string" ? value[`custom${suffix}File`] : "";
					const legacy = typeof value?.customSound === "string" ? value.customSound : "";
					if (file === "" && legacy === "") {
						playSound(fallback, volume);
						return;
					}
					const engine = audioEngine();
					if (engine === undefined) return;
					// Real alerts carry no preview token: a preview click must
					// never cancel an alert whose decode is still in flight.
					whenRunning(engine, () => {
						void playCustomSound(engine, file, legacy, volume, fallback);
					});
					return;
				}
				if (CUSTOM_SLOTS.includes(id)) {
					const file = soundFileOf(value, id);
					if (file === "") {
						playSound(fallback, volume);
						return;
					}
					const engine = audioEngine();
					if (engine === undefined) return;
					whenRunning(engine, () => {
						void playCustomSound(engine, file, "", volume, fallback);
					});
					return;
				}
				playSound(id, volume);
			};

			/**
			 * Preview one of the user's sounds.
			 *
			 * @param id - a slot id.
			 * @param volume - loudness in percent.
			 */
			const previewSound = (id, volume) => {
				stopPreview();
				const engine = audioEngine();
				if (engine === undefined) return;
				const value = form.getSnapshot()?.value;
				const token = previewToken;
				whenRunning(engine, () => {
					void playCustomSound(engine, soundFileOf(value, id), "", volume, fallbackPreset("decision"), token);
				}, { preview: true, token });
			};

			/**
			 * Preview the legacy per-trigger/inline custom sound, matching what
			 * playback would play for that trigger.
			 *
			 * @param kind - `decision`, `question` or `completion`.
			 * @param volume - loudness in percent.
			 */
			const previewLegacy = (kind, volume) => {
				stopPreview();
				const engine = audioEngine();
				if (engine === undefined) return;
				const value = form.getSnapshot()?.value;
				const suffix = slotSuffix(kind);
				const file = typeof value?.[`custom${suffix}File`] === "string" ? value[`custom${suffix}File`] : "";
				const legacy = typeof value?.customSound === "string" ? value.customSound : "";
				const token = previewToken;
				whenRunning(engine, () => {
					void playCustomSound(engine, file, legacy, volume, fallbackPreset(kind), token);
				}, { preview: true, token });
			};

			/**
			 * Write one field and refuse to pretend it worked.
			 *
			 * `form.set` resolves `false` when the Host declines a write — an
			 * unknown field, a value the schema rejects, a busy document. Every
			 * migration step below decides what to clear NEXT based on what was
			 * stored, so a silently-refused write would clear the old copy and
			 * lose the sound.
			 *
			 * @param field - the config field.
			 * @param value - the value to store.
			 */
			const persist = async (field, value) => {
				const accepted = await form.set(field, value);
				if (accepted !== true) throw new Error(`refused: ${field}`);
			};

			/**
			 * Submit several field writes as one atomic Host mutation when the
			 * Client supports `form.mutate` (DSH 0.4). Older shells return
			 * undefined so the caller can fall back to ordered single writes.
			 *
			 * @param pairs - `[field, value]` pairs.
			 * @returns `true` when the mutation was accepted, or undefined
			 *   when this Client has no `mutate` method.
			 */
			const mutateFields = async (pairs) => {
				if (typeof form.mutate !== "function") return undefined;
				const accepted = await form.mutate(pairs.map(([field, value]) => ({ op: "set", path: [field], value })));
				if (accepted !== true) throw new Error("mutation refused");
				return true;
			};

			/** Set when this activation is disposed; async work must stop touching config/fetch. */
			let activationCancelled = false;

			/** Store one uploaded sound and answer the name the config should keep. */
			const storeSound = async (bytes) => {
				const response = await fetch(SOUND_ROUTE, { method: "POST", body: bytes });
				if (!response.ok) {
					let code;
					try {
						code = (await response.json())?.error;
					} catch {}
					const error = new Error(`sound upload ${response.status}`);
					if (typeof code === "string") error.code = code;
					throw error;
				}
				const payload = await response.json();
				const file = typeof payload?.file === "string" ? payload.file : "";
				if (file === "") throw new Error("sound upload returned no file");
				return file;
			};

			/**
			 * Add one of the user's sounds to the first empty slot.
			 *
			 * @param bytes - the chosen audio.
			 * @param name - the name it should be listed under.
			 * @returns the slot it landed in.
			 */
			const addSound = async (bytes, name) => {
				const startedCancelled = activationCancelled;
				const disposedDuring = () => activationCancelled && !startedCancelled;
				const before = form.getSnapshot()?.value;
				if (!CUSTOM_SLOTS.some((candidate) => soundFileOf(before, candidate) === "")) throw new Error("sound library is full");
				const file = await storeSound(bytes);
				let cleanupFile = false;
				try {
					// Re-read after the upload: a concurrent add (another window,
					// or the Plugins tab beside Settings) may have taken the slot
					// that looked empty before the bytes went out.
					const value = form.getSnapshot()?.value;
					const slot = CUSTOM_SLOTS.find((candidate) => soundFileOf(value, candidate) === "");
					if (slot === undefined) {
						cleanupFile = true;
						throw new Error("sound library is full");
					}
					if (disposedDuring()) {
						cleanupFile = true;
						throw new Error("disposed");
					}
					try {
						const atomic = await mutateFields([[`${slot}File`, file], [`${slot}Name`, name]]);
						if (atomic === true) return slot;
					} catch (error) {
						// An explicit refusal means the Host kept the old config, so
						// the uploaded file is not referenced anywhere. A transport
						// failure is unknown: keep the file rather than risk deleting
						// bytes the Host may have accepted.
						if (error?.message === "mutation refused") cleanupFile = true;
						throw error;
					}
					// Older Clients without form.mutate: ordered writes with a
					// verified rollback before the uploaded file is deleted.
					let wroteFile = false;
					try {
						await persist(`${slot}File`, file);
						wroteFile = true;
						await persist(`${slot}Name`, name);
						return slot;
					} catch (error) {
						if (!wroteFile) {
							cleanupFile = true;
							throw error;
						}
						let cleared = false;
						try {
							cleared = (await form.set(`${slot}File`, "")) === true;
						} catch {}
						cleanupFile = cleared;
						throw error;
					}
				} finally {
					if (cleanupFile) await forgetSound(file, "");
				}
			};


			/**
			 * Remove one of the user's sounds: clear its slot, move every trigger
			 * that used it back to its preset, and delete the file once nothing
			 * references it.
			 *
			 * @param slot - the slot to clear.
			 */
			const removeSound = async (slot) => {
				const value = form.getSnapshot()?.value;
				const file = soundFileOf(value, slot);
				const oldName = typeof value?.[`${slot}Name`] === "string" ? value[`${slot}Name`] : "";
				const entries = [
					[`${slot}File`, ""],
					[`${slot}Name`, ""],
					...["decision", "question", "completion"]
						.filter((kind) => value?.[`${kind}Sound`] === slot)
						.map((kind) => [`${kind}Sound`, fallbackPreset(kind)]),
				];
				const atomic = await mutateFields(entries);
				if (atomic !== true) {
					// Ordered fallback for older Clients without mutate: roll back
					// every applied field if a later step is refused.
					const previous = new Map([
						[`${slot}File`, file],
						[`${slot}Name`, oldName],
						...["decision", "question", "completion"].map((kind) => [
							`${kind}Sound`,
							typeof value?.[`${kind}Sound`] === "string" ? value[`${kind}Sound`] : fallbackPreset(kind),
						]),
					]);
					const applied = [];
					try {
						for (const [field, next] of entries) {
							await persist(field, next);
							applied.push(field);
						}
					} catch (error) {
						for (const field of applied.reverse()) {
							try {
								await form.set(field, previous.get(field) ?? "");
							} catch {}
						}
						throw error;
					}
				}
				if (file !== "") void forgetSound(file, slot);
			};

			/**
			 * Delete one stored file, unless another slot still points at it.
			 *
			 * The same audio added twice is ONE file (the name is its digest),
			 * so a naive delete on the first removal would break the second slot.
			 *
			 * @param file - the stored name.
			 * @param exceptSlot - the slot already cleared, ignored in the check.
			 */
			const forgetSound = async (file, exceptSlot) => {
				const value = form.getSnapshot()?.value;
				const stillUsed = CUSTOM_SLOTS.some((slot) => slot !== exceptSlot && soundFileOf(value, slot) === file);
				if (stillUsed) return;
				soundCache.delete(file);
				try {
					await fetch(`${SOUND_ROUTE}?file=${encodeURIComponent(file)}`, { method: "DELETE" });
				} catch {
					// A file left behind is small and invisible; a failed cleanup
					// must not surface as an error on the row.
				}
			};

			/**
			 * Re-scale the stored volume once, for the release that changed what
			 * the number means.
			 *
			 * 1.9.1 made every preset about 10 dB louder at the same setting. A
			 * user who left the slider at 60 would hear a jump they never asked
			 * for, so the stored value is halved: at half the number the new
			 * scale lands about 3.5 dB above where they were — noticeable, not
			 * startling — and the range above it is free for anyone who wants
			 * the new headroom.
			 *
			 * The marker is written BEFORE the volume, deliberately. If the
			 * second write is refused the user keeps their old (loud) setting
			 * and can turn it down; the reverse order would halve the number
			 * again on the next launch.
			 */
			let volumeMigrating = false;
			const migrateVolume = async () => {
				if (volumeMigrating || activationCancelled) return;
				const snapshot = form.getSnapshot();
				if (snapshot?.writable === false) return;
				const value = snapshot?.value;
				if (value === undefined || value === null) return;
				if (value.volumeRev === 1) return;
				volumeMigrating = true;
				const current = Number.isFinite(value?.volume) ? value.volume : DEFAULT_VOLUME;
				// A fresh profile carries the new-scale default (30) and no user
				// override for volume; it only needs the marker. A legacy profile
				// with an explicit volume is rescaled so the new scale feels close
				// to the old one, never multiplying zero/low values back to life.
				const user = snapshot?.user;
				const overridden = user !== null && typeof user === "object" && !Array.isArray(user)
					&& Object.prototype.hasOwnProperty.call(user, "volume");
				const freshDefault = current === DEFAULT_VOLUME && !overridden;
				const scaled = freshDefault || current <= 0
					? current
					: Math.min(current, Math.max(5, Math.min(100, Math.round(current / 2))));
				try {
					if (activationCancelled) return;
					if (scaled === current) {
						const atomic = await mutateFields([["volumeRev", 1]]);
						if (atomic === true) return;
					} else {
						// Marker and value must land together: a marker without the
						// scaled value would make every later launch skip migration.
						const atomic = await mutateFields([["volumeRev", 1], ["volume", scaled]]);
						if (atomic === true) return;
					}
					const marked = await form.set("volumeRev", 1);
					if (marked !== true) return;
					if (scaled === current) return;
					let scaledOk = false;
					try {
						scaledOk = (await form.set("volume", scaled)) === true;
					} catch {}
					// Even after disposal, finish the pair (or roll the marker back)
					// so the profile is never left half-migrated.
					if (!scaledOk) {
						try {
							await form.set("volumeRev", value.volumeRev === undefined ? 0 : value.volumeRev);
						} catch {}
					}
				} catch {
					// A refused atomic mutation changed nothing; next launch retries.
				} finally {
					volumeMigrating = false;
				}
			};

			/**
			 * Bring sounds from an older release into the library.
			 *
			 * Two sources have to survive this:
			 *
			 *   - the pre-1.9.0 inline payload, which is the only copy of the
			 *     sound such an install has;
			 *   - 1.9.0's per-trigger file, written by the release this one
			 *     replaces.
			 *
			 * Both are moved only after the store accepted the bytes, and the
			 * old fields are cleared only after the new ones landed. A failure
			 * leaves everything as it was; playback keeps working from the old
			 * fields.
			 */
			const migrateSounds = async () => {
				if (activationCancelled) return;
				const value = form.getSnapshot()?.value;
				if (value === undefined || value === null) return;

				// The library is authoritative once it has anything in it: a
				// later run must not duplicate what an earlier one wrote.
				const library = CUSTOM_SLOTS.map((slot) => ({ slot, file: soundFileOf(value, slot), name: soundNameOf(value, slot) }));
				const freeSlot = () => library.find((entry) => entry.file === "");

				const adopt = async (file, name) => {
					if (activationCancelled) return undefined;
					const existing = library.find((entry) => entry.file === file);
					if (existing !== undefined) {
						// A previous run may have written only the file field (old
						// sequential fallback or crash). Finish the missing name so
						// the clip does not stay stuck with a generated label.
						if (existing.name === "" && name !== "") {
							try {
								await persist(`${existing.slot}Name`, name);
								existing.name = name;
							} catch {
								// Keep the legacy name field: clearing it now would
								// lose the only copy of the user's chosen name.
								return undefined;
							}
						}
						return existing.slot;
					}
					const slot = freeSlot();
					if (slot === undefined) return undefined;
					let fileWritten = false;
					try {
						if (activationCancelled) return undefined;
						const atomic = await mutateFields([[`${slot.slot}File`, file], [`${slot.slot}Name`, name]]);
						if (atomic !== true) {
							await persist(`${slot.slot}File`, file);
							fileWritten = true;
							await persist(`${slot.slot}Name`, name);
						}
					} catch {
						// A half-written slot is worse than no slot: clear the
						// file field when the name write was refused.
						if (fileWritten) {
							try {
								await form.set(`${slot.slot}File`, "");
							} catch {}
						}
						return undefined;
					}
					slot.file = file;
					slot.name = name;
					return slot.slot;
				};

				// 1.9.0 per-trigger references. One trigger failing must not
				// abandon the other two, and must not escape as an unhandled
				// rejection: the effect that calls this is fire-and-forget.
				for (const [kind, suffix] of [["decision", "Decision"], ["question", "Question"], ["completion", "Completion"]]) {
					if (activationCancelled) return;
					try {
						const file = value?.[`custom${suffix}File`];
						if (typeof file !== "string" || file === "") continue;
						const slot = await adopt(file, typeof value?.[`custom${suffix}Name`] === "string" ? value[`custom${suffix}Name`] : "");
						if (activationCancelled) return;
						if (slot === undefined) continue;
						if (value?.[`${kind}Sound`] === "custom") {
							if (activationCancelled) return;
							await persist(`${kind}Sound`, slot);
						}
						if (activationCancelled) return;
						await persist(`custom${suffix}File`, "");
						if (activationCancelled) return;
						await persist(`custom${suffix}Name`, "");
					} catch {
						// This trigger keeps its old reference; the next launch
						// tries again.
					}
				}

				// The pre-1.9.0 inline payload.
				if (activationCancelled) return;
				const legacy = typeof value?.customSound === "string" ? value.customSound : "";
				if (legacy === "") return;
				const bytes = base64ToBytes(legacy);
				if (bytes === undefined) return;
				try {
					if (activationCancelled) return;
					const file = await storeSound(bytes);
					if (activationCancelled) {
						await forgetSound(file, "");
						return;
					}
					const slot = await adopt(file, typeof value?.customSoundName === "string" ? value.customSoundName : "");
					if (slot === undefined) {
						// The upload landed but no slot accepted it; delete it
						// instead of leaving an orphan file behind.
						await forgetSound(file, "");
						return;
					}
					if (activationCancelled) return;
					for (const kind of ["decision", "question", "completion"]) {
						if (value?.[`${kind}Sound`] === "custom") {
							if (activationCancelled) return;
							await persist(`${kind}Sound`, slot);
						}
					}
					if (activationCancelled) return;
					await persist("customSound", "");
					if (activationCancelled) return;
					await persist("customSoundName", "");
				} catch {
					// Keep the payload; the next launch tries again.
				}
			};

			ctx.effect(() => {
				let running = false;
				const attempt = () => {
					if (activationCancelled) return;
					const snapshot = form.getSnapshot();
					// A read-only profile cannot be migrated: skip attempts so
					// legacy fields and markers stay untouched until writable.
					if (snapshot?.writable === false) return;
					const current = snapshot?.value;
					if (current === undefined || current === null) return;
					if (current.volumeRev !== 1) void migrateVolume();
					if (running) return;
					const value = current;
					const hasInline = typeof value.customSound === "string" && value.customSound !== "";
					const hasPerTrigger = ["Decision", "Question", "Completion"].some((suffix) => typeof value[`custom${suffix}File`] === "string" && value[`custom${suffix}File`] !== "");
					if (!hasInline && !hasPerTrigger) return;
					running = true;
					void migrateSounds()
						.catch(() => {})
						.finally(() => {
							running = false;
						});
				};
				const unsubscribe = form.subscribe(attempt);
				attempt();
				return () => {
					activationCancelled = true;
					if (typeof unsubscribe === "function") unsubscribe();
				};
			}, "notify-sounds: legacy sound migration");

			/**
			 * Last playback time per trigger and session, for the retrigger
			 * cooldown.
			 *
			 * Keyed per session as well as per kind: two conversations asking
			 * for a decision within the same two seconds are two events worth
			 * hearing, and one shared per-kind clock silenced the second one —
			 * edge-fired triggers are lost, not delayed. Bounded, because a
			 * long-lived page would otherwise keep one entry per session it
			 * has ever seen; a clear can only ever widen the window by one
			 * cooldown for a few keys.
			 */
			const cooldown = new Map();

			/**
			 * One snapshot of the session list rows, or `undefined` when this
			 * runtime exposes none.
			 *
			 * The status facts carry no classification at all — an entry is
			 * only `{ running, pendingInteraction, completionUnread }` — so
			 * "is this a conversation the agent spawned?" has to come from the
			 * session list, whose rows carry the same `origin`/`parentId` the
			 * sidebar uses to keep sub-agents out of the ordinary list.
			 *
			 * Callers read ONCE per pass and hand the result down: the previous
			 * shape called this per session inside the loops below, so a status
			 * update covering ten sessions took ten snapshots, and the pass
			 * scope was implied by "the same millisecond" rather than stated.
			 *
			 * @returns the `byId` row map, or undefined when unavailable.
			 */
			const readSessionRows = () => {
				try {
					return ctx.sessions?.list?.getSnapshot?.()?.byId
						?? ctx.uiSession?.sessions?.list?.getSnapshot?.()?.byId;
				} catch {
					return undefined;
				}
			};

			/**
			 * Whether one session is a conversation the AGENT spawned — a
			 * sub-agent, a teammate — rather than one of the user's own.
			 *
			 * @param sessionId - the session to classify.
			 * @param rows - the pass's session rows, when the runtime has them.
			 * @returns whether it is a spawned child session.
			 */
			const isSubagentSession = (sessionId, rows) => {
				const row = rows?.[sessionId];
				// Deliberately ONLY `origin`, the same test the sidebar and the
				// sub-agent UI use. `parentId` alone is not enough: a forked
				// conversation carries one too and is still the user's own.
				return row?.origin === "subagent";
			};

			/**
			 * Whether a session's events reach the user at all.
			 *
			 * With `subagentAlerts` off — the default — a spawned session is
			 * invisible to this package: no sound, no system notification, no
			 * title mark, no repeat reminder. The point of the plugin is the
			 * user's own conversation, and a background sub-agent finishing is
			 * not something they want a chime for.
			 *
			 * @param sessionId - the session to test.
			 * @param rows - the pass's session rows, when the runtime has them.
			 * @returns whether its events should alert.
			 */
			const isNotifiable = (sessionId, rows) => {
				const value = form.getSnapshot().value;
				if (value?.subagentAlerts === true) return true;
				return !isSubagentSession(sessionId, rows);
			};

			//#region Windows taskbar badge
			/**
			 * Unread alerts accumulated while this page was away.
			 *
			 * Every page keeps its own count (like its own title mark) so a
			 * leader handoff still has the right number; only the elected
			 * leader publishes it to the Host.
			 */
			let taskbarUnread = 0;
			let taskbarDisposed = false;
			/** Key of the last payload the Host actually confirmed with a 2xx answer. */
			let taskbarLastConfirmedKey;
			let taskbarInFlight = false;
			let taskbarInFlightKey;
			let taskbarQueuedPayload;
			/** Last failed key and consecutive failure count, to bound permanent-503 retries. */
			let taskbarFailureKey;
			let taskbarFailureCount = 0;
			const TASKBAR_RETRY_LIMIT = 5;
			const TASKBAR_CLEAR_PAYLOAD = { shown: false, count: 0, showCount: false, size: "medium", description: "" };

			/** Record a failed delivery for one payload key. */
			const recordTaskbarFailure = (key) => {
				if (taskbarFailureKey === key) taskbarFailureCount += 1;
				else {
					taskbarFailureKey = key;
					taskbarFailureCount = 1;
				}
			};

			/** Send one payload over the taskbar route, coalescing bursts to the newest state. */
			const dispatchTaskbarPayload = (payload, key) => {
				taskbarInFlight = true;
				taskbarInFlightKey = key;
				let request;
				try {
					request = fetch(TASKBAR_PATH, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify(payload),
					});
				} catch {
					request = undefined;
				}
				Promise.resolve(request)
					.then((response) => {
						if (response !== null && typeof response === "object" && response.ok === true) {
							taskbarLastConfirmedKey = key;
							taskbarFailureKey = undefined;
							taskbarFailureCount = 0;
						} else {
							recordTaskbarFailure(key);
						}
					}, () => {
						recordTaskbarFailure(key);
					})
					.finally(() => {
						taskbarInFlight = false;
						taskbarInFlightKey = undefined;
						if (taskbarDisposed || taskbarQueuedPayload === undefined) return;
						const next = taskbarQueuedPayload;
						taskbarQueuedPayload = undefined;
						const nextKey = JSON.stringify(next);
						// The in-flight answer may have already confirmed this
						// queued state (a quick state flip and back); skip a
						// redundant resend, otherwise dispatch the newest state.
						if (nextKey === taskbarLastConfirmedKey) return;
						dispatchTaskbarPayload(next, nextKey);
					});
			};

			/** Publish one payload when it differs from the confirmed state (or when forced). */
			const sendTaskbarPayload = (payload, force = false) => {
				if (taskbarDisposed || !taskbarBadgeSupported() || !alertLeader.isLeader()) return;
				const key = JSON.stringify(payload);
				if (!force) {
					// A payload already confirmed and not superseded by an
					// in-flight/queued state needs no resend.
					if (key === taskbarLastConfirmedKey && !taskbarInFlight && taskbarQueuedPayload === undefined) return;
					if (taskbarInFlightKey === key && taskbarQueuedPayload === undefined) return;
					if (taskbarQueuedPayload !== undefined && JSON.stringify(taskbarQueuedPayload) === key) return;
					// Retry transient failures on timer/state syncs, but stop
					// hammering a permanently unavailable Host with the same
					// payload after a few consecutive failures. A changed state
					// (or a forced leader/locale sync) starts a fresh attempt.
					if (key === taskbarFailureKey && taskbarFailureCount >= TASKBAR_RETRY_LIMIT) return;
				}
				if (taskbarInFlight) {
					taskbarQueuedPayload = payload;
					return;
				}
				dispatchTaskbarPayload(payload, key);
			};

			/**
			 * Publish the current taskbar badge state.
			 *
			 * Only the leader sends. The count stays in memory until the user
			 * returns, or the feature/master switch is turned off; quiet hours
			 * hide the dot without discarding the pending count, so it comes
			 * back when the quiet window ends.
			 */
			const syncTaskbarBadge = (force = false) => {
				if (taskbarDisposed || !taskbarBadgeSupported() || !alertLeader.isLeader()) return;
				const value = form.getSnapshot().value;
				const quiet = value?.quietHours === true && inQuietHours(new Date(), value?.quietStart, value?.quietEnd);
				const active = value?.enabled !== false && value?.taskbarBadge === true && !quiet && taskbarUnread > 0;
				if (!active) {
					sendTaskbarPayload(TASKBAR_CLEAR_PAYLOAD, force);
					return;
				}
				const count = Math.min(9999, Math.max(1, Math.floor(taskbarUnread)));
				const showCount = value?.taskbarBadgeShowCount === true;
				const label = count > 9 ? "9+" : String(count);
				sendTaskbarPayload({
					shown: true,
					count,
					showCount,
					size: taskbarBadgeSize(value?.taskbarBadgeSize),
					description: showCount ? t("taskbarBadge.countDescription", { count: label }) : t("taskbarBadge.dotDescription"),
				}, force);
			};
			onAlertLeaderChange = () => {
				syncTaskbarBadge(true);
			};
			//#endregion

			/**
			 * Fire one trigger under the live preference values: the sound,
			 * plus the optional system notification while the page is hidden.
			 *
			 * @param kind - `decision`, `question`, or `completion`.
			 * @param interaction - the pending interaction, for the
			 *   notification body.
			 * @param sessionId - the session the trigger belongs to. The
			 *   retrigger cooldown is keyed per session, so one
			 *   conversation's alert does not consume another's.
			 * @param options - `reminder` marks a repeat ping, which keeps its
			 *   own cadence and must not consume the retrigger cooldown: doing
			 *   so opened a two-second window in which a genuinely new decision
			 *   went silent (measured), for every pending decision, every
			 *   interval.
			 * @returns whether the trigger actually fired, so a suppressed
			 *   reminder is not recorded as sent.
			 */
			const notify = (kind, interaction, sessionId, options = {}) => {
				const value = form.getSnapshot().value;
				if (value?.enabled === false) return false;
				if (value?.quietHours === true && inQuietHours(new Date(), value?.quietStart, value?.quietEnd)) return false;
				// "Only when away" means exactly what the row says and what the
				// system notification below already uses: the page is hidden OR
				// the window has lost focus. A bare `visibilityState` check left
				// out the window sitting in plain sight while the user types in
				// another app — the case issue #5 calls "only fires once DSH is
				// in the background".
				if (value?.onlyWhenHidden === true && !pageIsAway()) return false;
				const reminder = options.reminder === true;
				const now = Date.now();
				// `Date.now()` is not monotonic: a clock correction backwards
				// would otherwise make this difference negative and mute every
				// trigger for the length of the jump.
				const last = cooldown.get(`${kind}:${sessionId}`) ?? 0;
				const elapsed = now - last;
				if (!reminder && elapsed >= 0 && elapsed < RETRIGGER_COOLDOWN_MS) return false;
				// A reminder keeps its own cadence and must not claim the
				// cooldown: writing it would silence a genuinely new decision
				// from the same session for the next two seconds, and because
				// triggers are edge-fired that alert is lost rather than
				// delayed.
				if (!reminder) {
					// Evict the oldest entry rather than clearing the whole
					// table: one session hitting the cap must not silence
					// every other session's cooldown.
					//
					// LRU, not FIFO: `Map.set` on a key that is already there
					// updates the value and KEEPS the original position, so
					// plain eviction would throw away whichever entry is
					// touched most often — precisely the session whose
					// two-second dedupe is doing work. Deleting first moves it
					// to the back on re-insertion.
					const key = `${kind}:${sessionId}`;
					if (cooldown.has(key)) cooldown.delete(key);
					else if (cooldown.size >= 96) cooldown.delete(cooldown.keys().next().value);
					cooldown.set(key, now);
				}
				// The unread count is page-local bookkeeping, so every page
				// increments it even though only the leader rings or sends the
				// badge update. A leadership handoff therefore keeps the count.
				if (!reminder && value?.taskbarBadge === true && taskbarBadgeSupported() && !pageIsWatched()) {
					taskbarUnread = Math.min(9999, taskbarUnread + 1);
					syncTaskbarBadge();
				}
				// The elected page is the only one that makes a noise or raises
				// a notification; every page still keeps its own title mark,
				// because a title belongs to its own window.
				if (!alertLeader.isLeader()) return false;
				const volume = Number.isFinite(value?.volume) ? value.volume : DEFAULT_VOLUME;
				// One entry point for "which sound": the trigger's own file,
				// the legacy inline payload, or the preset its picker names.
				playAlert(kind, value, volume);
				if (value?.systemNotify === true && pageIsAway()) {
					// The name the user knows this conversation by, when the
					// runtime exposes one. Naming it only helps if the toast
					// still says what happened, so for a decision the event
					// moves into the body instead of being dropped.
					const conversation = conversationTitle(sessionId, readSessionRows());
					const eventTitle = t(kind === "completion" ? "notify.completion.title" : "notify.decision.title");
					const title = conversation !== "" ? conversation : eventTitle;
					if (kind === "completion") {
						showSystemNotification(title, t("notify.completion.body"), "dsh-notify-sounds:completion");
					} else {
						const detail = interactionSummary(interaction, resolvePackageText) ?? t("notify.decision.body");
						const body = conversation !== "" ? t("notify.decision.event", { detail }) : detail;
						showSystemNotification(title, body, "dsh-notify-sounds:decision");
					}
				}
				return true;
			};

			// The sound triggers: diff consecutive sessionStatus snapshots the
			// way the shipped status dots derive their facts. The first read
			// only establishes the baseline, so a page that opens over an
			// already-running session stays silent until a real transition.
			// The same read maintains the pending-decision tracker that feeds
			// the repeat reminder and the title-bar flash.
			/**
			 * Wire the watcher to one status table.
			 *
			 * Where that table lives moved between shell lines: up to 0.2.2 it
			 * is a plain member of `uiSession`, while 0.2.3 registers it as the
			 * `uiSession.sessionStatus` service (renamed to
			 * `uiSession:sessionStatus` in 0.4, with `ctx.uiSession.sessionStatus`
			 * still the property read). The caller resolves the source;
			 * everything below is identical either way.
			 *
			 * @param source - the status table to follow.
			 * @returns the disposer.
			 */
			const attachStatus = (source) => {
				let previous;
				/** Unanswered decisions: sessionId → { interaction, kind, since, lastPing, seen }. */
				const pending = new Map();
				/**
				 * Whether a task finished while the page was hidden and has
				 * not been seen since.
				 *
				 * The "done" title mark is unread NEWS, not a standing
				 * "idle + hidden" fact: derived state would re-mark the title
				 * on every later switch-away for a finish the user already
				 * knows about. Like a pending decision, a finish is news only
				 * until the user has been back at the page once.
				 */
				const unreadCompletions = new Set();
				/** Whether the title-bar flash should show right now. */
				const titleFlashActive = () => {
					const value = form.getSnapshot().value;
					// The master switch stops every alert, and this is one: the
					// row's own copy says so, so the flash honours it too.
					//
					// Kept on `visibilityState`, not `pageIsAway()`: the mark is
					// written into the window title, which is only out of sight
					// while the window itself is hidden. An unfocused window
					// already shows that title on screen, and its row's copy
					// still says "while the page is hidden".
					return value?.enabled !== false
						&& value?.titleFlash === true
						&& !(value?.quietHours === true && inQuietHours(new Date(), value?.quietStart, value?.quietEnd))
						&& typeof document !== "undefined"
						&& document.visibilityState !== "visible";
				};
				/** Whether quiet hours are in effect at this moment. */
				const quietNow = () => {
					const value = form.getSnapshot().value;
					return value?.quietHours === true && inQuietHours(new Date(), value?.quietStart, value?.quietEnd);
				};
				/** Whether any session is currently running. */
				const anyRunning = (rows) => {
					for (const [sessionId, status] of source.getSnapshot()) {
						if (status.running === true && isNotifiable(sessionId, rows)) return true;
					}
					return false;
				};
				/** Stepped poll cadence for a genuinely active goal: 2s, then 10s, then 30s. */
				const GOAL_FAST_POLL_MS = 2000;
				const GOAL_MEDIUM_POLL_MS = 10000;
				const GOAL_SLOW_POLL_MS = 30000;
				/** The first minute polls every 2s; 1–10 minutes every 10s; after 10 minutes every 30s. */
				const GOAL_FAST_WINDOW_MS = 60 * 1000;
				const GOAL_MEDIUM_WINDOW_MS = 10 * 60 * 1000;
				/** Leak guard for an active goal that never settles: 24 hours, then silent give-up. */
				const GOAL_ACTIVE_MAX_MS = 24 * 60 * 60 * 1000;
				/** Consecutive unknown/failed reads may last at most 30 minutes before silent give-up. */
				const GOAL_UNKNOWN_MAX_MS = 30 * 60 * 1000;
				/** A single phase read gives up rather than parking the watcher for good. */
				const GOAL_FETCH_TIMEOUT_MS = 5000;
				/**
				 * One goal phase from the Host: `{ known: true, phase }` when the
				 * Host answered with a usable value (`null` means no goal), or
				 * `{ known: false }` on a network error, timeout, HTTP failure or
				 * malformed body. Unknown is NOT a finished goal: the watcher keeps
				 * polling, and a timeout gives up silently instead of chiming.
				 *
				 * The Host owns the durable projection; this page's own store only
				 * carries sessions it has opened, and a completion edge can belong to
				 * a session this page never opened.
				 */
				const readGoalPhase = async (sessionId) => {
					try {
						const signal = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
							? AbortSignal.timeout(GOAL_FETCH_TIMEOUT_MS)
							: undefined;
						const response = await fetch(GOAL_PHASE_PATH + "?session=" + encodeURIComponent(sessionId), { method: "GET", signal });
						if (!response.ok) return { known: false };
						const payload = await response.json();
						if (payload?.phase === null) return { known: true, phase: null };
						if (typeof payload?.phase === "string") return { known: true, phase: payload.phase };
						return { known: false };
					} catch {
						return { known: false };
					}
				};
				/** Deliver the completion alert this edge earns. */
				const alertCompletion = (sessionId) => {
					const value = form.getSnapshot().value;
					if (value?.enabled !== false && !pageIsWatched() && !quietNow()) unreadCompletions.add(sessionId);
					notify("completion", undefined, sessionId);
					refreshFlash();
				};
				/** Sessions whose completion alert is waiting for their goal to end. */
				const goalWatchers = new Map();
				/**
				 * Resolve a running→idle edge against the goal projection.
				 *
				 * A goal drives several rounds and every round ends with this edge; with
				 * `goalFinalOnly` on, the edge is only an alert when the goal will not
				 * continue: no goal, completed, paused or blocked. A goal still `active`
				 * gets one watcher that re-reads the phase until it ends (the single
				 * chime) or the session starts running again (silent intermediate round).
				 */
				const handleCompletion = (sessionId, value) => {
					// Disabled alerts neither sound nor commission a goal poll.
					if (value?.enabled === false) return;
					if (value?.goalFinalOnly !== true) {
						alertCompletion(sessionId);
						return;
					}
					if (goalWatchers.has(sessionId)) return;
					const startedAt = Date.now();
					let settled = false;
					let inFlight = false;
					let pollTimer;
					let maxDeadline;
					let unknownSince = null;
					const finish = (chime) => {
						if (settled) return;
						settled = true;
						goalWatchers.delete(sessionId);
						clearTimeout(pollTimer);
						clearTimeout(maxDeadline);
						// The decision to wait was taken at the edge, but the wait
						// can last hours — long enough for the user to turn the
						// switch OFF precisely because they did not want this
						// chime. Re-read the preferences here: a preference that
						// was honoured when it arrived must not be ignored when
						// it leaves.
						const current = form.getSnapshot().value;
						const stillWanted = current?.enabled !== false
							&& current?.goalFinalOnly === true
							&& isNotifiable(sessionId, readSessionRows());
						if (chime && stillWanted) alertCompletion(sessionId);
					};
					const schedule = (delay) => {
						clearTimeout(pollTimer);
						pollTimer = setTimeout(() => {
							void poll();
						}, delay);
						pollTimer?.unref?.();
					};
					const poll = async () => {
						if (settled || inFlight) return;
						clearTimeout(pollTimer);
						pollTimer = undefined;
						if (source.getSnapshot().get(sessionId)?.running === true) {
							finish(false);
							return;
						}
						inFlight = true;
						let result;
						try {
							result = await readGoalPhase(sessionId);
						} finally {
							inFlight = false;
						}
						if (settled) return;
						// The session may have resumed running while the phase read
						// was in flight: a terminal phase from that stale read is an
						// intermediate round, not the goal's completion.
						if (source.getSnapshot().get(sessionId)?.running === true) {
							finish(false);
							return;
						}
						const now = Date.now();
						if (result.known) {
							// Any usable answer ends the consecutive-failure window,
							// whether it reports active or a terminal phase.
							unknownSince = null;
							if (result.phase !== "active") {
								finish(true);
								return;
							}
						} else {
							// An unreadable Host is never a completed goal; only a
							// continuous run of failures gives up, after 30 minutes.
							if (unknownSince === null) unknownSince = now;
							if (now - unknownSince >= GOAL_UNKNOWN_MAX_MS) {
								finish(false);
								return;
							}
						}
						// A genuinely active goal may keep running for hours; the
						// backoff keeps polling light and the 24-hour cap is only a
						// leak guard, not a normal deadline.
						if (now - startedAt >= GOAL_ACTIVE_MAX_MS) {
							finish(false);
							return;
						}
						const elapsed = now - startedAt;
						let delay = elapsed < GOAL_FAST_WINDOW_MS
							? GOAL_FAST_POLL_MS
							: elapsed < GOAL_MEDIUM_WINDOW_MS
								? GOAL_MEDIUM_POLL_MS
								: GOAL_SLOW_POLL_MS;
						if (unknownSince !== null) {
							const remaining = GOAL_UNKNOWN_MAX_MS - (now - unknownSince);
							if (remaining <= 0) {
								finish(false);
								return;
							}
							if (delay > remaining) delay = remaining;
						}
						schedule(delay);
					};
					const watcher = {
						stop: () => finish(false),
						nudge: () => {
							if (settled || inFlight) return;
							clearTimeout(pollTimer);
							pollTimer = undefined;
							void poll();
						},
					};
					goalWatchers.set(sessionId, watcher);
					maxDeadline = setTimeout(() => finish(false), GOAL_ACTIVE_MAX_MS);
					maxDeadline?.unref?.();
					void poll();
				};
				/**
				 * Which alert the title should carry, if any.
				 *
				 * Waiting for the user outranks finished: one needs an answer,
				 * the other is news. Both only while the page is hidden — a
				 * window you are looking at needs no mark in its title. And
				 * "finished" is unread news (see `unreadCompletions`), not a
				 * standing idle fact, so it does not reappear for a finish
				 * the user has already seen.
				 */
				const wantedTitleState = () => {
					if (!titleFlashActive()) return undefined;
					const rows = readSessionRows();
					for (const [sessionId, record] of pending) {
						// A filtered session is invisible to the whole package,
						// even if its record was tracked before the preference
						// or session classification changed.
						if (!isNotifiable(sessionId, rows)) continue;
						// A decision that arrived during quiet hours is
						// forgotten, not queued: no mark shows up for it when
						// the quiet window ends.
						if (record.quiet !== true) return "pending";
					}
					if (anyRunning(rows)) return undefined;
					for (const sessionId of unreadCompletions) {
						if (isNotifiable(sessionId, rows)) return "done";
					}
					return undefined;
				};
				/** Refresh the title alert from the current facts. */
				const refreshFlash = () => {
					// Resolved per call: the bound translator reads the active
					// language each time, so a locale switch is picked up.
					applyTitleFlash(wantedTitleState(), titleAlerts(t));
				};
				/** Rebuild the tracker from one snapshot, then refresh the flash. */
				/**
				 * The pending interaction that deserves an alert, or undefined.
				 *
				 * 0.4 builds read-only "review" cards for already-settled questions
				 * as PendingQuestion values carrying a `review` field; opening a
				 * finished question or plan review must not ring an alert.
				 */
				const actionableInteraction = (status) => {
					const interaction = status?.pendingInteraction;
					if (interaction === undefined || interaction === null) return undefined;
					if (interaction.review !== undefined && interaction.review !== null) return undefined;
					return interaction;
				};
				/**
				 * Keys of interactions already announced in this page. A card that
				 * is hidden and revealed again republishes the same request key;
				 * it must not ring twice. Bounded like the cooldown table.
				 */
				const announcedKeys = new Map();
				const ANNOUNCED_LIMIT = 256;
				const wasAnnounced = (key) => {
					if (typeof key !== "string" || key === "") return false;
					if (!announcedKeys.has(key)) return false;
					announcedKeys.delete(key);
					announcedKeys.set(key, true);
					return true;
				};
				const rememberAnnounced = (key) => {
					if (typeof key !== "string" || key === "") return;
					if (announcedKeys.has(key)) announcedKeys.delete(key);
					else if (announcedKeys.size >= ANNOUNCED_LIMIT) announcedKeys.delete(announcedKeys.keys().next().value);
					announcedKeys.set(key, true);
				};
				/**
				 * Keys of interactions the user has already seen. Hiding and
				 * revealing a request recreates its pending record, so seen state
				 * is remembered by key to keep a read decision from reminding
				 * again. Bounded like the announced-key table.
				 */
				const seenKeys = new Map();
				const SEEN_LIMIT = 256;
				const wasSeen = (key) => {
					if (typeof key !== "string" || key === "") return false;
					if (!seenKeys.has(key)) return false;
					seenKeys.delete(key);
					seenKeys.set(key, true);
					return true;
				};
				const rememberSeen = (key) => {
					if (typeof key !== "string" || key === "") return;
					if (seenKeys.has(key)) seenKeys.delete(key);
					else if (seenKeys.size >= SEEN_LIMIT) seenKeys.delete(seenKeys.keys().next().value);
					seenKeys.set(key, true);
				};
				const interactionKeyOf = (interaction) => {
					const key = interaction?.key;
					return typeof key === "string" && key !== "" ? key : undefined;
				};
				const trackPending = (snapshot, rows) => {
					const next = new Map();
					const watching = pageIsWatched();
					for (const [sessionId, status] of snapshot) {
						// A filtered session is invisible to the whole package:
						// it gets no reminder and no title mark either.
						if (!isNotifiable(sessionId, rows)) continue;
						const interaction = actionableInteraction(status);
						if (interaction === undefined) continue;
						const key = interactionKeyOf(interaction);
						const record = pending.get(sessionId);
						const sameRequest = record !== undefined
							&& record.interaction === interaction
							&& (key === undefined || record.key === key);
						if (sameRequest) {
							next.set(sessionId, record);
							continue;
						}
						const seen = watching || (key !== undefined && wasSeen(key));
						if (key !== undefined && seen) rememberSeen(key);
						next.set(sessionId, {
							interaction,
							key,
							kind: interaction.kind === "question" ? "question" : "decision",
							since: Date.now(),
							lastPing: 0,
							// Seen or not from the moment it appears: a decision
							// that shows up while the user is at the window has
							// already been SEEN, and a seen decision never gets
							// a repeat reminder (see the reminder timer). A keyed
							// request keeps the seen state recorded before it was
							// hidden.
							seen,
							// Quiet hours mean the event is forgotten, not
							// queued: a decision that appears during them gets
							// no reminder and no title mark, and nothing about
							// it is delivered when the quiet window ends.
							quiet: quietNow(),
						});
					}
					pending.clear();
					for (const [key, record] of next) pending.set(key, record);
					refreshFlash();
				};
				const read = () => {
					const snapshot = source.getSnapshot();
					// One row snapshot for this whole pass, handed to every
					// check below instead of being taken per session.
					const rows = readSessionRows();
					if (previous !== undefined) {
						for (const [sessionId, status] of snapshot) {
							// Sub-agent sessions stay out of it unless asked for:
							// the user wants the main conversation's alerts.
							if (!isNotifiable(sessionId, rows)) continue;
							// A goal watcher only waits while the session is idle.
							// Once it runs again, the previous edge was an
							// intermediate round: cancel before an in-flight phase
							// read can mistake a stale terminal phase for the end.
							if (status.running === true) {
								goalWatchers.get(sessionId)?.stop();
							}
							const before = previous.get(sessionId);
							const beforePending = actionableInteraction(before);
							const pendingNow = actionableInteraction(status);
							if (pendingNow !== undefined && pendingNow !== beforePending) {
								// Hide → reveal republishes the same request key;
								// only a request's first appearance rings.
								const key = typeof pendingNow.key === "string" ? pendingNow.key : "";
								if (!wasAnnounced(key)) {
									rememberAnnounced(key);
									// Every interaction but a question takes the
									// decision trigger. Measured kinds: `question`
									// (ask_user_question) and `approval` (a tool
									// approval, carrying toolName/reason/
									// displayReason/result). Anything DSH adds later
									// lands in the same bucket rather than going
									// silent, which is the safe default for a
									// notification that exists to get attention.
									notify(pendingNow.kind === "question" ? "question" : "decision", pendingNow, sessionId);
								}
							}
							if (before !== undefined && before.running === true && status.running === false) {
								handleCompletion(sessionId, form.getSnapshot().value);
							}
						}
					} else {
						// First snapshot is a silent baseline: a pending interaction
						// already present at load is not announced, but remembering
						// its key keeps a later hide/reveal from ringing for it.
						for (const [sessionId, status] of snapshot) {
							if (!isNotifiable(sessionId, rows)) continue;
							const interaction = actionableInteraction(status);
							if (interaction === undefined) continue;
							const key = interactionKeyOf(interaction);
							if (key !== undefined) rememberAnnounced(key);
						}
					}
					previous = snapshot;
					trackPending(snapshot, rows);
				};
				// Returning to the page clears the alert even while the
				// decision stays pending — and marks every pending decision
				// SEEN: the user has now seen them, so none of them is ever
				// repeat-pinged again, not even after switching away again.
				// "Returning" means actually visible AND focused: a visible but
				// unfocused window is not a person looking at the page.
				const onPresence = () => {
					if (pageIsWatched()) {
						for (const record of pending.values()) {
							record.seen = true;
							if (record.key !== undefined) rememberSeen(record.key);
						}
						// Returning also retires an unread finish: the user
						// has now seen the outcome, and the mark must not come
						// back on every later switch-away.
						unreadCompletions.clear();
						// The taskbar badge counts the same away-period news; the
						// user is back, so retire it too.
						taskbarUnread = 0;
						// A goal watcher sitting in its backoff gets one prompt
						// re-check as soon as the user is back at the window.
						for (const watcher of [...goalWatchers.values()]) watcher.nudge();
					}
					refreshFlash();
					syncTaskbarBadge();
				};
				// The alert is the one trigger whose input is a preference as
				// well as a session fact, and this effect does not re-run when
				// the form changes: rebuild the pending tracker and cancel
				// ineligible goal watchers on every preference update, so
				// turning sub-agent alerts on/off takes effect immediately.
				const resyncEligibility = () => {
					const rows = readSessionRows();
					const value = form.getSnapshot().value;
					const disabled = value?.enabled === false;
					const goalOnly = value?.goalFinalOnly === true;
					for (const [sessionId, watcher] of [...goalWatchers]) {
						if (disabled || !goalOnly || !isNotifiable(sessionId, rows)) watcher.stop();
					}
					for (const sessionId of [...unreadCompletions]) {
						if (disabled || !isNotifiable(sessionId, rows)) unreadCompletions.delete(sessionId);
					}
					// Turning the master switch or the taskbar-dot switch off
					// discards the pending count rather than resurrecting it
					// when the switch is turned back on later.
					if (disabled || value?.taskbarBadge !== true) taskbarUnread = 0;
					trackPending(source.getSnapshot(), rows);
					syncTaskbarBadge();
				};
				const unsubscribeForm = form.subscribe(resyncEligibility);
				// A locale switch changes the words in the title and the badge
				// description, so re-apply both.
				const unsubscribeLocale = ctx.locale.subscribe(() => {
					refreshFlash();
					syncTaskbarBadge(true);
				});
				if (typeof document !== "undefined") document.addEventListener("visibilitychange", onPresence);
				const win = typeof window !== "undefined" ? window : undefined;
				if (typeof win?.addEventListener === "function") {
					win.addEventListener("focus", onPresence);
					win.addEventListener("blur", onPresence);
				}
				// The repeat reminder: re-ping an unanswered decision one
				// interval after it appeared, and again per interval after that.
				//
				// A decision the user has SEEN is done with. Once they have been
				// at the window with it pending — it appeared while they were
				// watching, or they came back to it — it never repeats again,
				// not even after they switch away again. Re-arming the countdown
				// on every return is what made the reminder ring a whole
				// interval after the user had already read it: a reminder only
				// exists to reach someone who has not seen the decision at all.
				// So only unseen decisions — ones that appeared while the window
				// was elsewhere and the user never came back — are pinged, on
				// their own cadence, while the page stays hidden.
				const renotifyTimer = setInterval(() => {
					// Quiet hours are time-based; refresh the title and the badge
					// at the same cadence so they appear or clear when the range
					// changes.
					refreshFlash();
					syncTaskbarBadge();
					const value = form.getSnapshot().value;
					if (value?.renotify !== true || pending.size === 0) return;
					const minutes = renotifyInterval(value?.renotifyMinutes);
					const intervalMs = minutes * 60000;
					const now = Date.now();
					const rows = readSessionRows();
					const watching = pageIsWatched();
					for (const [sessionId, record] of pending) {
						if (!isNotifiable(sessionId, rows)) continue;
						// Seen once, done forever: leaving again does not
						// re-arm this decision for another round. A decision
						// from quiet hours is done too — it was forgotten.
						if (record.seen || record.quiet === true) continue;
						if (watching) {
							// Watched right now counts as seen as well (the
							// visibility event normally records it first), and a
							// seen decision leaves this loop for good.
							record.seen = true;
							if (record.key !== undefined) rememberSeen(record.key);
							continue;
						}
						const last = record.lastPing !== 0 ? record.lastPing : record.since;
						if (now - last >= intervalMs) {
							// A reminder that cannot fire right now is dropped,
							// not queued: quiet hours must not end with a burst
							// of everything that was missed overnight. The
							// cadence simply continues afterwards.
							notify(record.kind, record.interaction, sessionId, { reminder: true });
							record.lastPing = now;
						}
					}
				}, RENOTIFY_CHECK_MS);
				const unsubscribe = source.subscribe(() => {
					read();
				});
				read();
				return () => {
					unsubscribe();
					unsubscribeForm();
					unsubscribeLocale();
					clearInterval(renotifyTimer);
					for (const watcher of [...goalWatchers.values()]) watcher.stop();
					if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onPresence);
					if (typeof win?.removeEventListener === "function") {
						win.removeEventListener("focus", onPresence);
						win.removeEventListener("blur", onPresence);
					}
					applyTitleFlash(undefined, titleAlerts(t));
					taskbarUnread = 0;
					syncTaskbarBadge();
				};
			};

			ctx.effect(() => {
				// Up to 0.2.2 the table is a plain member of `uiSession`, and
				// reading it costs nothing.
				let direct;
				try {
					direct = ctx.uiSession.sessionStatus;
				} catch {
					// 0.2.3 turns the member into a service of its own; a read
					// without the service key in inject throws here.
				}
				if (direct !== undefined) return attachStatus(direct);

				// 0.2.3..0.3 registered the associated service as
				// `uiSession.sessionStatus`; 0.4 moved associated keys to the
				// colon form (`uiSession:sessionStatus`) and keeps the dot
				// form only as a temporary silent normalization. Ask for both
				// and attach once, whichever spelling this shell provides.
				// `ctx.inject` returns a Fiber (also a thenable), not a
				// disposer, so hand back an explicit cleanup that disposes both
				// child fibers and the one live watcher.
				let disposed = false;
				let stopAttached;
				const attach = (source) => {
					if (disposed || source === undefined || stopAttached !== undefined) return () => {};
					let stopped = false;
					const stop = attachStatus(source);
					const wrapped = () => {
						if (stopped) return;
						stopped = true;
						if (stopAttached === wrapped) stopAttached = undefined;
						stop();
					};
					stopAttached = wrapped;
					return wrapped;
				};
				const fibers = [
					["uiSession", "uiSession:sessionStatus"],
					["uiSession", "uiSession.sessionStatus"],
				].map((keys) => ctx.inject(keys, (child) => {
					child.effect(() => attach(child.uiSession.sessionStatus));
				}));
				return () => {
					disposed = true;
					for (const fiber of fibers) {
						try {
							fiber.dispose();
						} catch {}
					}
					stopAttached?.();
				};
			}, "notify-sounds: session status watcher");

			// Clear the Host's taskbar overlay on teardown and publish the
			// initial (empty) state once the page starts: a reloaded page must
			// not inherit a stale dot from a previous renderer.
			ctx.effect(() => {
				syncTaskbarBadge(true);
				return () => {
					const shouldClear = taskbarBadgeSupported() && alertLeader.isLeader();
					const clearKey = JSON.stringify(TASKBAR_CLEAR_PAYLOAD);
					// Capture before flipping disposed: a regular clear request
					// still in flight will be aborted on unload, so it cannot
					// count as already delivered.
					const inFlight = taskbarInFlight;
					taskbarDisposed = true;
					taskbarUnread = 0;
					taskbarQueuedPayload = undefined;
					taskbarInFlightKey = undefined;
					if (!shouldClear || (taskbarLastConfirmedKey === clearKey && !inFlight)) return;
					try {
						fetch(TASKBAR_PATH, {
							method: "POST",
							headers: { "content-type": "application/json" },
							body: clearKey,
							keepalive: true,
						}).catch(() => {});
					} catch {}
				};
			}, "notify-sounds: taskbar badge");

			// Browsers gate Web Audio behind a user gesture: until one happens
			// the context starts suspended and `resume()` simply stays pending,
			// so a trigger firing in the meantime would be lost — and worse,
			// anything scheduled on the frozen timeline would all fire at once
			// whenever some later gesture unlocked it. So the FIRST real
			// gesture starts the context and keeps it running, and nothing is
			// scheduled while suspended (see `whenRunning`). The Desktop shell
			// needs none of this — Electron starts audio without a gesture,
			// which is exactly why the problem is invisible on the Desktop.
			ctx.effect(() => {
				if (typeof document === "undefined") return () => {};
				const unlock = () => {
					const engine = audioEngine();
					if (engine?.state !== "suspended") return;
					void requestAudioResume(engine);
				};
				const events = ["pointerdown", "keydown", "touchstart"];
				for (const type of events) document.addEventListener(type, unlock, { capture: true, passive: true });
				return () => {
					for (const type of events) document.removeEventListener(type, unlock, { capture: true });
				};
			}, "notify-sounds: audio unlock");

			// Quiet update check: shortly after the page settles, then at most
			// once a day, and never while the user has it turned off. It asks
			// the Host's own route — one small query, nothing downloaded — and
			// the answer is waiting in the settings row whenever the user looks.
			//
			// A self-rescheduling timeout rather than an interval: the next
			// check is scheduled after this one, so a suspended machine does not
			// come back to a queue of them. `unref` keeps a test process from
			// waiting on the next tick.
			ctx.effect(() => {
				let timer;
				const tick = () => {
					try {
						if (form.getSnapshot().value?.updateAutoCheck !== false) {
							fetch(UPDATE_CHECK_PATH, { method: "GET" }).catch(() => {});
						}
					} catch {}
					// Rescheduled unconditionally, and that is the fix rather
					// than a detail: returning early here — which is what the
					// chain used to do when the preference was off — ended the
					// self-scheduling for good. Turning the switch off once, or
					// simply loading the page with it off, meant no check ever
					// ran again until a full reload, while the row went on
					// promising "at most one check a day".
					timer = setTimeout(tick, 24 * 60 * 60 * 1000);
					timer.unref?.();
				};
				timer = setTimeout(tick, 30 * 1000);
				timer.unref?.();
				return () => {
					clearTimeout(timer);
				};
			}, "notify-sounds: update check");

			// The Settings section: registered only while the Host serves this
			// package's namespace, so a deployment without the entry shows no
			// trace of the page. The same `settings.section` entry is also what
			// the Plugins page renders for this package/row (0.2.2-rc.3+); there
			// is no second registration to keep in sync.
			ctx.effect(() => ctx.configForms.whileServed([SETTINGS_NAMESPACE], () => {
				const injected = () => ({
					hooks: { config: form },
					setField: (field, value) => form.set(field, value),
					preview: (id, volume) => {
						stopPreview();
						playSound(id, volume, { preview: true, token: previewToken });
					},
					previewSound: (id, volume) => previewSound(id, volume),
					previewLegacy: (kind, volume) => previewLegacy(kind, volume),
					onAddSound: (bytes, name) => addSound(bytes, name),
					onRemoveSound: (slot) => removeSound(slot),
				});
				const disposeSection = ctx.slots.inject("settings.section", () => ctx.slots.register({
					name: "settings.section",
					id: SETTINGS_NAMESPACE,
					// 5 places the page between General (0) and Models (10).
					order: 5,
					label: () => t("nav"),
					locale: NS,
					inject: injected,
				}, NotifySoundsSection));
				// 0.2.2's supported route. A shell without the slot (0.2.1) throws
				// here — or ignores it — and that shell shows the default gear.
				let disposeIcon = () => {};
				try {
					disposeIcon = ctx.slots.inject("settings.section.icon", () => ctx.slots.register({
						name: "settings.section.icon",
						id: SETTINGS_NAMESPACE,
						order: 5,
						locale: NS,
					}, NotifySoundsNavIcon));
				} catch {}
				// 0.4's Plugins page shows a bundle's Settings tab directly; without
				// this registration the section is only reachable through the
				// component row's Configure page, leaving that tab blank for a
				// single-row plugin whose row module equals the package name.
				let disposeBundleSettings = () => {};
				try {
					disposeBundleSettings = ctx.slots.inject("plugins.bundle.settings", () => ctx.slots.register({
						name: "plugins.bundle.settings",
						id: `${SETTINGS_NAMESPACE}-bundle-settings`,
						order: 0,
						locale: NS,
						inject: injected,
					}, BundleSettingsSection));
				} catch {}
				return () => {
					if (typeof disposeIcon === "function") disposeIcon();
					if (typeof disposeBundleSettings === "function") disposeBundleSettings();
					disposeSection();
				};
			}), "notify-sounds: settings section");
		}
		//#endregion

		exports.apply = apply;
		exports.inject = inject;
		// Shared contracts with the Host half, exported so the tests can
		// cross-check the two spellings against each other (test/host.mjs):
		// the preset id list behind the Config union, the three routes this
		// half calls, and the time parser every quiet-hours value must survive.
		exports.SOUND_IDS = SOUND_IDS;
		exports.FOCUS_PATH = FOCUS_PATH;
		exports.UPDATE_CHECK_PATH = UPDATE_CHECK_PATH;
		exports.GOAL_PHASE_PATH = GOAL_PHASE_PATH;
		exports.TASKBAR_PATH = TASKBAR_PATH;
		exports.TASKBAR_BADGE_SIZES = TASKBAR_BADGE_SIZES;
		exports.SOUND_PATH = SOUND_ROUTE;
		exports.SOUND_MAX_BYTES = SOUND_MAX_BYTES;
		exports.PRESET_LEVEL = PRESET_LEVEL;
		exports.SOUND_PRESETS = SOUND_PRESETS;
		// The alert election, so the tests can drive two pages against a stubbed
		// storage and channel instead of hoping two real tabs cooperate.
		exports.createAlertLeader = createAlertLeader;
		// The peak scan, so a test can build the one buffer that tells a full
		// scan apart from a strided one.
		exports.normalizedGain = normalizedGain;
		exports.timeOfDayToMinutes = timeOfDayToMinutes;
		// The interval the row shows and the timer keeps, so a test can prove
		// the two agree instead of reading the same number twice.
		exports.renotifyInterval = renotifyInterval;
		// Which version an install instruction names, so the "make this update
		// permanent" case cannot silently become a dead end again.
		exports.installTargetVersion = installTargetVersion;
		// Local controls, exported so the smoke test can drive their interaction
		// contracts (disabled items, roving focus, forwardRef) directly.
		exports.Menu = Menu;
		exports.SegmentedControl = SegmentedControl;
		exports.Button = Button;
		return module.exports;
	},
	meta: () => ({
		stylesheets: {
			[STYLESHEET_PATH]: { text: () => CSS },
		},
	}),
});
})();
