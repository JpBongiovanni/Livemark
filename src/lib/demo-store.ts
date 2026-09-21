import { create } from "zustand";
import type { CaptionCue, StreamSession, TimestampMark } from "@/lib/streampost";
import { applyOffset, DEFAULT_OPTIONS, offsetFromAnchor } from "@/lib/streampost";
import {
  CAPTION_LINES,
  DEMO_START_MS,
  DEMO_TITLE,
  DEMO_VIDEO_ID,
  SAMPLE_MARKS,
} from "@/lib/demo-script";

const STORAGE_KEY = "streampost.demo.v1";

function nid(): string {
  return crypto.randomUUID();
}

export interface DemoState {
  onYoutube: boolean;
  ccOn: boolean;
  session: StreamSession;
  marks: TimestampMark[];
  cues: CaptionCue[];
  rawElapsedMs: number;
  defaultMarkTitle: string;
  autoPrependStreamStart: boolean;
  transcriptTimestamps: boolean;
  chrono: boolean;
  captionIndex: number;
  lastCaptionText: string;
  draftTitle: string;
  voiceEnabled: boolean;
  voiceInterim: string;
  voiceLastFinal: string;
  voiceError: string;
}

interface DemoActions {
  tick: (deltaMs: number) => void;
  setOnYoutube: (on: boolean) => void;
  setCcOn: (on: boolean) => void;
  setStatus: (status: StreamSession["status"]) => void;
  nudgeOffset: (deltaMs: number) => void;
  setOffsetSeconds: (seconds: number) => void;
  alignMarkToVod: (markId: string, vodElapsedMs: number) => boolean;
  saveMark: (title: string, source: TimestampMark["source"]) => void;
  updateMark: (id: string, title: string) => void;
  deleteMark: (id: string) => void;
  ingestCaption: () => void;
  setChrono: (chrono: boolean) => void;
  setAutoPrepend: (on: boolean) => void;
  setTranscriptTimestamps: (on: boolean) => void;
  loadSample: () => void;
  resetSession: () => void;
  setDraftTitle: (title: string) => void;
  setVoiceEnabled: (on: boolean) => void;
  setVoiceHeard: (partial: { interim?: string; lastFinal?: string; error?: string }) => void;
  ingestSpeech: (text: string) => void;
}

function freshSession(): StreamSession {
  return {
    id: "sp-demo-session",
    videoId: DEMO_VIDEO_ID,
    title: DEMO_TITLE,
    startedAtMs: 0,
    status: "live",
    timeOffsetMs: 0,
    ownerOnly: true,
  };
}

function initial(): DemoState {
  const session = freshSession();
  return {
    onYoutube: true,
    ccOn: true,
    session,
    marks: [],
    cues: [],
    rawElapsedMs: DEMO_START_MS,
    defaultMarkTitle: DEFAULT_OPTIONS.defaultMarkTitle,
    autoPrependStreamStart: DEFAULT_OPTIONS.autoPrependStreamStart,
    transcriptTimestamps: DEFAULT_OPTIONS.transcriptTimestamps,
    chrono: true,
    captionIndex: 0,
    lastCaptionText: "",
    draftTitle: "",
    voiceEnabled: false,
    voiceInterim: "",
    voiceLastFinal: "",
    voiceError: "",
  };
}

function persist(state: DemoState) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        onYoutube: state.onYoutube,
        ccOn: state.ccOn,
        session: state.session,
        marks: state.marks,
        cues: state.cues.slice(-80),
        rawElapsedMs: state.rawElapsedMs,
        defaultMarkTitle: state.defaultMarkTitle,
        autoPrependStreamStart: state.autoPrependStreamStart,
        transcriptTimestamps: state.transcriptTimestamps,
        chrono: state.chrono,
        captionIndex: state.captionIndex,
        lastCaptionText: state.lastCaptionText,
      }),
    );
  } catch {
    /* ignore quota */
  }
}

