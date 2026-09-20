/**
 * Observe YouTube live caption chips if CC is on.
 * Isolated world reads the MAIN-world bridge, the overlay DOM, textTracks,
 * and the player's caption track URL when YouTube exposes one.
 */

import type { CaptionCue } from '../shared/types';
import { newId } from '../shared/session';
import { normalizeCueText } from '../shared/export/cues';
import { findVideo, readPlayerClock } from './playerClock';

const CAPTION_ROOTS = [
  '.ytp-caption-window-container',
  '#ytp-caption-window-container',
  '.ytp-caption-window-bottom',
  '.ytp-caption-window-rollup',
  '.ytp-caption-window',
  '.caption-window',
  '[id^="caption-window"]',
  '.html5-video-player .captions-text',
];

const CAPTION_TEXT = [
  '.ytp-caption-segment',
  '.caption-visual-line',
  'span.captions-text',
  '.captions-text',
  '.ytp-caption-window-container span',
  '.caption-window span',
  '[class*="caption-segment"]',
];

function bridge(): HTMLElement | null {
  return document.getElementById('livemark-bridge');
}

function textFromNodes(selector: string): string {
  const nodes = document.querySelectorAll(selector);
  if (!nodes.length) return '';
  const parts: string[] = [];
  nodes.forEach((n) => {
    const t = n.textContent?.trim();
    if (t) parts.push(t);
  });
  return normalizeCueText(parts.join(' '));
}

function readTextTracks(): string {
  const video = findVideo();
  const tracks = video?.textTracks;
  if (!tracks?.length) return '';
  const parts: string[] = [];
  for (let i = 0; i < tracks.length; i++) {
    const track = tracks[i];
    const cues = track.activeCues;
    if (!cues) continue;
    for (let j = 0; j < cues.length; j++) {
      const cue = cues[j] as { text?: string };
      if (cue.text) parts.push(cue.text);
    }
  }
  return normalizeCueText(parts.join(' '));
}

export function captionsEnabled(): boolean {
  const node = bridge();
  if (node?.dataset.cc === '1') return true;
  if (document.querySelector('.ytp-subtitles-button[aria-pressed="true"]')) return true;
  for (const sel of CAPTION_ROOTS) {
    if (document.querySelector(sel)) return true;
  }
  const video = findVideo();
  if (video?.textTracks) {
    for (let i = 0; i < video.textTracks.length; i++) {
      if (video.textTracks[i].mode === 'showing') return true;
    }
  }
  return false;
}

export function readCaptionText(): string {
  const fromBridge = normalizeCueText(bridge()?.dataset.text || '');
  if (fromBridge) return fromBridge;
  for (const sel of CAPTION_TEXT) {
    const t = textFromNodes(sel);
    if (t) return t;
  }
  for (const sel of CAPTION_ROOTS) {
    const t = normalizeCueText(document.querySelector(sel)?.textContent || '');
    if (t) return t;
  }
  return readTextTracks();
}

export function captionsPresent(): boolean {
  return captionsEnabled() || Boolean(readCaptionText());
}

function emitCue(
  sessionId: string,
  startMs: number,
  endMs: number,
  text: string,
  onCues: (cues: CaptionCue[]) => void,
): void {
  onCues([
    {
      id: newId(),
      sessionId,
      startMs,
      endMs: Math.max(startMs + 400, endMs),
      text,
      source: 'youtube-live-cc',
      capturedAtMs: Date.now(),
    },
  ]);
}

async function pullTimedText(url: string, afterMs: number): Promise<{ text: string; startMs: number } | null> {
  try {
    const sep = url.includes('?') ? '&' : '?';
    const res = await fetch(`${url}${sep}fmt=json3`, { credentials: 'include' });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      events?: { tStartMs?: number; dDurationMs?: number; segs?: { utf8?: string }[] }[];
    };
    const events = data.events || [];
    let best: { text: string; startMs: number } | null = null;
    for (const ev of events) {
      const start = Number(ev.tStartMs) || 0;
      if (start < afterMs) continue;
      const text = normalizeCueText((ev.segs || []).map((s) => s.utf8 || '').join(''));
      if (!text) continue;
      if (!best || start >= best.startMs) best = { text, startMs: start };
    }
    return best;
  } catch {
    return null;
  }
}

export function startCaptionObserver(opts: {
  getSessionId: () => string | null;
  onCues: (cues: CaptionCue[]) => void;
}): () => void {
  let lastText = '';
  let lastStart = 0;
  let lastTimed = -1;
  let timer: number | null = null;
  let observer: MutationObserver | null = null;

  const flush = () => {
    timer = null;
    const text = readCaptionText();
    const sessionId = opts.getSessionId();
    if (!sessionId) return;
    if (!text || text === lastText) return;
    const clock = readPlayerClock();
    const startMs = clock.rawElapsedMs;
    emitCue(sessionId, startMs, startMs + 2000, text, opts.onCues);
    lastText = text;
    lastStart = startMs;
  };

  const schedule = () => {
    if (timer != null) return;
    timer = window.setTimeout(flush, 180);
  };

  const bind = () => {
    observer?.disconnect();
    const targets: Element[] = [];
    const player =
      document.querySelector('#movie_player') ??
      document.querySelector('.html5-video-player') ??
      document.body;
    if (player) targets.push(player);
    const node = bridge();
    if (node) targets.push(node);
    observer = new MutationObserver(schedule);
    for (const t of targets) {
      observer.observe(t, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['data-text', 'data-cc'],
      });
    }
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
    lastStart = next.startMs;
  };

  bind();
  const rebind = window.setInterval(bind, 4000);
  const poll = window.setInterval(schedule, 350);
  const timed = window.setInterval(() => {
    void pollTimed();
  }, 2000);

  return () => {
    if (timer != null) window.clearTimeout(timer);
    window.clearInterval(rebind);
    window.clearInterval(poll);
    window.clearInterval(timed);
    observer?.disconnect();
    if (lastText) flush();
  };
}
