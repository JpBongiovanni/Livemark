import type { CaptionCue, RuntimeMessage, StreamSession, TimestampMark } from '../shared/types';
import { loadStore, saveOptions, sessionCues, sessionMarks, type StoreShape } from '../shared/storage';
import { deleteMark, setSessionOffset, updateMark } from '../shared/session';
import { applyOffset, formatClock, offsetFromAnchor, parseClockInput } from '../shared/time';
import { buildChapterBlock } from '../shared/export/chapters';
import { buildSbv, sbvFilename } from '../shared/export/sbv';
import { buildSrt, srtFilename } from '../shared/export/srt';
import { buildTranscript, transcriptFilename } from '../shared/export/transcript';
import { isLivemarkHotkey } from '../shared/keys';

const root = document.getElementById('app')!;
let store: StoreShape | null = null;
let tab: Extract<RuntimeMessage, { type: 'TAB_CONTEXT' }> | null = null;
let chrono = true;
let lastMarkId: string | null = null;
let lastAlignMarkId: string | null = null;
let lastAlignVod = '';

/** Recompute times from raw + current offset so −5s / +5s changes exports. */
function projectMarks(marks: TimestampMark[], offsetMs: number): TimestampMark[] {
  return marks.map((m) => ({ ...m, elapsedMs: applyOffset(m.rawElapsedMs, offsetMs) }));
}

function projectCues(cues: CaptionCue[], offsetMs: number): CaptionCue[] {
  return cues.map((c) => ({
    ...c,
    startMs: applyOffset(c.startMs, offsetMs),
    endMs: applyOffset(c.endMs, offsetMs),
  }));
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => {
    if (c === "&") return "&" + "amp;";
    if (c === "<") return "&" + "lt;";
    if (c === ">") return "&" + "gt;";
    if (c === '"') return "&" + "quot;";
    return "&#39;";
  });
}

function activeSession(): StreamSession | undefined {
  if (!store) return undefined;
  if (tab?.videoId) {
    return (
      store.sessions.find((s) => s.videoId === tab!.videoId && s.status === 'live') ??
      store.sessions.filter((s) => s.videoId === tab!.videoId).sort((a, b) => b.startedAtMs - a.startedAtMs)[0]
    );
  }
  if (store.activeSessionId) return store.sessions.find((s) => s.id === store!.activeSessionId);
  return store.sessions[store.sessions.length - 1];
}

async function refresh(): Promise<void> {
  store = await loadStore();
  render();
}

