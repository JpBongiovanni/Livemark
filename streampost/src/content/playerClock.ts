/**
 * Live player clock.
 * YouTube live video.currentTime is NOT always VOD 0:00. We store the raw
 * value and let the owner nudge session.timeOffsetMs after the replay processes.
 * Never invent a start time.
 */

export interface ClockReading {
  rawElapsedMs: number;
  source: 'video' | 'live-ui' | 'unknown';
}

const LIVE_TIME_SELECTORS = [
  '.ytp-time-current',
  '.ytp-live-badge',
  'span.ytp-time-display',
];

function parseClockText(text: string): number | null {
  const t = text.trim();
  const m = t.match(/(?:(\d+):)?(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = m[1] ? Number(m[1]) : 0;
  const min = Number(m[2]);
  const s = Number(m[3]);
  if (![h, min, s].every(Number.isFinite)) return null;
  return ((h * 3600 + min * 60 + s) * 1000);
}

export function findVideo(): HTMLVideoElement | null {
  return (
    document.querySelector<HTMLVideoElement>('#movie_player video') ??
    document.querySelector<HTMLVideoElement>('ytd-player video') ??
    document.querySelector<HTMLVideoElement>('video.html5-main-video') ??
    document.querySelector<HTMLVideoElement>('video')
  );
}

export function readPlayerClock(video?: HTMLVideoElement | null): ClockReading {
  const el = video ?? findVideo();
  let fromUi: number | null = null;
  for (const sel of LIVE_TIME_SELECTORS) {
    const node = document.querySelector(sel);
    if (!node) continue;
    const parsed = parseClockText(node.textContent || '');
    if (parsed != null) {
      fromUi = parsed;
      break;
    }
  }

  if (el && Number.isFinite(el.currentTime)) {
    const fromVideo = Math.max(0, Math.round(el.currentTime * 1000));
    // Prefer the on-page elapsed live time when it looks like a longer clock
    // than the DVR window currentTime.
    if (fromUi != null && fromUi > fromVideo + 1500) {
      return { rawElapsedMs: fromUi, source: 'live-ui' };
    }
    return { rawElapsedMs: fromVideo, source: 'video' };
  }

  if (fromUi != null) return { rawElapsedMs: fromUi, source: 'live-ui' };
  return { rawElapsedMs: 0, source: 'unknown' };
}