export const useDemoStore = create<DemoState & DemoActions>()((set, get) => ({
  ...initial(),

  tick: (deltaMs) => {
    const { session } = get();
    if (session.status !== "live") return;
    set({ rawElapsedMs: get().rawElapsedMs + deltaMs });
  },

  setOnYoutube: (on) => set({ onYoutube: on }),

  setCcOn: (on) => set({ ccOn: on, lastCaptionText: on ? get().lastCaptionText : "" }),

  setStatus: (status) =>
    set((s) => ({
      session: {
        ...s.session,
        status,
        endedAtMs: status === "live" ? undefined : Date.now(),
      },
    })),

  nudgeOffset: (deltaMs) =>
    set((s) => ({
      session: { ...s.session, timeOffsetMs: s.session.timeOffsetMs + deltaMs },
    })),

  setOffsetSeconds: (seconds) =>
    set((s) => ({
      session: { ...s.session, timeOffsetMs: Math.round(seconds * 1000) },
    })),

  alignMarkToVod: (markId, vodElapsedMs) => {
    const mark = get().marks.find((m) => m.id === markId);
    if (!mark) return false;
    set((s) => ({
      session: {
        ...s.session,
        timeOffsetMs: offsetFromAnchor(mark.rawElapsedMs, vodElapsedMs),
      },
    }));
    return true;
  },

  saveMark: (title, source) => {
    const {
      session,
      rawElapsedMs,
      defaultMarkTitle,
      draftTitle,
      lastCaptionText,
      cues,
      voiceInterim,
      voiceLastFinal,
    } = get();
    const fromCue = [...cues].sort((a, b) => b.capturedAtMs - a.capturedAtMs)[0]?.text || "";
    const fromVoice = (voiceInterim || voiceLastFinal).replace(/\s+/g, " ").trim().slice(0, 80);
    const fromCaption = (lastCaptionText || fromCue).replace(/\s+/g, " ").trim().slice(0, 80);
    const mark: TimestampMark = {
      id: nid(),
      sessionId: session.id,
      source,
      rawElapsedMs,
      elapsedMs: applyOffset(rawElapsedMs, session.timeOffsetMs),
      title: (title || draftTitle).trim() || fromVoice || fromCaption || defaultMarkTitle || "Mark",
      createdAtMs: Date.now(),
      createdByRole: "owner",
    };
    set((s) => ({ marks: [...s.marks, mark], draftTitle: "" }));
  },

  updateMark: (id, title) =>
    set((s) => ({
      marks: s.marks.map((m) => (m.id === id ? { ...m, title } : m)),
    })),

  deleteMark: (id) => set((s) => ({ marks: s.marks.filter((m) => m.id !== id) })),

  ingestCaption: () => {
    const { ccOn, session, lastCaptionText, captionIndex, rawElapsedMs } = get();
    if (!ccOn || session.status !== "live") return;
    const text = CAPTION_LINES[captionIndex % CAPTION_LINES.length];
    if (!text || text === lastCaptionText) {
      set({ captionIndex: captionIndex + 1 });
      return;
    }
    const cue: CaptionCue = {
      id: nid(),
      sessionId: session.id,
      startMs: rawElapsedMs,
      endMs: rawElapsedMs + 2800,
      text,
      source: "youtube-live-cc",
      capturedAtMs: Date.now(),
    };
    set((s) => ({
      cues: [...s.cues, cue],
      lastCaptionText: text,
      captionIndex: s.captionIndex + 1,
    }));
  },

  setChrono: (chrono) => set({ chrono }),
  setAutoPrepend: (on) => set({ autoPrependStreamStart: on }),
  setTranscriptTimestamps: (on) => set({ transcriptTimestamps: on }),

  loadSample: () => {
    const session = get().session;
    const marks: TimestampMark[] = SAMPLE_MARKS.map((m) => ({
      id: nid(),
      sessionId: session.id,
      source: "auto",
      rawElapsedMs: m.elapsedMs,
      elapsedMs: applyOffset(m.elapsedMs, session.timeOffsetMs),
      title: m.title,
      createdAtMs: Date.now(),
      createdByRole: "owner",
    }));
    const cues: CaptionCue[] = CAPTION_LINES.slice(0, 6).map((text, i) => ({
      id: nid(),
      sessionId: session.id,
      startMs: 72_000 + i * 90_000,
      endMs: 72_000 + i * 90_000 + 2500,
      text,
      source: "youtube-live-cc",
      capturedAtMs: Date.now(),
    }));
    set({
      marks,
      cues,
      lastCaptionText: cues[cues.length - 1]?.text ?? "",
      captionIndex: 6,
      onYoutube: true,
      ccOn: true,
    });
  },

  resetSession: () =>
    set({ ...initial(), onYoutube: get().onYoutube, ccOn: get().ccOn, draftTitle: "" }),
  setDraftTitle: (title) => set({ draftTitle: title }),
  setVoiceEnabled: (on) =>
    set({
      voiceEnabled: on,
      voiceError: on ? "" : get().voiceError,
      voiceInterim: on ? get().voiceInterim : "",
    }),
  setVoiceHeard: (partial) =>
    set({
      voiceInterim: partial.interim ?? get().voiceInterim,
      voiceLastFinal: partial.lastFinal ?? get().voiceLastFinal,
      voiceError: partial.error ?? get().voiceError,
    }),
  ingestSpeech: (text) => {
    const clean = text.replace(/\s+/g, " ").trim();
    if (!clean) return;
    const { session, rawElapsedMs } = get();
    const cue: CaptionCue = {
      id: nid(),
      sessionId: session.id,
      startMs: rawElapsedMs,
      endMs: rawElapsedMs + 2000,
      text: clean,
      source: "speech",
      capturedAtMs: Date.now(),
    };
    set((s) => ({
      cues: [...s.cues, cue],
      voiceLastFinal: clean,
      voiceInterim: "",
    }));
  },
}));

export function hydrateDemoStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<DemoState>;
    if (!parsed.session?.id) return;
    useDemoStore.setState({
      onYoutube: parsed.onYoutube ?? true,
      ccOn: parsed.ccOn ?? true,
      session: parsed.session,
      marks: parsed.marks ?? [],
      cues: parsed.cues ?? [],
      rawElapsedMs: parsed.rawElapsedMs ?? DEMO_START_MS,
      defaultMarkTitle: parsed.defaultMarkTitle ?? "Mark",
      autoPrependStreamStart: parsed.autoPrependStreamStart ?? true,
      transcriptTimestamps: parsed.transcriptTimestamps ?? true,
      chrono: parsed.chrono ?? true,
      captionIndex: parsed.captionIndex ?? 0,
      lastCaptionText: parsed.lastCaptionText ?? "",
    });
  } catch {
    /* ignore */
  }
}

let persistBound = false;
export function bindDemoPersist() {
  if (persistBound) return;
  persistBound = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  useDemoStore.subscribe((state) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => persist(state), 400);
  });
}
