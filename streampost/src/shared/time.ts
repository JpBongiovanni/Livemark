/**
 * Elapsed-time helpers for VOD-relative clocks.
 * YouTube live currentTime is not always VOD 0:00 — owners set offset by
 * lining one known mark up to the replay clock (or a ±1s / ±5s nudge).
 */

export function clampMs(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, Math.round(ms));
}

export function applyOffset(rawElapsedMs: number, offsetMs: number): number {
  return clampMs(rawElapsedMs + offsetMs);
}

/**
 * Offset that maps a live-saved mark onto a VOD timestamp.
 * Negative is valid: YouTube often trims the start of the replay.
 */
export function offsetFromAnchor(rawElapsedMs: number, vodElapsedMs: number): number {
  return Math.round(vodElapsedMs - rawElapsedMs);
}

/**
 * Parse M:SS, MM:SS, H:MM:SS, optional .mmm or ,mmm.
 * Rejects bare integers so "12" is not mistaken for 12 seconds vs 12:00.
 */
export function parseClockInput(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const m = t.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/);
  if (!m) return null;
  const h = m[1] != null ? Number(m[1]) : 0;
  const min = Number(m[2]);
  const s = Number(m[3]);
  const milli = m[4] != null ? Number(m[4].padEnd(3, "0")) : 0;
  if (![h, min, s, milli].every(Number.isFinite)) return null;
  if (min > 59 || s > 59) return null;
  return h * 3_600_000 + min * 60_000 + s * 1000 + milli;
}

/**
 * Under 1 hour: M:SS or MM:SS. At/after 1 hour: H:MM:SS.
 * YouTube chapter lines use this shape.
 */
export function formatChapterTime(elapsedMs: number): string {
  const totalSec = Math.floor(clampMs(elapsedMs) / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const ss = String(s).padStart(2, "0");
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${ss}`;
  }
  return `${m}:${ss}`;
}

/** H:MM:SS.mmm — YouTube SBV. */
export function formatSbvTimestamp(elapsedMs: number): string {
  const ms = clampMs(elapsedMs);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const milli = ms % 1000;
  return `${h}:${pad2(m)}:${pad2(s)}.${pad3(milli)}`;
}

/** HH:MM:SS,mmm — SRT. */
export function formatSrtTimestamp(elapsedMs: number): string {
  const ms = clampMs(elapsedMs);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const milli = ms % 1000;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)},${pad3(milli)}`;
}

/** Compact clock for the side panel: H:MM:SS or M:SS. */
export function formatClock(elapsedMs: number): string {
  const totalSec = Math.floor(clampMs(elapsedMs) / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${pad2(m)}:${pad2(s)}`;
  return `${m}:${pad2(s)}`;
}

export function isZeroChapterTime(elapsedMs: number): boolean {
  return clampMs(elapsedMs) < 500;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function pad3(n: number): string {
  return String(n).padStart(3, "0");
}
