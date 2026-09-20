/**
 * Detect videoId + live/vod from public URL and player objects.
 * Isolated selectors — YouTube DOM changes; fall through a list, never throw.
 */

import type { StreamSession } from '../shared/types';

export interface PageContext {
  videoId: string | null;
  title: string;
  status: StreamSession['status'] | 'unknown';
}

function videoIdFromUrl(href: string): string | null {
  try {
    const u = new URL(href);
    const v = u.searchParams.get('v');
    if (v && /^[\w-]{11}$/.test(v)) return v;
    const live = u.pathname.match(/\/live\/([\w-]{11})/);
    if (live) return live[1];
    const shorts = u.pathname.match(/\/shorts\/([\w-]{11})/);
    if (shorts) return shorts[1];
  } catch {
    /* ignore */
  }
  return null;
}

function playerResponse(): Record<string, unknown> | null {
  const w = window as unknown as {
    ytInitialPlayerResponse?: Record<string, unknown>;
  };
  if (w.ytInitialPlayerResponse && typeof w.ytInitialPlayerResponse === 'object') {
    return w.ytInitialPlayerResponse;
  }
  const scripts = document.querySelectorAll('script');
  for (const s of scripts) {
    const text = s.textContent || '';
    if (!text.includes('ytInitialPlayerResponse')) continue;
    const m = text.match(/ytInitialPlayerResponse\s*=\s*(\{[\s\S]*?\});/);
    if (!m) continue;
    try {
      return JSON.parse(m[1]) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  return null;
}

function isLiveFromDom(): boolean | null {
  if (document.querySelector('.ytp-live-badge-is-live')) return true;
  const liveBadge = document.querySelector('.ytp-live-badge');
  if (liveBadge) {
    const liveText = (liveBadge.textContent || '').toLowerCase();
    if (liveText.includes('live') || liveBadge.className.includes('is-live')) return true;
    return true;
  }
  if (document.querySelector('.html5-video-player.ytp-live, .ytp-offline-slate')) {
    if (document.querySelector('.ytp-offline-slate')) return false;
  }
  if (document.querySelector('.html5-video-player.ytp-live')) return true;
  if (document.querySelector('.ytp-offline-slate')) return false;
  const badge = document.querySelector(
    'span.LiveBadge, .badge-style-type-live-now, .ytp-live, ytd-badge-supported-renderer[aria-label*="LIVE" i]',
  );
  if (badge) return true;
  const watching = document.querySelector('[class*="view-count"]');
  const t = watching?.textContent?.toLowerCase() ?? '';
  if (t.includes('watching') && (t.includes('now') || t.includes('waiting'))) return true;
  return null;
}

export function detectPageContext(): PageContext {
  try {
    const href = location.href;
    let videoId = videoIdFromUrl(href);
    let title = document.title.replace(/ - YouTube$/, '').trim();
    let status: PageContext['status'] = 'unknown';

    const pr = playerResponse();
    if (pr) {
      const details = pr.videoDetails as Record<string, unknown> | undefined;
      const micro = pr.microformat as Record<string, unknown> | undefined;
      const renderer = micro?.playerMicroformatRenderer as Record<string, unknown> | undefined;
      const liveDetails = renderer?.liveBroadcastDetails as Record<string, unknown> | undefined;
      if (!videoId && typeof details?.videoId === 'string') videoId = details.videoId;
      if (typeof details?.title === 'string' && details.title) title = details.title;
      if (details?.isLive === true || details?.isLiveContent === true) status = 'live';
      if (liveDetails?.isLiveNow === true) status = 'live';
      if (liveDetails?.isLiveNow === false && details?.isLiveContent === true) status = 'ended';
    }

    const liveDom = isLiveFromDom();
    if (status === 'unknown') {
      if (liveDom === true) status = 'live';
      else if (href.includes('/live')) status = 'live';
      else if (liveDom === false) status = 'vod';
      else status = videoId ? 'vod' : 'unknown';
    }

    const h1 = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, h1 yt-formatted-string');
    if (h1?.textContent?.trim()) title = h1.textContent.trim();

    return { videoId, title, status };
  } catch (err) {
    console.debug('[Livemark] detectPageContext', err);
    return { videoId: null, title: '', status: 'unknown' };
  }
}
