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
	function sessionMarks(store, sessionId) {
		return store.marks.filter((m) => m.sessionId === sessionId);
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
	/**
	* Offset that maps a live-saved mark onto a VOD timestamp.
	* Negative is valid: YouTube often trims the start of the replay.
	*/
	function offsetFromAnchor(rawElapsedMs, vodElapsedMs) {
		return Math.round(vodElapsedMs - rawElapsedMs);
	}
	/**
	* Parse M:SS, MM:SS, H:MM:SS, optional .mmm or ,mmm.
	* Rejects bare integers so "12" is not mistaken for 12 seconds vs 12:00.
	*/
	function parseClockInput(text) {
		const t = text.trim();
		if (!t) return null;
		const m = t.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/);
		if (!m) return null;
		const h = m[1] != null ? Number(m[1]) : 0;
		const min = Number(m[2]);
		const s = Number(m[3]);
		const milli = m[4] != null ? Number(m[4].padEnd(3, "0")) : 0;
		if (![
			h,
			min,
			s,
			milli
		].every(Number.isFinite)) return null;
		if (min > 59 || s > 59) return null;
		return h * 36e5 + min * 6e4 + s * 1e3 + milli;
	}
	/**
	* Under 1 hour: M:SS or MM:SS. At/after 1 hour: H:MM:SS.
	* YouTube chapter lines use this shape.
	*/
	function formatChapterTime(elapsedMs) {
		const totalSec = Math.floor(clampMs(elapsedMs) / 1e3);
		const h = Math.floor(totalSec / 3600);
		const m = Math.floor(totalSec % 3600 / 60);
		const s = totalSec % 60;
		const ss = String(s).padStart(2, "0");
		if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${ss}`;
		return `${m}:${ss}`;
	}
	/** H:MM:SS.mmm — YouTube SBV. */
	function formatSbvTimestamp(elapsedMs) {
		const ms = clampMs(elapsedMs);
		const h = Math.floor(ms / 36e5);
		const m = Math.floor(ms % 36e5 / 6e4);
		const s = Math.floor(ms % 6e4 / 1e3);
		const milli = ms % 1e3;
		return `${h}:${pad2(m)}:${pad2(s)}.${pad3(milli)}`;
	}
	/** HH:MM:SS,mmm — SRT. */
	function formatSrtTimestamp(elapsedMs) {
		const ms = clampMs(elapsedMs);
		const h = Math.floor(ms / 36e5);
		const m = Math.floor(ms % 36e5 / 6e4);
		const s = Math.floor(ms % 6e4 / 1e3);
		const milli = ms % 1e3;
		return `${pad2(h)}:${pad2(m)}:${pad2(s)},${pad3(milli)}`;
	}
	/** Compact clock for the side panel: H:MM:SS or M:SS. */
	function formatClock(elapsedMs) {
		const totalSec = Math.floor(clampMs(elapsedMs) / 1e3);
		const h = Math.floor(totalSec / 3600);
		const m = Math.floor(totalSec % 3600 / 60);
		const s = totalSec % 60;
		if (h > 0) return `${h}:${pad2(m)}:${pad2(s)}`;
		return `${m}:${pad2(s)}`;
	}
	function isZeroChapterTime(elapsedMs) {
		return clampMs(elapsedMs) < 500;
	}
	function pad2(n) {
		return String(n).padStart(2, "0");
	}
	function pad3(n) {
		return String(n).padStart(3, "0");
	}
	//#endregion
	//#region streampost/src/shared/session.ts
	async function setSessionOffset(sessionId, offsetMs) {
		await mutateStore((store) => ({
			...store,
			sessions: store.sessions.map((s) => s.id === sessionId ? {
				...s,
				timeOffsetMs: offsetMs
			} : s)
		}));
	}
	async function updateMark(id, patch) {
		await mutateStore((store) => ({
			...store,
			marks: store.marks.map((m) => m.id === id ? {
				...m,
				title: patch.title
			} : m)
		}));
	}
	async function deleteMark(id) {
		await mutateStore((store) => ({
			...store,
			marks: store.marks.filter((m) => m.id !== id)
		}));
	}
	function buildChapterBlock(marks, opts = { prependStreamStart: true }) {
		const sorted = [...marks].sort((a, b) => a.elapsedMs - b.elapsedMs);
		const lines = [];
		const first = sorted[0];
		const alreadyZero = first && isZeroChapterTime(first.elapsedMs);
		if (opts.prependStreamStart && !alreadyZero) lines.push(`0:00 Stream start`);
		for (const mark of sorted) {
			const title = mark.title.trim() || "Mark";
			lines.push(`${formatChapterTime(mark.elapsedMs)} ${title}`);
		}
		const publishedLines = lines.filter((l) => !l.startsWith("#"));
		return {
			text: publishedLines.join("\n"),
			markCount: sorted.length,
			needsMoreForYoutube: publishedLines.length < 3
		};
	}
	//#endregion
	//#region streampost/src/shared/export/cues.ts
	var DEFAULT_CUE_MS = 3e3;
	var OVERLAP_GAP_MS = 50;
	function normalizeCueText(text) {
		return text.replace(/\s+/g, " ").trim();
	}
	function similar(a, b) {
		const x = normalizeCueText(a).toLowerCase();
		const y = normalizeCueText(b).toLowerCase();
		if (!x || !y) return false;
		if (x === y) return true;
		if (x.includes(y) || y.includes(x)) return true;
		return false;
	}
	/**
	* Collapse rolling live-CC chips (same/overlapping window, near-identical text).
	* Keep the later, longer chip when one extends the other.
	*/
	function dedupeCaptionCues(cues) {
		const sorted = [...cues].sort((a, b) => a.startMs - b.startMs || a.capturedAtMs - b.capturedAtMs);
		const out = [];
		for (const cue of sorted) {
			const text = normalizeCueText(cue.text);
			if (!text) continue;
			const last = out[out.length - 1];
			if (last && similar(last.text, text)) {
				if (cue.startMs <= last.endMs + 400) {
					if (text.length >= normalizeCueText(last.text).length) out[out.length - 1] = {
						...cue,
						text,
						startMs: Math.min(last.startMs, cue.startMs),
						endMs: Math.max(last.endMs, cue.endMs)
					};
					else last.endMs = Math.max(last.endMs, cue.endMs);
					continue;
				}
			}
			out.push({
				...cue,
				text
			});
		}
		return out;
	}
	/** Fill missing ends: start+3s or next.start-50ms, whichever is safer. */
	function finalizeCues(cues) {
		const deduped = dedupeCaptionCues(cues);
		return deduped.map((cue, i) => {
			const next = deduped[i + 1];
			let end = cue.endMs;
			if (!Number.isFinite(end) || end <= cue.startMs) {
				const fallback = cue.startMs + DEFAULT_CUE_MS;
				if (next) end = Math.min(fallback, Math.max(cue.startMs + 200, next.startMs - OVERLAP_GAP_MS));
				else end = fallback;
			} else if (next && end > next.startMs) end = Math.max(cue.startMs + 200, next.startMs - OVERLAP_GAP_MS);
			return {
				...cue,
				endMs: end
			};
		});
	}
	//#endregion
	//#region streampost/src/shared/export/sbv.ts
	/**
	* YouTube native SBV:
	*   H:MM:SS.mmm,H:MM:SS.mmm
	*   text
	*/
	function buildSbv(cues) {
		const finalized = finalizeCues(cues);
		const blocks = [];
		for (const cue of finalized) {
			const text = cue.text.trim();
			if (!text) continue;
			blocks.push(`${formatSbvTimestamp(cue.startMs)},${formatSbvTimestamp(cue.endMs)}\n${text}`);
		}
		return blocks.join("\n\n") + (blocks.length ? "\n" : "");
	}
	function sbvFilename(videoId, date = /* @__PURE__ */ new Date()) {
		const y = date.getFullYear();
		const m = String(date.getMonth() + 1).padStart(2, "0");
		const d = String(date.getDate()).padStart(2, "0");
		return `${videoId || "stream"}-${y}${m}${d}.sbv`;
	}
	//#endregion
	//#region streampost/src/shared/export/srt.ts
	function buildSrt(cues) {
		const finalized = finalizeCues(cues);
		const blocks = [];
		let i = 1;
		for (const cue of finalized) {
			const text = cue.text.trim();
			if (!text) continue;
			blocks.push(`${i}\n${formatSrtTimestamp(cue.startMs)} --> ${formatSrtTimestamp(cue.endMs)}\n${text}`);
			i += 1;
		}
		return blocks.join("\n\n") + (blocks.length ? "\n" : "");
	}
	function srtFilename(videoId, date = /* @__PURE__ */ new Date()) {
		const y = date.getFullYear();
		const m = String(date.getMonth() + 1).padStart(2, "0");
		const d = String(date.getDate()).padStart(2, "0");
		return `${videoId || "stream"}-${y}${m}${d}.srt`;
	}
	//#endregion
	//#region streampost/src/shared/export/transcript.ts
	function buildTranscript(cues, opts = { timestamps: true }) {
		const finalized = finalizeCues(cues);
		const lines = [];
		for (const cue of finalized) {
			const text = cue.text.trim();
			if (!text) continue;
			if (opts.timestamps) lines.push(`[${formatClock(cue.startMs)}] ${text}`);
			else lines.push(text);
		}
		return lines.join("\n") + (lines.length ? "\n" : "");
	}
	function transcriptFilename(videoId, date = /* @__PURE__ */ new Date()) {
		const y = date.getFullYear();
		const m = String(date.getMonth() + 1).padStart(2, "0");
		const d = String(date.getDate()).padStart(2, "0");
		return `${videoId || "stream"}-${y}${m}${d}.txt`;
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
	//#region streampost/src/sidepanel/sidepanel.ts
	var root = document.getElementById("app");
	var store = null;
	var tab = null;
	var chrono = true;
	var lastMarkId = null;
	var lastAlignMarkId = null;
	var lastAlignVod = "";
	/** Recompute times from raw + current offset so −5s / +5s changes exports. */
	function projectMarks(marks, offsetMs) {
		return marks.map((m) => ({
			...m,
			elapsedMs: applyOffset(m.rawElapsedMs, offsetMs)
		}));
	}
	function projectCues(cues, offsetMs) {
		return cues.map((c) => ({
			...c,
			startMs: applyOffset(c.startMs, offsetMs),
			endMs: applyOffset(c.endMs, offsetMs)
		}));
	}
	function esc(s) {
		return s.replace(/[&<>"']/g, (c) => {
			if (c === "&") return "&amp;";
			if (c === "<") return "&lt;";
			if (c === ">") return "&gt;";
			if (c === "\"") return "&quot;";
			return "&#39;";
		});
	}
	function activeSession() {
		if (!store) return void 0;
		if (tab?.videoId) return store.sessions.find((s) => s.videoId === tab.videoId && s.status === "live") ?? store.sessions.filter((s) => s.videoId === tab.videoId).sort((a, b) => b.startedAtMs - a.startedAtMs)[0];
		if (store.activeSessionId) return store.sessions.find((s) => s.id === store.activeSessionId);
		return store.sessions[store.sessions.length - 1];
	}
	async function refresh() {
		store = await loadStore();
		render();
	}
	function download(filename, text, type = "text/plain") {
		const blob = new Blob([text], { type: `${type};charset=utf-8` });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = filename;
		a.click();
		URL.revokeObjectURL(url);
	}
	function render() {
		if (!tab || !tab.onYoutube) {
			root.innerHTML = `<div class="idle"><div class="kicker">Livemark</div><h1>No YouTube live</h1><p>Open a YouTube live to start a session.</p></div><p class="footer">Owner mode — collaborator access coming later.</p>`;
			return;
		}
		const session = activeSession();
		const s = store;
		const offset = session?.timeOffsetMs ?? 0;
		const rawMarks = session ? sessionMarks(s, session.id) : [];
		const marks = session ? projectMarks(rawMarks, offset) : [];
		const cues = session ? projectCues(sessionCues(s, session.id), offset) : [];
		const ordered = chrono ? [...marks].sort((a, b) => a.elapsedMs - b.elapsedMs) : [...marks].sort((a, b) => b.createdAtMs - a.createdAtMs);
		const elapsed = applyOffset(tab.rawElapsedMs ?? 0, offset);
		const status = session?.status ?? tab.status ?? "vod";
		const chapters = buildChapterBlock(marks, { prependStreamStart: s.options.autoPrependStreamStart });
		const canExport = marks.length + cues.length > 0;
		const previewCues = [...cues].sort((a, b) => b.startMs - a.startMs).slice(0, 20);
		root.innerHTML = `
    <header class="header">
      <div class="kicker">Livemark</div>
      <div class="title">${esc(session?.title || tab.title || "Untitled live")}</div>
      <div class="meta">
        <span class="badge ${status === "live" ? "live" : "ended"}"><span class="dot"></span>${esc(status)}</span>
        <span>${esc(tab.videoId || "—")}</span>
        <span>${formatClock(elapsed)}</span>
      </div>
    </header>
    <section class="section">
      <h2>Offset</h2>
      <div class="row wrap">
        <button class="tiny" data-act="off" data-d="-5000">−5s</button>
        <button class="tiny" data-act="off" data-d="-1000">−1s</button>
        <div class="offset-val">${offset >= 0 ? "+" : ""}${(offset / 1e3).toFixed(1)}s</div>
        <button class="tiny" data-act="off" data-d="1000">+1s</button>
        <button class="tiny" data-act="off" data-d="5000">+5s</button>
        <input id="offnum" type="number" step="1" value="${Math.round(offset / 1e3)}" title="Seconds" style="width:72px" />
      </div>
      <p class="empty">Open the replay, pick one mark, type the VOD time. Captions and chapters all move with it.</p>
      <form id="alignform" class="stack">
        <select id="align-mark" ${rawMarks.length ? "" : "disabled"}>
          <option value="">${rawMarks.length ? "Choose a mark" : "No marks yet"}</option>
          ${rawMarks.map((m) => `<option value="${m.id}" ${lastAlignMarkId === m.id ? "selected" : ""}>${esc(formatClock(applyOffset(m.rawElapsedMs, offset)))} ${esc(m.title)}</option>`).join("")}
        </select>
        <div class="row">
          <input id="align-vod" class="grow" type="text" placeholder="Time on VOD — 12:47" value="${esc(lastAlignVod)}" ${rawMarks.length ? "" : "disabled"} />
          <button class="primary" type="submit" ${rawMarks.length ? "" : "disabled"}>Align</button>
        </div>
        <button type="button" data-act="here" ${rawMarks.length ? "" : "disabled"}>Mark is here</button>
        <div id="align-err" class="warn" hidden></div>
      </form>
    </section>
    <section class="section">
      <h2>Voice titles</h2>
      <div class="row wrap">
        <button class="tiny ${s.voice.enabled ? "primary" : ""}" data-act="voice">${s.voice.enabled ? "Listening" : "Listen to mic"}</button>
      </div>
      <p class="empty">${s.voice.error ? esc(s.voice.error) : s.voice.enabled ? s.voice.interim || s.voice.lastFinal ? `Heard: ${esc(s.voice.interim || s.voice.lastFinal)}` : "Listening… speak, then Alt+Shift+S. Uses your mic, not delayed YouTube CC." : "Optional. Maps what you just said to the live clock when you smash a mark. Allow the microphone once."}</p>
    </section>
    <section class="section">
      <h2>New mark</h2>
      <form id="markform" class="row">
        <input id="marktitle" class="grow" type="text" maxlength="80" placeholder="What you just said, or type a title" />
        <button class="primary" type="submit">Save</button>
      </form>
    </section>
    <section class="section">
      <div class="row"><h2>Marks</h2><button class="toggle" data-act="sort">${chrono ? "Chronological" : "Newest first"}</button></div>
      <div class="list">
        ${ordered.length ? ordered.map((m) => `<div class="mark" data-id="${m.id}">
                    <time>${formatClock(m.elapsedMs)}</time>
                    <input data-act="edit" value="${esc(m.title)}" />
                    <button class="tiny ghost" data-act="del">Delete</button>
                  </div>`).join("") : `<div class="empty">No marks yet. Press Alt+Shift+S during the live.</div>`}
      </div>
      ${chapters.needsMoreForYoutube ? `<div class="warn">Add at least 3 marks for YouTube chapters to activate.</div>` : ""}
    </section>
    <section class="section">
      <h2>Transcript preview</h2>
      ${tab.needsReload ? `<div class="warn">Reload the YouTube tab once so Livemark can attach. Then turn CC on the player, not chat.</div>` : tab.captionsDetected || previewCues.length ? previewCues.map((c) => `<div class="cue"><b>${formatClock(c.startMs)}</b>${esc(c.text)}</div>`).join("") || `<div class="empty">CC is on. Waiting for the next spoken line…</div>` : `<div class="empty">CC not seen on the player yet. Reload the YouTube tab, then turn on Captions / CC on the video (the player button, not live chat). Auto-captions must actually be producing lines.</div>`}
    </section>
    <section class="section">
      <h2>Export</h2>
      <div class="exports">
        <button data-act="copy" ${canExport ? "" : "disabled"}>Copy chapters</button>
        <button data-act="txt" ${canExport ? "" : "disabled"}>Download .txt</button>
        <button data-act="sbv" ${canExport ? "" : "disabled"}>Download .sbv</button>
        <button data-act="srt" ${canExport ? "" : "disabled"}>Download .srt</button>
      </div>
    </section>
    <p class="footer">Owner mode — collaborator access coming later.</p>
  `;
		const titleInput = document.getElementById("marktitle");
		if (lastMarkId) titleInput?.focus();
		document.getElementById("markform")?.addEventListener("submit", (e) => {
			e.preventDefault();
			const title = titleInput?.value.trim() || "";
			chrome.runtime.sendMessage({
				type: "SAVE_MARK",
				title,
				source: "button"
			});
			if (titleInput) titleInput.value = "";
			setTimeout(() => void refresh(), 200);
		});
		root.querySelectorAll("[data-act=\"off\"]").forEach((btn) => {
			btn.addEventListener("click", () => {
				bumpOffset(Number(btn.dataset.d));
			});
		});
		document.getElementById("offnum")?.addEventListener("change", (e) => {
			bumpOffset(0, Number(e.target.value) * 1e3);
		});
		document.getElementById("align-mark")?.addEventListener("change", (e) => {
			lastAlignMarkId = e.target.value || null;
		});
		document.getElementById("alignform")?.addEventListener("submit", (e) => {
			e.preventDefault();
			const err = document.getElementById("align-err");
			const markId = document.getElementById("align-mark")?.value || lastAlignMarkId || rawMarks[0]?.id;
			const vodMs = parseClockInput(document.getElementById("align-vod")?.value || "");
			if (!markId) {
				if (err) {
					err.hidden = false;
					err.textContent = "Save a mark first.";
				}
				return;
			}
			if (vodMs == null) {
				if (err) {
					err.hidden = false;
					err.textContent = "Use 12:47 or 1:12:47";
				}
				return;
			}
			lastAlignMarkId = markId;
			lastAlignVod = document.getElementById("align-vod")?.value || "";
			alignToVod(markId, vodMs);
		});
		root.querySelector("[data-act=\"here\"]")?.addEventListener("click", () => {
			const err = document.getElementById("align-err");
			const markId = document.getElementById("align-mark")?.value || lastAlignMarkId || rawMarks[0]?.id;
			if (!markId) {
				if (err) {
					err.hidden = false;
					err.textContent = "Save a mark first.";
				}
				return;
			}
			lastAlignMarkId = markId;
			const playerMs = tab?.rawElapsedMs ?? 0;
			lastAlignVod = formatClock(playerMs);
			const vodInput = document.getElementById("align-vod");
			if (vodInput) vodInput.value = lastAlignVod;
			alignToVod(markId, playerMs);
		});
		root.querySelector("[data-act=\"sort\"]")?.addEventListener("click", () => {
			chrono = !chrono;
			render();
		});
		root.querySelector("[data-act=\"voice\"]")?.addEventListener("click", () => {
			const next = !s.voice.enabled;
			chrome.runtime.sendMessage({ type: next ? "VOICE_ENABLE" : "VOICE_DISABLE" });
			setTimeout(() => void refresh(), 200);
		});
		root.querySelectorAll(".mark").forEach((row) => {
			const id = row.dataset.id;
			row.querySelector("[data-act=\"edit\"]")?.addEventListener("change", (e) => {
				updateMark(id, { title: e.target.value });
			});
			row.querySelector("[data-act=\"del\"]")?.addEventListener("click", () => {
				deleteMark(id).then(refresh);
			});
		});
		root.querySelector("[data-act=\"copy\"]")?.addEventListener("click", () => {
			navigator.clipboard.writeText(chapters.text);
		});
		const vid = session?.videoId || tab.videoId || "stream";
		root.querySelector("[data-act=\"txt\"]")?.addEventListener("click", () => {
			download(transcriptFilename(vid), buildTranscript(cues, { timestamps: s.options.transcriptTimestamps }));
		});
		root.querySelector("[data-act=\"sbv\"]")?.addEventListener("click", () => {
			download(sbvFilename(vid), buildSbv(cues));
		});
		root.querySelector("[data-act=\"srt\"]")?.addEventListener("click", () => {
			download(srtFilename(vid), buildSrt(cues));
		});
	}
	async function bumpOffset(delta, absolute) {
		const session = activeSession();
		if (!session) return;
		const next = absolute != null ? absolute : session.timeOffsetMs + delta;
		await setSessionOffset(session.id, next);
		await refresh();
	}
	async function alignToVod(markId, vodElapsedMs) {
		const session = activeSession();
		if (!session || !store) return;
		const mark = sessionMarks(store, session.id).find((m) => m.id === markId);
		if (!mark) return;
		await setSessionOffset(session.id, offsetFromAnchor(mark.rawElapsedMs, vodElapsedMs));
		await refresh();
	}
	async function askTab() {
		const [active] = await chrome.tabs.query({
			active: true,
			currentWindow: true
		});
		if (!(active?.url || "").includes("youtube.com")) {
			tab = {
				type: "TAB_CONTEXT",
				onYoutube: false
			};
			render();
			return;
		}
		try {
			const result = await chrome.runtime.sendMessage({ type: "GET_TAB_CONTEXT" });
			tab = result && typeof result === "object" && result.type === "TAB_CONTEXT" ? result : {
				type: "TAB_CONTEXT",
				onYoutube: true
			};
			if (!tab.videoId && active?.title) tab = {
				...tab,
				title: active.title
			};
		} catch {
			tab = {
				type: "TAB_CONTEXT",
				onYoutube: true,
				title: active?.title,
				needsReload: true
			};
		}
		await refresh();
	}
	chrome.runtime.onMessage.addListener((msg) => {
		if (msg?.type === "FOCUS_MARK_INPUT") {
			lastMarkId = "focus";
			document.getElementById("marktitle")?.focus();
		}
		if (msg?.type === "SESSION_ENDED") askTab();
	});
	chrome.storage.onChanged.addListener(() => {
		refresh();
	});
	askTab();
	setInterval(() => void askTab(), 2e3);
	window.addEventListener("keydown", (e) => {
		const which = isLivemarkHotkey(e);
		if (!which) return;
		e.preventDefault();
		if (which === "save-mark") {
			chrome.runtime.sendMessage({
				type: "MARK_NOW",
				source: "hotkey"
			});
			lastMarkId = "focus";
			setTimeout(() => void refresh(), 250);
		}
	}, true);
	loadStore().then((s) => {
		if (s.options.defaultOffsetMs) saveOptions({});
	});
	//#endregion
})();
