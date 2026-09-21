import type { CaptionCue, StreamSession, TimestampMark } from './types.ts';
import { VOICE_TITLE_WINDOW_MS } from './types.ts';
import { applyOffset } from './time.ts';
import { mutateStore, sessionCues, type StoreShape } from './storage.ts';

export function newId(): string {
  return crypto.randomUUID();
}

export function clipMarkTitle(text: string, max = 80): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return (sp > 32 ? cut.slice(0, sp) : cut).trim();
}

/** Hotkey with no typed title: what you just said, else latest caption, else Mark. */
export function titleForQuickMark(
  store: StoreShape,
  sessionId: string,
  liveText?: string,
  now = Date.now(),
): string {
  const voice = store.voice;
  const freshVoice = now - (voice?.lastFinalAtMs || 0) < VOICE_TITLE_WINDOW_MS;
  const fromVoice = clipMarkTitle(voice?.interim || (freshVoice ? voice?.lastFinal : '') || '');
  if (fromVoice) return fromVoice;
  const live = clipMarkTitle(liveText || '');
  if (live) return live;
  const cues = sessionCues(store, sessionId).sort(
    (a, b) => b.capturedAtMs - a.capturedAtMs || b.startMs - a.startMs,
  );
  const fromCue = clipMarkTitle(cues[0]?.text || '');
  if (fromCue) return fromCue;
  return (store.options.defaultMarkTitle || 'Mark').trim() || 'Mark';
}

export async function upsertLiveSession(input: {
  videoId: string;
  title: string;
  defaultOffsetMs: number;
}): Promise<StreamSession> {
  let created: StreamSession | null = null;
  await mutateStore((store) => {
    const existing = store.sessions.find(
      (s) => s.videoId === input.videoId && (s.status === 'live' || s.status === 'ended'),
    );
    if (existing && existing.status === 'live') {
      created = {
        ...existing,
        title: input.title || existing.title,
      };
      return {
        ...store,
        sessions: store.sessions.map((s) => (s.id === existing.id ? created! : s)),
        activeSessionId: existing.id,
      };
    }
    const session: StreamSession = {
      id: newId(),
      videoId: input.videoId,
      title: input.title || input.videoId,
      startedAtMs: Date.now(),
      status: 'live',
      timeOffsetMs: input.defaultOffsetMs,
      ownerOnly: true,
    };
    created = session;
    return {
      ...store,
      sessions: [...store.sessions, session],
      activeSessionId: session.id,
    };
  });
  return created!;
}

export async function markSessionEnded(videoId: string): Promise<StreamSession | null> {
  let ended: StreamSession | null = null;
  await mutateStore((store) => {
    const live = store.sessions.find((s) => s.videoId === videoId && s.status === 'live');
    if (!live) return store;
    ended = { ...live, status: 'ended', endedAtMs: Date.now() };
    return {
      ...store,
      sessions: store.sessions.map((s) => (s.id === live.id ? ended! : s)),
    };
  });
  return ended;
}

export async function setSessionOffset(sessionId: string, offsetMs: number): Promise<void> {
  await mutateStore((store) => ({
    ...store,
    sessions: store.sessions.map((s) => (s.id === sessionId ? { ...s, timeOffsetMs: offsetMs } : s)),
  }));
}

export async function addMark(input: {
  session: StreamSession;
  rawElapsedMs: number;
  title: string;
  source: TimestampMark['source'];
}): Promise<TimestampMark> {
  const mark: TimestampMark = {
    id: newId(),
    sessionId: input.session.id,
    source: input.source,
    rawElapsedMs: input.rawElapsedMs,
    elapsedMs: applyOffset(input.rawElapsedMs, input.session.timeOffsetMs),
    title: input.title.trim() || 'Mark',
    createdAtMs: Date.now(),
    createdByRole: 'owner',
  };
  await mutateStore((store) => ({ ...store, marks: [...store.marks, mark] }));
  return mark;
}

export async function updateMark(id: string, patch: { title: string }): Promise<void> {
  await mutateStore((store) => ({
    ...store,
    marks: store.marks.map((m) => (m.id === id ? { ...m, title: patch.title } : m)),
  }));
}

export async function deleteMark(id: string): Promise<void> {
  await mutateStore((store) => ({
    ...store,
    marks: store.marks.filter((m) => m.id !== id),
  }));
}

export async function ingestCues(cues: CaptionCue[]): Promise<void> {
  if (!cues.length) return;
  await mutateStore((store) => ({ ...store, cues: [...store.cues, ...cues] }));
}

export function findSession(store: StoreShape, videoId: string): StreamSession | undefined {
  return (
    store.sessions.find((s) => s.videoId === videoId && s.status === 'live') ??
    store.sessions.filter((s) => s.videoId === videoId).sort((a, b) => b.startedAtMs - a.startedAtMs)[0]
  );
}
