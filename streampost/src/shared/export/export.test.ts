import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CaptionCue, TimestampMark } from '../types.ts';
import { buildChapterBlock } from './chapters.ts';
import { buildSbv } from './sbv.ts';
import { buildSrt } from './srt.ts';
import { buildTranscript } from './transcript.ts';
import { applyOffset, formatChapterTime, formatSbvTimestamp, formatSrtTimestamp, offsetFromAnchor, parseClockInput } from '../time.ts';

function mark(partial: Partial<TimestampMark> & { elapsedMs: number; title: string }): TimestampMark {
  return {
    id: partial.id ?? crypto.randomUUID(),
    sessionId: 's1',
    source: 'button',
    rawElapsedMs: partial.rawElapsedMs ?? partial.elapsedMs,
    createdAtMs: 0,
    createdByRole: 'owner',
    ...partial,
  };
}

function cue(partial: Partial<CaptionCue> & { startMs: number; text: string }): CaptionCue {
  return {
    id: partial.id ?? crypto.randomUUID(),
    sessionId: 's1',
    endMs: partial.endMs ?? partial.startMs + 2000,
    source: 'youtube-live-cc',
    capturedAtMs: 0,
    ...partial,
  };
}

test('chapter times under and over one hour', () => {
  assert.equal(formatChapterTime(0), '0:00');
  assert.equal(formatChapterTime(72_000), '1:12');
  assert.equal(formatChapterTime(3_753_000), '1:02:33');
});

test('prepends stream start unless first mark is 0:00', () => {
  const withStart = buildChapterBlock([mark({ elapsedMs: 252_000, title: 'Intro' })]);
  assert.match(withStart.text, /^0:00 Stream start/);
  assert.equal(withStart.needsMoreForYoutube, true);

  const alreadyZero = buildChapterBlock([mark({ elapsedMs: 0, title: 'Hello' })]);
  assert.equal(alreadyZero.text.split('\n')[0], '0:00 Hello');
});

test('offset +5s changes exported chapter times', () => {
  const raw = mark({ rawElapsedMs: 10_000, elapsedMs: 10_000, title: 'A' });
  const shifted = { ...raw, elapsedMs: applyOffset(raw.rawElapsedMs, 5_000) };
  const block = buildChapterBlock([shifted], { prependStreamStart: false });
  assert.equal(block.text, '0:15 A');
});

test('parseClockInput reads VOD clocks including SBV millis', () => {
  assert.equal(parseClockInput('12:40'), 760_000);
  assert.equal(parseClockInput('1:02:33'), 3_753_000);
  assert.equal(parseClockInput('0:00:00.560'), 560);
  assert.equal(parseClockInput('00:00:01,500'), 1_500);
  assert.equal(parseClockInput('1:99'), null);
  assert.equal(parseClockInput('12'), null);
  assert.equal(parseClockInput(''), null);
});

test('aligning one mark to the VOD clock shifts SBV with it', () => {
  const rawMs = 760_000;
  const vodMs = 767_000;
  const offset = offsetFromAnchor(rawMs, vodMs);
  assert.equal(offset, 7_000);
  const cueStart = applyOffset(rawMs, offset);
  assert.equal(formatSbvTimestamp(cueStart), '0:12:47.000');
  const trimmed = offsetFromAnchor(760_000, 742_000);
  assert.equal(trimmed, -18_000);
  assert.equal(applyOffset(760_000, trimmed), 742_000);
});

test('sbv uses H:MM:SS.mmm pairs', () => {
  assert.equal(formatSbvTimestamp(560), '0:00:00.560');
  const text = buildSbv([
    cue({ startMs: 560, endMs: 4880, text: 'Hello chat' }),
    cue({ startMs: 560, endMs: 2000, text: 'Hello chat' }),
  ]);
  assert.match(text, /0:00:00\.560,0:00:04\.880/);
  assert.equal(text.includes('Hello chat'), true);
  assert.equal(text.split('Hello chat').length - 1, 1);
});

test('srt is numbered with comma milliseconds', () => {
  assert.equal(formatSrtTimestamp(1500), '00:00:01,500');
  const text = buildSrt([cue({ startMs: 0, endMs: 1000, text: 'One' })]);
  assert.match(text, /1\n00:00:00,000 --> 00:00:01,000\nOne/);
});

test('transcript prefixes clocks by default', () => {
  const withTs = buildTranscript([cue({ startMs: 65000, text: 'Later' })]);
  assert.equal(withTs.trim(), '[1:05] Later');
  const plain = buildTranscript([cue({ startMs: 65000, text: 'Later' })], { timestamps: false });
  assert.equal(plain.trim(), 'Later');
});
