/**
 * chrome.storage.local persistence. Cap 20 sessions FIFO so v1 never grows unbounded.
 */

import type { CaptionCue, StreamPostOptions, StreamSession, TimestampMark, VoiceState } from './types.ts';
import { DEFAULT_OPTIONS, DEFAULT_VOICE } from './types.ts';

const SESSION_CAP = 20;

const KEYS = {
  sessions: 'sp.sessions',
  marks: 'sp.marks',
  cues: 'sp.cues',
  options: 'sp.options',
  activeSessionId: 'sp.activeSessionId',
  voice: 'sp.voice',
} as const;

export interface StoreShape {
  sessions: StreamSession[];
  marks: TimestampMark[];
  cues: CaptionCue[];
  options: StreamPostOptions;
  activeSessionId: string | null;
  voice: VoiceState;
}

function emptyStore(): StoreShape {
  return {
    sessions: [],
    marks: [],
    cues: [],
    options: { ...DEFAULT_OPTIONS },
    activeSessionId: null,
    voice: { ...DEFAULT_VOICE },
  };
}

function area(): chrome.storage.StorageArea | null {
  try {
    return chrome?.storage?.local ?? null;
  } catch {
    return null;
  }
}

export async function loadStore(): Promise<StoreShape> {
  const a = area();
  if (!a) return emptyStore();
  const raw = await a.get([
    KEYS.sessions,
    KEYS.marks,
    KEYS.cues,
    KEYS.options,
    KEYS.activeSessionId,
    KEYS.voice,
  ]);
  return {
    sessions: Array.isArray(raw[KEYS.sessions]) ? raw[KEYS.sessions] : [],
    marks: Array.isArray(raw[KEYS.marks]) ? raw[KEYS.marks] : [],
    cues: Array.isArray(raw[KEYS.cues]) ? raw[KEYS.cues] : [],
    options: { ...DEFAULT_OPTIONS, ...(raw[KEYS.options] ?? {}) },
    activeSessionId: typeof raw[KEYS.activeSessionId] === 'string' ? raw[KEYS.activeSessionId] : null,
    voice: { ...DEFAULT_VOICE, ...(raw[KEYS.voice] ?? {}) },
  };
}

async function saveStore(store: StoreShape): Promise<void> {
  const a = area();
  if (!a) return;
  await a.set({
    [KEYS.sessions]: store.sessions,
    [KEYS.marks]: store.marks,
    [KEYS.cues]: store.cues,
    [KEYS.options]: store.options,
    [KEYS.activeSessionId]: store.activeSessionId,
    [KEYS.voice]: store.voice,
  });
}

function evictOldest(store: StoreShape): StoreShape {
  if (store.sessions.length <= SESSION_CAP) return store;
  const sorted = [...store.sessions].sort((a, b) => a.startedAtMs - b.startedAtMs);
  const drop = sorted.slice(0, store.sessions.length - SESSION_CAP).map((s) => s.id);
  const dropSet = new Set(drop);
  return {
    ...store,
    sessions: store.sessions.filter((s) => !dropSet.has(s.id)),
    marks: store.marks.filter((m) => !dropSet.has(m.sessionId)),
    cues: store.cues.filter((c) => !dropSet.has(c.sessionId)),
    activeSessionId:
      store.activeSessionId && dropSet.has(store.activeSessionId) ? null : store.activeSessionId,
  };
}

export async function mutateStore(fn: (store: StoreShape) => StoreShape): Promise<StoreShape> {
  const next = evictOldest(fn(await loadStore()));
  await saveStore(next);
  return next;
}

export async function saveOptions(patch: Partial<StreamPostOptions>): Promise<StreamPostOptions> {
  const store = await mutateStore((s) => ({
    ...s,
    options: { ...s.options, ...patch },
  }));
  return store.options;
}

export async function saveVoice(patch: Partial<VoiceState>): Promise<VoiceState> {
  const store = await mutateStore((s) => ({
    ...s,
    voice: { ...s.voice, ...patch },
  }));
  return store.voice;
}

export function sessionMarks(store: StoreShape, sessionId: string): TimestampMark[] {
  return store.marks.filter((m) => m.sessionId === sessionId);
}

export function sessionCues(store: StoreShape, sessionId: string): CaptionCue[] {
  return store.cues.filter((c) => c.sessionId === sessionId);
}
