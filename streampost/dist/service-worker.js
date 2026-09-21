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
	async function saveVoice(patch) {
		return (await mutateStore((s) => ({
			...s,
			voice: {
				...s.voice,
				...patch
			}
		}))).voice;
	}
	//#endregion
	//#region streampost/src/background/serviceWorker.ts
	var lastVideoByTab = /* @__PURE__ */ new Map();
	var OFFSCREEN_URL = "offscreen/index.html";
	async function ensureOffscreen() {
		try {
			if ((await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] })).length) return;
			await chrome.offscreen.createDocument({
				url: OFFSCREEN_URL,
				reasons: ["USER_MEDIA"],
				justification: "Listen to the streamer microphone for mark titles and voice transcript."
			});
		} catch (err) {
			console.debug("[Livemark] offscreen", err);
		}
	}
	async function startVoice() {
		await saveOptions({ voiceTitles: true });
		await saveVoice({
			enabled: true,
			error: ""
		});
		await ensureOffscreen();
		chrome.runtime.sendMessage({ type: "VOICE_START" }).catch(() => void 0);
	}
	async function stopVoice() {
		await saveOptions({ voiceTitles: false });
		await saveVoice({
			enabled: false,
			listening: false,
			interim: "",
			error: ""
		});
		chrome.runtime.sendMessage({ type: "VOICE_STOP" }).catch(() => void 0);
		try {
			await chrome.offscreen.closeDocument();
		} catch {}
	}
	chrome.runtime.onInstalled.addListener(() => {
		chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
	});
	chrome.action.onClicked.addListener((tab) => {
		if (tab.id != null) openPanel(tab.id);
	});
	async function openPanel(tabId) {
		try {
			await chrome.sidePanel.open({ tabId });
		} catch (err) {
			console.debug("[Livemark] sidePanel.open", err);
		}
	}
	async function youtubeTab() {
		const [active] = await chrome.tabs.query({
			active: true,
			currentWindow: true
		});
		if (active?.id != null && active.url?.includes("youtube.com")) return active;
		const all = await chrome.tabs.query({ url: ["https://www.youtube.com/*", "https://youtube.com/*"] });
		return all.find((t) => t.active) ?? all[0];
	}
	async function sendToYoutube(message) {
		const tab = await youtubeTab();
		if (!tab?.id) return {
			ok: false,
			error: "no-youtube-tab"
		};
		try {
			return await chrome.tabs.sendMessage(tab.id, message);
		} catch (err) {
			try {
				await chrome.scripting.executeScript({
					target: { tabId: tab.id },
					files: ["caption-bridge.js"],
					world: "MAIN"
				});
				await chrome.scripting.executeScript({
					target: { tabId: tab.id },
					files: ["content.js"]
				});
				return await chrome.tabs.sendMessage(tab.id, message);
			} catch (inner) {
				console.debug("[Livemark] tab message", err, inner);
				return {
					ok: false,
					error: String(inner)
				};
			}
		}
	}
	chrome.commands.onCommand.addListener((command) => {
		(async () => {
			const tab = await youtubeTab();
			if (command === "save-mark") {
				if (tab?.id != null) await openPanel(tab.id);
				await sendToYoutube({
					type: "MARK_NOW",
					source: "hotkey"
				});
				chrome.runtime.sendMessage({ type: "FOCUS_MARK_INPUT" }).catch(() => void 0);
			}
			if (command === "open-panel") {
				if (tab?.id != null) await openPanel(tab.id);
			}
		})();
	});
	chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
		(async () => {
			if (msg?.type === "OPEN_SIDEPANEL") {
				const tabId = sender.tab?.id ?? (await youtubeTab())?.id;
				if (tabId != null) await openPanel(tabId);
				sendResponse({ ok: true });
				return;
			}
			if (msg?.type === "MARK_NOW" || msg?.type === "SAVE_MARK") {
				sendResponse(await sendToYoutube(msg) ?? { ok: true });
				return;
			}
			if (msg?.type === "GET_TAB_CONTEXT" || msg?.type === "PING") {
				sendResponse(await sendToYoutube(msg));
				return;
			}
			if (msg?.type === "VOICE_ENABLE") {
				await startVoice();
				sendResponse({ ok: true });
				return;
			}
			if (msg?.type === "VOICE_DISABLE") {
				await stopVoice();
				sendResponse({ ok: true });
				return;
			}
			if (msg?.type === "VOICE_PARTIAL") {
				await saveVoice({
					interim: msg.text,
					listening: true,
					error: ""
				});
				sendResponse({ ok: true });
				return;
			}
			if (msg?.type === "VOICE_FINAL") {
				await saveVoice({
					lastFinal: msg.text,
					lastFinalAtMs: Date.now(),
					interim: "",
					listening: true,
					error: ""
				});
				await sendToYoutube({
					type: "INGEST_SPEECH",
					text: msg.text
				});
				sendResponse({ ok: true });
				return;
			}
			if (msg?.type === "VOICE_STATUS") {
				await saveVoice({
					listening: msg.listening,
					error: msg.error || ""
				});
				sendResponse({ ok: true });
				return;
			}
			if (msg?.type === "SESSION_ENDED" && sender.tab?.id != null) lastVideoByTab.set(sender.tab.id, msg.videoId);
			if (msg?.type === "TAB_CONTEXT" && sender.tab?.id != null && msg.videoId) lastVideoByTab.set(sender.tab.id, msg.videoId);
			sendResponse({ ok: true });
		})();
		return true;
	});
	chrome.tabs.onRemoved.addListener((tabId) => {
		lastVideoByTab.delete(tabId);
	});
	//#endregion
})();
