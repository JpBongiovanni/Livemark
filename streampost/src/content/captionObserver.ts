/**
 * Observe YouTube live caption chips if CC is on.
 * Do not crash if captions are off. Throttle + merge rolling text.
 */

import type { CaptionCue } from '../shared/types';
import { newId } from '../shared/session';
import { normalizeCueText } from '../shared/export/cues';
import { readPlayerClock } from './playerClock';

const CAPTION_ROOTS = [
  '.ytp-caption-window-container',
  '.caption-window',
  '.ytp-caption-window-bottom',
  '#ytp-caption-window-container',
];

const CAPTION_TEXT = [
  '.ytp-caption-segment',
  '.caption-visual-line',
  'span.captions-text',
  '.ytp-caption-window-container span',
];

export function captionsPresent(): boolean {
  for (const sel of CAPTION_ROOTS) {
    const root = document.querySelector(sel);
    if (root && (root.textContent || '').trim()) return true;
  }
  return false;
}

function readCaptionText(): string {
  for (const sel of CAPTION_TEXT) {
    const nodes = document.querySelectorAll(sel);
    if (!nodes.length) continue;
    const parts: string[] = [];
    nodes.forEach((n) => {
      const t = n.textContent?.trim();
      if (t) parts.push(t);
    });
    if (parts.length) return normalizeCueText(parts.join(' '));
  }
  for (const sel of CAPTION_ROOTS) {
    const t = normalizeCueText(document.querySelector(sel)?.textContent || '');
    if (t) return t;
  }
  return '';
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
      // close previous chip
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
    const targets: Element[] = [document.body];
    for (const sel of CAPTION_ROOTS) {
      const el = document.querySelector(sel);
      if (el) targets.push(el);
    }
    observer = new MutationObserver(schedule);
    for (const t of targets) {
      observer.observe(t, { childList: true, subtree: true, characterData: true });
    }
  };

  bind();
  const rebind = window.setInterval(bind, 4000);

  return () => {
    if (timer != null) window.clearTimeout(timer);
    window.clearInterval(rebind);
    observer?.disconnect();
    if (lastText) flush();
  };
}
