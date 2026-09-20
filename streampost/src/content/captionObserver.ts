/**
 * Observe YouTube live caption chips if CC is on.
 * Do not crash if captions are off. Throttle + merge rolling text.
 *
 * YouTube restyles the overlay often. Prefer several public DOM hooks plus
 * native textTracks — never a single class name.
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

const CC_BUTTON = [
  '.ytp-subtitles-button[aria-pressed="true"]',
  'button.ytp-subtitles-button[aria-pressed="true"]',
  '.ytp-chrome-controls .ytp-subtitles-button[aria-pressed="true"]',
];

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
    if (track.mode === 'disabled') continue;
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
  for (const sel of CC_BUTTON) {
    if (document.querySelector(sel)) return true;
  }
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
  for (const sel of CAPTION_TEXT) {
    const t = textFromNodes(sel);
    if (t) return t;
  }
  for (const sel of CAPTION_ROOTS) {
    const t = normalizeCueText(document.querySelector(sel)?.textContent || '');
    if (t) return t;
  }
  const fromTracks = readTextTracks();
  if (fromTracks) return fromTracks;
  return '';
}

export function captionsPresent(): boolean {
  return captionsEnabled() || Boolean(readCaptionText());
}

export function startCaptionObserver(opts: {
  getSessionId: () => string | null;
  onCues: (cues: CaptionCue[]) => void;
}): () => void {
  let lastText = '';
  let lastStart = 0;
  let timer: number | null = null;
  let observer: MutationObserver | null = null;

  const flush = () => {
    timer = null;
    const text = readCaptionText();
    if (!text) return;
    const sessionId = opts.getSessionId();
    if (!sessionId) return;
    if (text === lastText) return;
    const clock = readPlayerClock();
    const startMs = clock.rawElapsedMs;
    if (lastText) {
      opts.onCues([
        {
          id: newId(),
          sessionId,
          startMs: lastStart,
          endMs: Math.max(lastStart + 400, startMs),
          text: lastText,
          source: 'youtube-live-cc',
          capturedAtMs: Date.now(),
        },
      ]);
    }
    lastText = text;
    lastStart = startMs;
  };

  const schedule = () => {
    if (timer != null) return;
    timer = window.setTimeout(flush, 200);
  };

  const bind = () => {
    observer?.disconnect();
    const targets: Element[] = [];
    const player =
      document.querySelector('#movie_player') ??
      document.querySelector('.html5-video-player') ??
      document.body;
    if (player) targets.push(player);
    for (const sel of CAPTION_ROOTS) {
      const el = document.querySelector(sel);
      if (el && !targets.includes(el)) targets.push(el);
    }
    observer = new MutationObserver(schedule);
    for (const t of targets) {
      observer.observe(t, { childList: true, subtree: true, characterData: true });
    }
  };

  bind();
  const rebind = window.setInterval(bind, 4000);
  const poll = window.setInterval(schedule, 400);

  return () => {
    if (timer != null) window.clearTimeout(timer);
    window.clearInterval(rebind);
    window.clearInterval(poll);
    observer?.disconnect();
    if (lastText) flush();
  };
}
