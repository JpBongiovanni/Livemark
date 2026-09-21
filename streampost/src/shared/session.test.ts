import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clipMarkTitle, titleForQuickMark } from './session.ts';
import { DEFAULT_OPTIONS, DEFAULT_VOICE } from './types.ts';
import type { StoreShape } from './storage.ts';

function store(partial: Partial<StoreShape> = {}): StoreShape {
  return {
    sessions: [],
    marks: [],
    cues: [],
    options: { ...DEFAULT_OPTIONS },
    activeSessionId: null,
    voice: { ...DEFAULT_VOICE },
    ...partial,
  };
}

test('quick mark prefers fresh mic speech over captions', () => {
  const now = 1_000_000;
  const s = store({
    voice: {
      ...DEFAULT_VOICE,
      lastFinal: 'Charge shot through the hallway',
      lastFinalAtMs: now - 2_000,
    },
    cues: [
      {
        id: 'c1',
        sessionId: 's1',
        startMs: 1000,
        endMs: 2000,
        text: 'Delayed youtube caption',
        source: 'youtube-live-cc',
        capturedAtMs: now,
      },
    ],
  });
  assert.equal(titleForQuickMark(s, 's1', 'overlay text', now), 'Charge shot through the hallway');
});

test('stale speech falls through to live caption', () => {
  const now = 1_000_000;
  const s = store({
    voice: {
      ...DEFAULT_VOICE,
      lastFinal: 'Old line',
      lastFinalAtMs: now - 60_000,
    },
  });
  assert.equal(titleForQuickMark(s, 's1', 'Heart tank left', now), 'Heart tank left');
});

test('clipMarkTitle stays at 80 chars on a word', () => {
  const long = 'This is a very long caption line that should be clipped before eighty characters pass the limit here';
  const clipped = clipMarkTitle(long);
  assert.ok(clipped.length <= 80);
  assert.ok(!clipped.endsWith('th'));
});
