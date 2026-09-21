/**
 * YouTube content script. SPA-safe: rebinds on yt-navigate-finish / popstate /
 * player rebuilds. Never throws past the top-level try/catch.
 */

import type { CaptionCue, RuntimeMessage, StreamSession } from '../shared/types';
import { loadStore } from '../shared/storage';
import {
  addMark,
  ingestCues,
  markSessionEnded,
  titleForQuickMark,
  upsertLiveSession,
} from '../shared/session';
import { detectPageContext } from './streamDetector';
import { findVideo, readPlayerClock } from './playerClock';
import { captionsPresent, readCaptionText, startCaptionObserver } from './captionObserver';
import { isLivemarkHotkey } from '../shared/keys';

const SKIP_FRAME =
  location.pathname.includes('live_chat') || location.href.includes('live_chat_replay');

let currentVideoId: string | null = null;
let currentSessionId: string | null = null;
let lastStatus: StreamSession['status'] | 'unknown' = 'unknown';
let stopCaptions: (() => void) | null = null;
let videoObserver: MutationObserver | null = null;
let lastMarkAt = 0;

function log(...args: unknown[]): void {
  console.debug('[Livemark]', ...args);
}

async function ensureSession(): Promise<void> {
  const ctx = detectPageContext();
  if (!ctx.videoId) {
    currentVideoId = null;
    currentSessionId = null;
    return;
  }
  currentVideoId = ctx.videoId;
  const store = await loadStore();
  const session = await upsertLiveSession({
    videoId: ctx.videoId,
    title: ctx.title,
    defaultOffsetMs: store.options.defaultOffsetMs,
  });
  currentSessionId = session.id;
  if (lastStatus !== ctx.status) log('session', session.id, ctx.videoId, ctx.status);
  if (lastStatus === 'live' && ctx.status !== 'live' && ctx.status !== 'unknown') {
    const ended = await markSessionEnded(ctx.videoId);
    if (ended) {
      chrome.runtime.sendMessage({ type: 'SESSION_ENDED', sessionId: ended.id, videoId: ctx.videoId } satisfies RuntimeMessage).catch(() => undefined);
    }
  }
  lastStatus = ctx.status === 'unknown' ? lastStatus : ctx.status;
}

function attachCaptionObserver(): void {
  stopCaptions?.();
  stopCaptions = startCaptionObserver({
    getSessionId: () => currentSessionId,
    onCues: (cues: CaptionCue[]) => {
      ingestCues(cues).catch((err) => log('ingest', err));
    },
  });
}

function watchPlayerRebuild(): void {
  videoObserver?.disconnect();
  let lastVideo: HTMLVideoElement | null = null;
  const maybeRebind = () => {
    const video = findVideo();
    if (!video || video === lastVideo) return;
    lastVideo = video;
    attachCaptionObserver();
  };
  videoObserver = new MutationObserver(maybeRebind);
  videoObserver.observe(document.documentElement, { childList: true, subtree: true });
  maybeRebind();
}

async function snapshotMark(source: 'hotkey' | 'button', title?: string): Promise<void> {
  if (source === 'hotkey' && Date.now() - lastMarkAt < 600) return;
  lastMarkAt = Date.now();
  await ensureSession();
  const store = await loadStore();
  const session = store.sessions.find((s) => s.id === currentSessionId);
  if (!session) {
    log('no session to mark');
    return;
  }
  const clock = readPlayerClock();
  const typed = title?.trim();
  const label = typed || titleForQuickMark(store, session.id, readCaptionText());
  await addMark({ session, rawElapsedMs: clock.rawElapsedMs, title: label, source });
  chrome.runtime.sendMessage({ type: 'FOCUS_MARK_INPUT' } satisfies RuntimeMessage).catch(() => undefined);
}

async function ingestSpeech(text: string): Promise<void> {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return;
  await ensureSession();
  if (!currentSessionId) return;
  const clock = readPlayerClock();
  await ingestCues([
    {
      id: crypto.randomUUID(),
      sessionId: currentSessionId,
      startMs: clock.rawElapsedMs,
      endMs: clock.rawElapsedMs + 2000,
      text: clean,
      source: 'speech',
      capturedAtMs: Date.now(),
    },
  ]);
}

function tabContext() {
  const ctx = detectPageContext();
  const clock = readPlayerClock();
  return {
    type: 'TAB_CONTEXT' as const,
    onYoutube: true,
    videoId: ctx.videoId ?? undefined,
    title: ctx.title,
    status: ctx.status === 'unknown' ? undefined : ctx.status,
    rawElapsedMs: clock.rawElapsedMs,
    captionsDetected: captionsPresent(),
  };
}

chrome.runtime.onMessage.addListener((msg: RuntimeMessage, _s, sendResponse) => {
  void (async () => {
    try {
      if (!msg || typeof msg !== 'object' || !('type' in msg)) return;
      if (msg.type === 'MARK_NOW') {
        await snapshotMark(msg.source);
        sendResponse({ ok: true });
        return;
      }
      if (msg.type === 'SAVE_MARK') {
        await snapshotMark(msg.source ?? 'button', msg.title);
        sendResponse({ ok: true });
        return;
      }
      if (msg.type === 'INGEST_SPEECH') {
        await ingestSpeech(msg.text);
        sendResponse({ ok: true });
        return;
      }
      if (msg.type === 'GET_TAB_CONTEXT' || msg.type === 'PING') {
        await ensureSession();
        sendResponse(msg.type === 'PING' ? { type: 'PONG' } : tabContext());
        return;
      }
      sendResponse({ ok: true });
    } catch (err) {
      log('onMessage', err);
      sendResponse({ ok: false, error: String(err) });
    }
  })();
  return true;
});

function onNavigate(): void {
  try {
    void ensureSession().then(attachCaptionObserver);
  } catch (err) {
    log('navigate', err);
  }
}

try {
  if (!SKIP_FRAME) {
    window.addEventListener(
      'keydown',
      (e) => {
        const which = isLivemarkHotkey(e);
        if (!which) return;
        e.preventDefault();
        e.stopPropagation();
        if (which === 'save-mark') void snapshotMark('hotkey');
        if (which === 'open-panel') {
          chrome.runtime.sendMessage({ type: 'OPEN_SIDEPANEL' } satisfies RuntimeMessage).catch(() => undefined);
        }
      },
      true,
    );
    document.addEventListener('yt-navigate-finish', onNavigate);
    window.addEventListener('popstate', onNavigate);
    watchPlayerRebuild();
    onNavigate();
    setInterval(() => {
      void ensureSession();
    }, 5000);
  }
} catch (err) {
  log('init', err);
}
