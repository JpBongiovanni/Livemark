/**
 * Livemark domain types.
 * v1 is owner-only; role/channel fields exist so collab can land without
 * rewriting storage or the session model.
 */

export type Role = 'owner' | 'mod' | 'editor'; // v1 only uses 'owner'

export interface UserContext {
  role: Role;
  channelId?: string; // filled later via OAuth
  youtubeUserId?: string; // filled later
}

export interface StreamSession {
  id: string;
  videoId: string;
  title: string;
  startedAtMs: number;
  endedAtMs?: number;
  liveStartEpochMs?: number;
  status: 'live' | 'ended' | 'vod';
  /** User-adjustable correction applied on export (and at mark write). */
  timeOffsetMs: number;
  ownerOnly: true;
}

export interface TimestampMark {
  id: string;
  sessionId: string;
  source: 'hotkey' | 'button' | 'auto';
  rawElapsedMs: number;
  elapsedMs: number;
  title: string;
  note?: string;
  createdAtMs: number;
  createdByRole: Role;
}

export interface CaptionCue {
  id: string;
  sessionId: string;
  startMs: number;
  endMs: number;
  text: string;
  source: 'youtube-live-cc' | 'manual' | 'speech';
  capturedAtMs: number;
}

export interface VoiceState {
  enabled: boolean;
  listening: boolean;
  interim: string;
  lastFinal: string;
  lastFinalAtMs: number;
  error: string;
}

export const DEFAULT_VOICE: VoiceState = {
  enabled: false,
  listening: false,
  interim: '',
  lastFinal: '',
  lastFinalAtMs: 0,
  error: '',
};

export const VOICE_TITLE_WINDOW_MS = 20_000;

export interface StreamPostOptions {
  defaultMarkTitle: string;
  autoPrependStreamStart: boolean;
  transcriptTimestamps: boolean;
  defaultOffsetMs: number;
  voiceTitles: boolean;
}

export const DEFAULT_OPTIONS: StreamPostOptions = {
  defaultMarkTitle: 'Mark',
  autoPrependStreamStart: true,
  transcriptTimestamps: true,
  defaultOffsetMs: 0,
  voiceTitles: false,
};

/** Typed message union between SW, content script, and side panel. */
export type RuntimeMessage =
  | { type: 'MARK_NOW'; source: 'hotkey' | 'button' }
  | { type: 'OPEN_SIDEPANEL' }
  | { type: 'FOCUS_MARK_INPUT' }
  | { type: 'SAVE_MARK'; title: string; note?: string; source?: 'hotkey' | 'button' }
  | { type: 'DELETE_MARK'; id: string }
  | { type: 'UPDATE_MARK'; id: string; title: string; note?: string }
  | { type: 'SET_OFFSET'; offsetMs: number }
  | { type: 'GET_TAB_CONTEXT' }
  | {
      type: 'TAB_CONTEXT';
      onYoutube: boolean;
      videoId?: string;
      title?: string;
      status?: StreamSession['status'];
      rawElapsedMs?: number;
      captionsDetected?: boolean;
      needsReload?: boolean;
    }
  | { type: 'SESSION_ENDED'; sessionId: string; videoId: string }
  | { type: 'PING' }
  | { type: 'PONG' }
  | { type: 'VOICE_ENABLE' }
  | { type: 'VOICE_DISABLE' }
  | { type: 'VOICE_START' }
  | { type: 'VOICE_STOP' }
  | { type: 'VOICE_PARTIAL'; text: string }
  | { type: 'VOICE_FINAL'; text: string }
  | { type: 'VOICE_STATUS'; listening: boolean; error?: string }
  | { type: 'INGEST_SPEECH'; text: string };

export type RuntimeResponse =
  | { ok: true }
  | { ok: false; error: string }
  | Extract<RuntimeMessage, { type: 'TAB_CONTEXT' } | { type: 'PONG' }>;