function download(filename: string, text: string, type = 'text/plain'): void {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function render(): void {
  if (!tab || !tab.onYoutube) {
    root.innerHTML = `<div class="idle"><div class="kicker">Livemark</div><h1>No YouTube live</h1><p>Open a YouTube live to start a session.</p></div><p class="footer">Owner mode — collaborator access coming later.</p>`;
    return;
  }
  const session = activeSession();
  const s = store!;
  const offset = session?.timeOffsetMs ?? 0;
  const rawMarks = session ? sessionMarks(s, session.id) : [];
  const marks = session ? projectMarks(rawMarks, offset) : [];
  const cues = session ? projectCues(sessionCues(s, session.id), offset) : [];
  const ordered = chrono
    ? [...marks].sort((a, b) => a.elapsedMs - b.elapsedMs)
    : [...marks].sort((a, b) => b.createdAtMs - a.createdAtMs);
  const elapsed = applyOffset(tab.rawElapsedMs ?? 0, offset);
  const status = session?.status ?? tab.status ?? 'vod';
  const chapters = buildChapterBlock(marks, { prependStreamStart: s.options.autoPrependStreamStart });
  const canExport = marks.length + cues.length > 0;
  const previewCues = [...cues].sort((a, b) => b.startMs - a.startMs).slice(0, 20);

  root.innerHTML = `
    <header class="header">
      <div class="kicker">Livemark</div>
      <div class="title">${esc(session?.title || tab.title || 'Untitled live')}</div>
      <div class="meta">
        <span class="badge ${status === 'live' ? 'live' : 'ended'}"><span class="dot"></span>${esc(status)}</span>
        <span>${esc(tab.videoId || '—')}</span>
        <span>${formatClock(elapsed)}</span>
      </div>
    </header>
    <section class="section">
      <h2>Offset</h2>
      <div class="row wrap">
        <button class="tiny" data-act="off" data-d="-5000">−5s</button>
        <button class="tiny" data-act="off" data-d="-1000">−1s</button>
        <div class="offset-val">${offset >= 0 ? '+' : ''}${(offset / 1000).toFixed(1)}s</div>
        <button class="tiny" data-act="off" data-d="1000">+1s</button>
        <button class="tiny" data-act="off" data-d="5000">+5s</button>
        <input id="offnum" type="number" step="1" value="${Math.round(offset / 1000)}" title="Seconds" style="width:72px" />
      </div>
      <p class="empty">Open the replay, pick one mark, type the VOD time. Captions and chapters all move with it.</p>
      <form id="alignform" class="stack">
        <select id="align-mark" ${rawMarks.length ? '' : 'disabled'}>
          <option value="">${rawMarks.length ? 'Choose a mark' : 'No marks yet'}</option>
          ${rawMarks
            .map(
              (m) =>
                `<option value="${m.id}" ${lastAlignMarkId === m.id ? 'selected' : ''}>${esc(formatClock(applyOffset(m.rawElapsedMs, offset)))} ${esc(m.title)}</option>`,
            )
            .join('')}
        </select>
        <div class="row">
          <input id="align-vod" class="grow" type="text" placeholder="Time on VOD — 12:47" value="${esc(lastAlignVod)}" ${rawMarks.length ? '' : 'disabled'} />
          <button class="primary" type="submit" ${rawMarks.length ? '' : 'disabled'}>Align</button>
        </div>
        <button type="button" data-act="here" ${rawMarks.length ? '' : 'disabled'}>Mark is here</button>
        <div id="align-err" class="warn" hidden></div>
      </form>
    </section>
    <section class="section">
      <h2>Voice titles</h2>
      <div class="row wrap">
        <button class="tiny ${s.voice.enabled ? 'primary' : ''}" data-act="voice">${s.voice.enabled ? 'Listening' : 'Listen to mic'}</button>
      </div>
      <p class="empty">${
        s.voice.error
          ? esc(s.voice.error)
          : s.voice.enabled
            ? s.voice.interim || s.voice.lastFinal
              ? `Heard: ${esc(s.voice.interim || s.voice.lastFinal)}`
              : 'Listening… speak, then Alt+Shift+S. Uses your mic, not delayed YouTube CC.'
            : 'Optional. Maps what you just said to the live clock when you smash a mark. Allow the microphone once.'
      }</p>
    </section>
    <section class="section">
      <h2>New mark</h2>
      <form id="markform" class="row">
        <input id="marktitle" class="grow" type="text" maxlength="80" placeholder="What you just said, or type a title" />
        <button class="primary" type="submit">Save</button>
      </form>
    </section>
    <section class="section">
      <div class="row"><h2>Marks</h2><button class="toggle" data-act="sort">${chrono ? 'Chronological' : 'Newest first'}</button></div>
      <div class="list">
        ${
          ordered.length
            ? ordered
                .map(
                  (m) => `<div class="mark" data-id="${m.id}">
                    <time>${formatClock(m.elapsedMs)}</time>
                    <input data-act="edit" value="${esc(m.title)}" />
                    <button class="tiny ghost" data-act="del">Delete</button>
                  </div>`,
                )
                .join('')
            : `<div class="empty">No marks yet. Press Alt+Shift+S during the live.</div>`
        }
      </div>
      ${chapters.needsMoreForYoutube ? `<div class="warn">Add at least 3 marks for YouTube chapters to activate.</div>` : ''}
    </section>
    <section class="section">
      <h2>Transcript preview</h2>
      ${
        tab.needsReload
          ? `<div class="warn">Reload the YouTube tab once so Livemark can attach. Then turn CC on the player, not chat.</div>`
          : tab.captionsDetected || previewCues.length
          ? previewCues
              .map((c) => `<div class="cue"><b>${formatClock(c.startMs)}</b>${esc(c.text)}</div>`)
              .join('') || `<div class="empty">CC is on. Waiting for the next spoken line…</div>`
          : `<div class="empty">CC not seen on the player yet. Reload the YouTube tab, then turn on Captions / CC on the video (the player button, not live chat). Auto-captions must actually be producing lines.</div>`
      }
    </section>
    <section class="section">
      <h2>Export</h2>
      <div class="exports">
        <button data-act="copy" ${canExport ? '' : 'disabled'}>Copy chapters</button>
        <button data-act="txt" ${canExport ? '' : 'disabled'}>Download .txt</button>
        <button data-act="sbv" ${canExport ? '' : 'disabled'}>Download .sbv</button>
        <button data-act="srt" ${canExport ? '' : 'disabled'}>Download .srt</button>
      </div>
    </section>
    <p class="footer">Owner mode — collaborator access coming later.</p>
  `;

  const titleInput = document.getElementById('marktitle') as HTMLInputElement | null;
  if (lastMarkId) titleInput?.focus();

  document.getElementById('markform')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = titleInput?.value.trim() || '';
    void chrome.runtime.sendMessage({ type: 'SAVE_MARK', title, source: 'button' } satisfies RuntimeMessage);
    if (titleInput) titleInput.value = '';
    setTimeout(() => void refresh(), 200);
  });

  root.querySelectorAll('[data-act="off"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const d = Number((btn as HTMLElement).dataset.d);
      void bumpOffset(d);
    });
  });
  document.getElementById('offnum')?.addEventListener('change', (e) => {
    const sec = Number((e.target as HTMLInputElement).value);
    void bumpOffset(0, sec * 1000);
  });
  document.getElementById('align-mark')?.addEventListener('change', (e) => {
    lastAlignMarkId = (e.target as HTMLSelectElement).value || null;
  });
  document.getElementById('alignform')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const err = document.getElementById('align-err');
    const markId =
      (document.getElementById('align-mark') as HTMLSelectElement | null)?.value ||
      lastAlignMarkId ||
      rawMarks[0]?.id;
    const vodMs = parseClockInput(
      (document.getElementById('align-vod') as HTMLInputElement | null)?.value || '',
    );
    if (!markId) {
      if (err) {
        err.hidden = false;
        err.textContent = 'Save a mark first.';
      }
      return;
    }
    if (vodMs == null) {
      if (err) {
        err.hidden = false;
        err.textContent = 'Use 12:47 or 1:12:47';
      }
      return;
    }
    lastAlignMarkId = markId;
    lastAlignVod = (document.getElementById('align-vod') as HTMLInputElement | null)?.value || '';
    void alignToVod(markId, vodMs);
  });
  root.querySelector('[data-act="here"]')?.addEventListener('click', () => {
    const err = document.getElementById('align-err');
    const markId =
      (document.getElementById('align-mark') as HTMLSelectElement | null)?.value ||
      lastAlignMarkId ||
      rawMarks[0]?.id;
    if (!markId) {
      if (err) {
        err.hidden = false;
        err.textContent = 'Save a mark first.';
      }
      return;
    }
    lastAlignMarkId = markId;
    const playerMs = tab?.rawElapsedMs ?? 0;
    lastAlignVod = formatClock(playerMs);
    const vodInput = document.getElementById('align-vod') as HTMLInputElement | null;
    if (vodInput) vodInput.value = lastAlignVod;
    void alignToVod(markId, playerMs);
  });
  root.querySelector('[data-act="sort"]')?.addEventListener('click', () => {
    chrono = !chrono;
    render();
  });
  root.querySelector('[data-act="voice"]')?.addEventListener('click', () => {
    const next = !s.voice.enabled;
    void chrome.runtime.sendMessage({ type: next ? 'VOICE_ENABLE' : 'VOICE_DISABLE' } satisfies RuntimeMessage);
    setTimeout(() => void refresh(), 200);
  });
  root.querySelectorAll('.mark').forEach((row) => {
    const id = (row as HTMLElement).dataset.id!;
    row.querySelector('[data-act="edit"]')?.addEventListener('change', (e) => {
      void updateMark(id, { title: (e.target as HTMLInputElement).value });
    });
    row.querySelector('[data-act="del"]')?.addEventListener('click', () => {
      void deleteMark(id).then(refresh);
    });
  });
  root.querySelector('[data-act="copy"]')?.addEventListener('click', () => {
    void navigator.clipboard.writeText(chapters.text);
  });
  const vid = session?.videoId || tab.videoId || 'stream';
  root.querySelector('[data-act="txt"]')?.addEventListener('click', () => {
    download(transcriptFilename(vid), buildTranscript(cues, { timestamps: s.options.transcriptTimestamps }));
  });
  root.querySelector('[data-act="sbv"]')?.addEventListener('click', () => {
    download(sbvFilename(vid), buildSbv(cues));
  });
  root.querySelector('[data-act="srt"]')?.addEventListener('click', () => {
    download(srtFilename(vid), buildSrt(cues));
  });
}

