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
	var VOICE_TITLE_WINDOW_MS = 2e4;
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
	function sessionCues(store, sessionId) {
		return store.cues.filter((c) => c.sessionId === sessionId);
	}
	//#endregion
	//#region streampost/src/shared/time.ts
	/**
	* Elapsed-time helpers for VOD-relative clocks.
	* YouTube live currentTime is not always VOD 0:00 — owners set offset by
	* lining one known mark up to the replay clock (or a ±1s / ±5s nudge).
	*/
	function clampMs(ms) {
		if (!Number.isFinite(ms)) return 0;
		return Math.max(0, Math.round(ms));
	}
	function applyOffset(rawElapsedMs, offsetMs) {
		return clampMs(rawElapsedMs + offsetMs);
	}
	//#endregion
	//#region streampost/src/shared/session.ts
	function newId() {
		return crypto.randomUUID();
	}
	function clipMarkTitle(text, max = 80) {
		const clean = text.replace(/\s+/g, " ").trim();
		if (!clean) return "";
		if (clean.length <= max) return clean;
		const cut = clean.slice(0, max);
		const sp = cut.lastIndexOf(" ");
		return (sp > 32 ? cut.slice(0, sp) : cut).trim();
	}
	/** Hotkey with no typed title: what you just said, else latest caption, else Mark. */
	function titleForQuickMark(store, sessionId, liveText, now = Date.now()) {
		const voice = store.voice;
		const freshVoice = now - (voice?.lastFinalAtMs || 0) < VOICE_TITLE_WINDOW_MS;
		const fromVoice = clipMarkTitle(voice?.interim || (freshVoice ? voice?.lastFinal : "") || "");
		if (fromVoice) return fromVoice;
		const live = clipMarkTitle(liveText || "");
		if (live) return live;
		const fromCue = clipMarkTitle(sessionCues(store, sessionId).sort((a, b) => b.capturedAtMs - a.capturedAtMs || b.startMs - a.startMs)[0]?.text || "");
		if (fromCue) return fromCue;
		return (store.options.defaultMarkTitle || "Mark").trim() || "Mark";
	}
	async function upsertLiveSession(input) {
		let created = null;
		await mutateStore((store) => {
			const existing = store.sessions.find((s) => s.videoId === input.videoId && (s.status === "live" || s.status === "ended"));
			if (existing && existing.status === "live") {
				created = {
					...existing,
					title: input.title || existing.title
				};
				return {
					...store,
					sessions: store.sessions.map((s) => s.id === existing.id ? created : s),
					activeSessionId: existing.id
				};
			}
			const session = {
				id: newId(),
				videoId: input.videoId,
				title: input.title || input.videoId,
				startedAtMs: Date.now(),
				status: "live",
				timeOffsetMs: input.defaultOffsetMs,
				ownerOnly: true
			};
			created = session;
			return {
				...store,
				sessions: [...store.sessions, session],
				activeSessionId: session.id
			};
		});
		return created;
	}
	async function markSessionEnded(videoId) {
		let ended = null;
		await mutateStore((store) => {
			const live = store.sessions.find((s) => s.videoId === videoId && s.status === "live");
			if (!live) return store;
			ended = {
				...live,
				status: "ended",
				endedAtMs: Date.now()
			};
			return {
				...store,
				sessions: store.sessions.map((s) => s.id === live.id ? ended : s)
			};
		});
		return ended;
	}
	async function addMark(input) {
		const mark = {
			id: newId(),
			sessionId: input.session.id,
			source: input.source,
			rawElapsedMs: input.rawElapsedMs,
			elapsedMs: applyOffset(input.rawElapsedMs, input.session.timeOffsetMs),
			title: input.title.trim() || "Mark",
			createdAtMs: Date.now(),
			createdByRole: "owner"
		};
		await mutateStore((store) => ({
			...store,
			marks: [...store.marks, mark]
		}));
		return mark;
	}
	async function ingestCues(cues) {
		if (!cues.length) return;
		await mutateStore((store) => ({
			...store,
			cues: [...store.cues, ...cues]
		}));
	}
	//#endregion
	//#region streampost/src/content/streamDetector.ts
	function videoIdFromUrl(href) {
		try {
			const u = new URL(href);
			const v = u.searchParams.get("v");
			if (v && /^[\w-]{11}$/.test(v)) return v;
			const live = u.pathname.match(/\/live\/([\w-]{11})/);
			if (live) return live[1];
			const shorts = u.pathname.match(/\/shorts\/([\w-]{11})/);
			if (shorts) return shorts[1];
		} catch {}
		return null;
	}
	function playerResponse() {
		const w = window;
		if (w.ytInitialPlayerResponse && typeof w.ytInitialPlayerResponse === "object") return w.ytInitialPlayerResponse;
		const scripts = document.querySelectorAll("script");
		for (const s of scripts) {
			const text = s.textContent || "";
			if (!text.includes("ytInitialPlayerResponse")) continue;
			const m = text.match(/ytInitialPlayerResponse\s*=\s*(\{[\s\S]*?\});/);
			if (!m) continue;
			try {
				return JSON.parse(m[1]);
			} catch {
				return null;
			}
		}
		return null;
	}
	function isLiveFromDom() {
		if (document.querySelector(".ytp-live-badge-is-live")) return true;
		const liveBadge = document.querySelector(".ytp-live-badge");
		if (liveBadge) {
			if ((liveBadge.textContent || "").toLowerCase().includes("live") || liveBadge.className.includes("is-live")) return true;
			return true;
		}
		if (document.querySelector(".html5-video-player.ytp-live, .ytp-offline-slate")) {
			if (document.querySelector(".ytp-offline-slate")) return false;
		}
		if (document.querySelector(".html5-video-player.ytp-live")) return true;
		if (document.querySelector(".ytp-offline-slate")) return false;
		if (document.querySelector("span.LiveBadge, .badge-style-type-live-now, .ytp-live, ytd-badge-supported-renderer[aria-label*=\"LIVE\" i]")) return true;
		const t = document.querySelector("[class*=\"view-count\"]")?.textContent?.toLowerCase() ?? "";
		if (t.includes("watching") && (t.includes("now") || t.includes("waiting"))) return true;
		return null;
	}
	function detectPageContext() {
		try {
			const href = location.href;
			let videoId = videoIdFromUrl(href);
			let title = document.title.replace(/ - YouTube$/, "").trim();
			let status = "unknown";
			const pr = playerResponse();
			if (pr) {
				const details = pr.videoDetails;
				const liveDetails = (pr.microformat?.playerMicroformatRenderer)?.liveBroadcastDetails;
				if (!videoId && typeof details?.videoId === "string") videoId = details.videoId;
				if (typeof details?.title === "string" && details.title) title = details.title;
				if (details?.isLive === true || details?.isLiveContent === true) status = "live";
				if (liveDetails?.isLiveNow === true) status = "live";
				if (liveDetails?.isLiveNow === false && details?.isLiveContent === true) status = "ended";
			}
			const liveDom = isLiveFromDom();
			if (status === "unknown") {
				if (liveDom === true) status = "live";
				else if (href.includes("/live")) status = "live";
				else if (liveDom === false) status = "vod";
				else status = videoId ? "vod" : "unknown";
			}
			const h1 = document.querySelector("h1.ytd-watch-metadata yt-formatted-string, h1 yt-formatted-string");
			if (h1?.textContent?.trim()) title = h1.textContent.trim();
			return {
				videoId,
				title,
				status
			};
		} catch (err) {
			console.debug("[Livemark] detectPageContext", err);
			return {
				videoId: null,
				title: "",
				status: "unknown"
			};
		}
	}
	//#endregion
	//#region streampost/src/content/playerClock.ts
	var LIVE_TIME_SELECTORS = [
		".ytp-time-current",
		".ytp-live-badge",
		"span.ytp-time-display"
	];
	function parseClockText(text) {
		const m = text.trim().match(/(?:(\d+):)?(\d{1,2}):(\d{2})/);
		if (!m) return null;
		const h = m[1] ? Number(m[1]) : 0;
		const min = Number(m[2]);
		const s = Number(m[3]);
		if (![
			h,
			min,
			s
		].every(Number.isFinite)) return null;
		return (h * 3600 + min * 60 + s) * 1e3;
	}
	function findVideo() {
		return document.querySelector("#movie_player video") ?? document.querySelector("ytd-player video") ?? document.querySelector("video.html5-main-video") ?? document.querySelector("video");
	}
	function readPlayerClock(video) {
		const el = video ?? findVideo();
		let fromUi = null;
		for (const sel of LIVE_TIME_SELECTORS) {
			const node = document.querySelector(sel);
			if (!node) continue;
			const parsed = parseClockText(node.textContent || "");
			if (parsed != null) {
				fromUi = parsed;
				break;
			}
		}
		if (el && Number.isFinite(el.currentTime)) {
			const fromVideo = Math.max(0, Math.round(el.currentTime * 1e3));
			if (fromUi != null && fromUi > fromVideo + 1500) return {
				rawElapsedMs: fromUi,
				source: "live-ui"
			};
			return {
				rawElapsedMs: fromVideo,
				source: "video"
			};
		}
		if (fromUi != null) return {
			rawElapsedMs: fromUi,
			source: "live-ui"
		};
		return {
			rawElapsedMs: 0,
			source: "unknown"
		};
	}
	//#endregion
	//#region streampost/src/shared/export/cues.ts
	function normalizeCueText(text) {
		return text.replace(/\s+/g, " ").trim();
	}
	//#endregion
	//#region streampost/src/content/captionObserver.ts
	var CAPTION_ROOTS = [
		".ytp-caption-window-container",
		"#ytp-caption-window-container",
		".ytp-caption-window-bottom",
		".ytp-caption-window-rollup",
		".ytp-caption-window",
		".caption-window",
		"[id^=\"caption-window\"]",
		".html5-video-player .captions-text"
	];
	var CAPTION_TEXT = [
		".ytp-caption-segment",
		".caption-visual-line",
		"span.captions-text",
		".captions-text",
		".ytp-caption-window-container span",
		".caption-window span",
		"[class*=\"caption-segment\"]"
	];
	function bridge() {
		return document.getElementById("livemark-bridge");
	}
	function textFromNodes(selector) {
		const nodes = document.querySelectorAll(selector);
		if (!nodes.length) return "";
		const parts = [];
		nodes.forEach((n) => {
			const t = n.textContent?.trim();
			if (t) parts.push(t);
		});
		return normalizeCueText(parts.join(" "));
	}
	function readTextTracks() {
		const tracks = findVideo()?.textTracks;
		if (!tracks?.length) return "";
		const parts = [];
		for (let i = 0; i < tracks.length; i++) {
			const cues = tracks[i].activeCues;
			if (!cues) continue;
			for (let j = 0; j < cues.length; j++) {
				const cue = cues[j];
				if (cue.text) parts.push(cue.text);
			}
		}
		return normalizeCueText(parts.join(" "));
	}
	function captionsEnabled() {
		if (bridge()?.dataset.cc === "1") return true;
		if (document.querySelector(".ytp-subtitles-button[aria-pressed=\"true\"]")) return true;
		for (const sel of CAPTION_ROOTS) if (document.querySelector(sel)) return true;
		const video = findVideo();
		if (video?.textTracks) {
			for (let i = 0; i < video.textTracks.length; i++) if (video.textTracks[i].mode === "showing") return true;
		}
		return false;
	}
	function readCaptionText() {
		const fromBridge = normalizeCueText(bridge()?.dataset.text || "");
		if (fromBridge) return fromBridge;
		for (const sel of CAPTION_TEXT) {
			const t = textFromNodes(sel);
			if (t) return t;
		}
		for (const sel of CAPTION_ROOTS) {
			const t = normalizeCueText(document.querySelector(sel)?.textContent || "");
			if (t) return t;
		}
		return readTextTracks();
	}
	function captionsPresent() {
		return captionsEnabled() || Boolean(readCaptionText());
	}
	function emitCue(sessionId, startMs, endMs, text, onCues) {
		onCues([{
			id: newId(),
			sessionId,
			startMs,
			endMs: Math.max(startMs + 400, endMs),
			text,
			source: "youtube-live-cc",
			capturedAtMs: Date.now()
		}]);
	}
	async function pullTimedText(url, afterMs) {
		try {
			const sep = url.includes("?") ? "&" : "?";
			const res = await fetch(`${url}${sep}fmt=json3`, { credentials: "include" });
			if (!res.ok) return null;
			const events = (await res.json()).events || [];
			let best = null;
			for (const ev of events) {
				const start = Number(ev.tStartMs) || 0;
				if (start < afterMs) continue;
				const text = normalizeCueText((ev.segs || []).map((s) => s.utf8 || "").join(""));
				if (!text) continue;
				if (!best || start >= best.startMs) best = {
					text,
					startMs: start
				};
			}
			return best;
		} catch {
			return null;
		}
	}
	function startCaptionObserver(opts) {
		let lastText = "";
		let lastTimed = -1;
		let timer = null;
		let observer = null;
		const flush = () => {
			timer = null;
			const text = readCaptionText();
			const sessionId = opts.getSessionId();
			if (!sessionId) return;
			if (!text || text === lastText) return;
			const startMs = readPlayerClock().rawElapsedMs;
			emitCue(sessionId, startMs, startMs + 2e3, text, opts.onCues);
			lastText = text;
		};
		const schedule = () => {
			if (timer != null) return;
			timer = window.setTimeout(flush, 180);
		};
		const bind = () => {
			observer?.disconnect();
			const targets = [];
			const player = document.querySelector("#movie_player") ?? document.querySelector(".html5-video-player") ?? document.body;
			if (player) targets.push(player);
			const node = bridge();
			if (node) targets.push(node);
			observer = new MutationObserver(schedule);
			for (const t of targets) observer.observe(t, {
				childList: true,
				subtree: true,
				characterData: true,
				attributes: true,
				attributeFilter: ["data-text", "data-cc"]
			});
		};
		const pollTimed = async () => {
			const url = bridge()?.dataset.track;
			const sessionId = opts.getSessionId();
			if (!url || !sessionId) return;
			const next = await pullTimedText(url, lastTimed + 1);
			if (!next) return;
			lastTimed = next.startMs;
			if (next.text === lastText) return;
			emitCue(sessionId, next.startMs, next.startMs + 2500, next.text, opts.onCues);
			lastText = next.text;
			next.startMs;
		};
		bind();
		const rebind = window.setInterval(bind, 4e3);
		const poll = window.setInterval(schedule, 350);
		const timed = window.setInterval(() => {
			pollTimed();
		}, 2e3);
		return () => {
			if (timer != null) window.clearTimeout(timer);
			window.clearInterval(rebind);
			window.clearInterval(poll);
			window.clearInterval(timed);
			observer?.disconnect();
			if (lastText) flush();
		};
	}
	//#endregion
	//#region streampost/src/shared/keys.ts
	/** Page-level fallback when Chrome has not bound unpacked-extension commands. */
	function isLivemarkHotkey(e) {
		if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.repeat) return null;
		if (e.code === "KeyS" || e.key === "S" || e.key === "s") return "save-mark";
		if (e.code === "KeyE" || e.key === "E" || e.key === "e") return "open-panel";
		return null;
	}
	//#endregion
	//#region streampost/src/content/youtubeContent.ts
	var SKIP_FRAME = location.pathname.includes("live_chat") || location.href.includes("live_chat_replay");
	var currentSessionId = null;
	var lastStatus = "unknown";
	var stopCaptions = null;
	var videoObserver = null;
	var lastMarkAt = 0;
	function log(...args) {
		console.debug("[Livemark]", ...args);
	}
	async function ensureSession() {
		const ctx = detectPageContext();
		if (!ctx.videoId) {
			currentSessionId = null;
			return;
		}
		ctx.videoId;
		const store = await loadStore();
		const session = await upsertLiveSession({
			videoId: ctx.videoId,
			title: ctx.title,
			defaultOffsetMs: store.options.defaultOffsetMs
		});
		currentSessionId = session.id;
		if (lastStatus !== ctx.status) log("session", session.id, ctx.videoId, ctx.status);
		if (lastStatus === "live" && ctx.status !== "live" && ctx.status !== "unknown") {
			const ended = await markSessionEnded(ctx.videoId);
			if (ended) chrome.runtime.sendMessage({
				type: "SESSION_ENDED",
				sessionId: ended.id,
				videoId: ctx.videoId
			}).catch(() => void 0);
		}
		lastStatus = ctx.status === "unknown" ? lastStatus : ctx.status;
	}
	function attachCaptionObserver() {
		stopCaptions?.();
		stopCaptions = startCaptionObserver({
			getSessionId: () => currentSessionId,
			onCues: (cues) => {
				ingestCues(cues).catch((err) => log("ingest", err));
			}
		});
	}
	function watchPlayerRebuild() {
		videoObserver?.disconnect();
		let lastVideo = null;
		const maybeRebind = () => {
			const video = findVideo();
			if (!video || video === lastVideo) return;
			lastVideo = video;
			attachCaptionObserver();
		};
		videoObserver = new MutationObserver(maybeRebind);
		videoObserver.observe(document.documentElement, {
			childList: true,
			subtree: true
		});
		maybeRebind();
	}
	async function snapshotMark(source, title) {
		if (source === "hotkey" && Date.now() - lastMarkAt < 600) return;
		lastMarkAt = Date.now();
		await ensureSession();
		const store = await loadStore();
		const session = store.sessions.find((s) => s.id === currentSessionId);
		if (!session) {
			log("no session to mark");
			return;
		}
		const clock = readPlayerClock();
		const label = title?.trim() || titleForQuickMark(store, session.id, readCaptionText());
		await addMark({
			session,
			rawElapsedMs: clock.rawElapsedMs,
			title: label,
			source
		});
		chrome.runtime.sendMessage({ type: "FOCUS_MARK_INPUT" }).catch(() => void 0);
	}
	async function ingestSpeech(text) {
		const clean = text.replace(/\s+/g, " ").trim();
		if (!clean) return;
		await ensureSession();
		if (!currentSessionId) return;
		const clock = readPlayerClock();
		await ingestCues([{
			id: crypto.randomUUID(),
			sessionId: currentSessionId,
			startMs: clock.rawElapsedMs,
			endMs: clock.rawElapsedMs + 2e3,
			text: clean,
			source: "speech",
			capturedAtMs: Date.now()
		}]);
	}
	function tabContext() {
		const ctx = detectPageContext();
		const clock = readPlayerClock();
		return {
			type: "TAB_CONTEXT",
			onYoutube: true,
			videoId: ctx.videoId ?? void 0,
			title: ctx.title,
			status: ctx.status === "unknown" ? void 0 : ctx.status,
			rawElapsedMs: clock.rawElapsedMs,
			captionsDetected: captionsPresent()
		};
	}
	chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
		(async () => {
			try {
				if (!msg || typeof msg !== "object" || !("type" in msg)) return;
				if (msg.type === "MARK_NOW") {
					await snapshotMark(msg.source);
					sendResponse({ ok: true });
					return;
				}
				if (msg.type === "SAVE_MARK") {
					await snapshotMark(msg.source ?? "button", msg.title);
					sendResponse({ ok: true });
					return;
				}
				if (msg.type === "INGEST_SPEECH") {
					await ingestSpeech(msg.text);
					sendResponse({ ok: true });
					return;
				}
				if (msg.type === "GET_TAB_CONTEXT" || msg.type === "PING") {
					await ensureSession();
					sendResponse(msg.type === "PING" ? { type: "PONG" } : tabContext());
					return;
				}
				sendResponse({ ok: true });
			} catch (err) {
				log("onMessage", err);
				sendResponse({
					ok: false,
					error: String(err)
				});
			}
		})();
		return true;
	});
	function onNavigate() {
		try {
			ensureSession().then(attachCaptionObserver);
		} catch (err) {
			log("navigate", err);
		}
	}
	try {
		if (!SKIP_FRAME) {
			window.addEventListener("keydown", (e) => {
				const which = isLivemarkHotkey(e);
				if (!which) return;
				e.preventDefault();
				e.stopPropagation();
				if (which === "save-mark") snapshotMark("hotkey");
				if (which === "open-panel") chrome.runtime.sendMessage({ type: "OPEN_SIDEPANEL" }).catch(() => void 0);
			}, true);
			document.addEventListener("yt-navigate-finish", onNavigate);
			window.addEventListener("popstate", onNavigate);
			watchPlayerRebuild();
			onNavigate();
			setInterval(() => {
				ensureSession();
			}, 5e3);
		}
	} catch (err) {
		log("init", err);
	}
	//#endregion
})();
