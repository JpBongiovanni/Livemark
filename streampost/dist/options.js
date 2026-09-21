(function() {
	//#region streampost/src/shared/types.ts
	var DEFAULT_VOICE = {
		enabled: false,
		listening: false,
		interim: "",
		lastFinal: "",
		lastFinalAtMs: 0,
		error: ""
	};
	var DEFAULT_OPTIONS = {
		defaultMarkTitle: "Mark",
		autoPrependStreamStart: true,
		transcriptTimestamps: true,
		defaultOffsetMs: 0,
		voiceTitles: false
	};
	//#endregion
	//#region streampost/src/shared/storage.ts
	var SESSION_CAP = 20;
	var KEYS = {
		sessions: "sp.sessions",
		marks: "sp.marks",
		cues: "sp.cues",
		options: "sp.options",
		activeSessionId: "sp.activeSessionId",
		voice: "sp.voice"
	};
	function emptyStore() {
		return {
			sessions: [],
			marks: [],
			cues: [],
			options: { ...DEFAULT_OPTIONS },
			activeSessionId: null,
			voice: { ...DEFAULT_VOICE }
		};
	}
	function area() {
		try {
			return chrome?.storage?.local ?? null;
		} catch {
			return null;
		}
	}
	async function loadStore() {
		const a = area();
		if (!a) return emptyStore();
		const raw = await a.get([
			KEYS.sessions,
			KEYS.marks,
			KEYS.cues,
			KEYS.options,
			KEYS.activeSessionId,
			KEYS.voice
		]);
		return {
			sessions: Array.isArray(raw[KEYS.sessions]) ? raw[KEYS.sessions] : [],
			marks: Array.isArray(raw[KEYS.marks]) ? raw[KEYS.marks] : [],
			cues: Array.isArray(raw[KEYS.cues]) ? raw[KEYS.cues] : [],
			options: {
				...DEFAULT_OPTIONS,
				...raw[KEYS.options] ?? {}
			},
			activeSessionId: typeof raw[KEYS.activeSessionId] === "string" ? raw[KEYS.activeSessionId] : null,
			voice: {
				...DEFAULT_VOICE,
				...raw[KEYS.voice] ?? {}
			}
		};
	}
	async function saveStore(store) {
		const a = area();
		if (!a) return;
		await a.set({
			[KEYS.sessions]: store.sessions,
			[KEYS.marks]: store.marks,
			[KEYS.cues]: store.cues,
			[KEYS.options]: store.options,
			[KEYS.activeSessionId]: store.activeSessionId,
			[KEYS.voice]: store.voice
		});
	}
	function evictOldest(store) {
		if (store.sessions.length <= SESSION_CAP) return store;
		const drop = [...store.sessions].sort((a, b) => a.startedAtMs - b.startedAtMs).slice(0, store.sessions.length - SESSION_CAP).map((s) => s.id);
		const dropSet = new Set(drop);
		return {
			...store,
			sessions: store.sessions.filter((s) => !dropSet.has(s.id)),
			marks: store.marks.filter((m) => !dropSet.has(m.sessionId)),
			cues: store.cues.filter((c) => !dropSet.has(c.sessionId)),
			activeSessionId: store.activeSessionId && dropSet.has(store.activeSessionId) ? null : store.activeSessionId
		};
	}
	async function mutateStore(fn) {
		const next = evictOldest(fn(await loadStore()));
		await saveStore(next);
		return next;
	}
	async function saveOptions(patch) {
		return (await mutateStore((s) => ({
			...s,
			options: {
				...s.options,
				...patch
			}
		}))).options;
	}
	//#endregion
	//#region streampost/src/options/options.ts
	async function init() {
		const { options } = await loadStore();
		const title = document.getElementById("defaultMarkTitle");
		const prepend = document.getElementById("autoPrependStreamStart");
		const ts = document.getElementById("transcriptTimestamps");
		const voice = document.getElementById("voiceTitles");
		const off = document.getElementById("defaultOffsetSec");
		title.value = options.defaultMarkTitle;
		prepend.checked = options.autoPrependStreamStart;
		ts.checked = options.transcriptTimestamps;
		voice.checked = options.voiceTitles;
		off.value = String(Math.round(options.defaultOffsetMs / 1e3));
		const persist = () => {
			saveOptions({
				defaultMarkTitle: title.value,
				autoPrependStreamStart: prepend.checked,
				transcriptTimestamps: ts.checked,
				defaultOffsetMs: Number(off.value) * 1e3 || 0,
				voiceTitles: voice.checked
			});
			chrome.runtime.sendMessage({ type: voice.checked ? "VOICE_ENABLE" : "VOICE_DISABLE" });
		};
		title.addEventListener("change", persist);
		prepend.addEventListener("change", persist);
		ts.addEventListener("change", persist);
		voice.addEventListener("change", persist);
		off.addEventListener("change", persist);
		const status = document.getElementById("shortcut-status");
		try {
			const cmds = await chrome.commands.getAll();
			const save = cmds.find((c) => c.name === "save-mark");
			const panel = cmds.find((c) => c.name === "open-panel");
			if (status) status.textContent = save?.shortcut ? `Chrome binding: Save mark ${save.shortcut}${panel?.shortcut ? ` · Panel ${panel.shortcut}` : ""}` : "Chrome has not bound Alt+Shift+S (typical for unpacked extensions). Click below to assign it, or just press Alt+Shift+S while the YouTube tab or the Livemark panel is focused.";
		} catch {
			if (status) status.textContent = "Open Chrome shortcut settings to bind Alt+Shift+S.";
		}
		document.getElementById("open-shortcuts")?.addEventListener("click", () => {
			chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
		});
	}
	init();
	//#endregion
})();