async function bumpOffset(delta: number, absolute?: number): Promise<void> {
  const session = activeSession();
  if (!session) return;
  const next = absolute != null ? absolute : session.timeOffsetMs + delta;
  await setSessionOffset(session.id, next);
  await refresh();
}

async function alignToVod(markId: string, vodElapsedMs: number): Promise<void> {
  const session = activeSession();
  if (!session || !store) return;
  const mark = sessionMarks(store, session.id).find((m) => m.id === markId);
  if (!mark) return;
  await setSessionOffset(session.id, offsetFromAnchor(mark.rawElapsedMs, vodElapsedMs));
  await refresh();
}

async function askTab(): Promise<void> {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = active?.url || '';
  if (!url.includes('youtube.com')) {
    tab = { type: 'TAB_CONTEXT', onYoutube: false };
    render();
    return;
  }
  try {
    const result = await chrome.runtime.sendMessage({ type: 'GET_TAB_CONTEXT' } satisfies RuntimeMessage);
    tab =
      result && typeof result === 'object' && (result as { type?: string }).type === 'TAB_CONTEXT'
        ? (result as Extract<RuntimeMessage, { type: 'TAB_CONTEXT' }>)
        : { type: 'TAB_CONTEXT', onYoutube: true };
    if (!tab.videoId && active?.title) tab = { ...tab, title: active.title };
  } catch {
    tab = { type: 'TAB_CONTEXT', onYoutube: true, title: active?.title, needsReload: true };
  }
  await refresh();
}

chrome.runtime.onMessage.addListener((msg: RuntimeMessage) => {
  if (msg?.type === 'FOCUS_MARK_INPUT') {
    lastMarkId = 'focus';
    document.getElementById('marktitle')?.focus();
  }
  if (msg?.type === 'SESSION_ENDED') void askTab();
});

chrome.storage.onChanged.addListener(() => {
  void refresh();
});

void askTab();
setInterval(() => void askTab(), 2000);

window.addEventListener(
  'keydown',
  (e) => {
    const which = isLivemarkHotkey(e);
    if (!which) return;
    e.preventDefault();
    if (which === 'save-mark') {
      void chrome.runtime.sendMessage({ type: 'MARK_NOW', source: 'hotkey' } satisfies RuntimeMessage);
      lastMarkId = 'focus';
      setTimeout(() => void refresh(), 250);
    }
  },
  true,
);

void loadStore().then((s) => {
  if (s.options.defaultOffsetMs) void saveOptions({});
});
