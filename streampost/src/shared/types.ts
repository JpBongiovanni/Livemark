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
  source: 'youtube-live-cc' | 'manual';
  capturedAtMs: number;
}

export interface StreamPostOptions {
  defaultMarkTitle: string;
  autoPrependStreamStart: boolean;
  transcriptTimestamps: boolean;
  defaultOffsetMs: number;
}

export const DEFAULT_OPTIONS: StreamPostOptions = {
  defaultMarkTitle: 'Mark',
  autoPrependStreamStart: true,
  transcriptTimestamps: true,
  defaultOffsetMs: 0,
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
  | { type: 'PONG' };

export type RuntimeResponse =
  | { ok: true }
  | { ok: false; error: string }
  | Extract<RuntimeMessage, { type: 'TAB_CONTEXT' } | { type: 'PONG' }>;
