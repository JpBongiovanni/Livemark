/**
 * Runs in the page MAIN world so we can read ytplayer state the isolated
 * content script cannot see. Writes a hidden DOM node the isolated world polls.
 */

interface PlayerResponse {
  captions?: {
    playerCaptionsTracklistRenderer?: {
      captionTracks?: { baseUrl?: string; languageCode?: string; kind?: string }[];
    };
  };
}

type PlayerEl = HTMLElement & { getPlayerResponse?: () => PlayerResponse };

const SELECTORS = [
  '.ytp-caption-segment',
  '.caption-visual-line',
  'span.captions-text',
  '.captions-text',
  '.ytp-caption-window-container',
  '.caption-window',
  '.ytp-caption-window-rollup',
  '#movie_player [aria-live]',
];

function captionText(): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const sel of SELECTORS) {
    document.querySelectorAll(sel).forEach((n) => {
      const t = (n.textContent || '').replace(/\s+/g, ' ').trim();
      if (t && !seen.has(t)) {
        seen.add(t);
        parts.push(t);
      }
    });
  }
  return parts.sort((a, b) => b.length - a.length)[0] || '';
}

function ccOn(): boolean {
  if (document.querySelector('.ytp-subtitles-button[aria-pressed="true"]')) return true;
  if (document.querySelector('.ytp-caption-window-container, .caption-window, [id^="caption-window"]')) {
    return true;
  }
  return false;
}

function trackUrl(): string {
  try {
    const el = document.getElementById('movie_player') as PlayerEl | null;
    const fromPlayer = el?.getPlayerResponse?.();
    const fromWindow = (window as unknown as { ytInitialPlayerResponse?: PlayerResponse }).ytInitialPlayerResponse;
    const pr = fromPlayer ?? fromWindow;
    const tracks = pr?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
    if (!Array.isArray(tracks) || !tracks.length) return '';
    const asr = tracks.find((t) => t.kind === 'asr' && t.baseUrl) ?? tracks.find((t) => t.baseUrl);
    return asr?.baseUrl || '';
  } catch {
    return '';
  }
}

function publish(): void {
  let node = document.getElementById('livemark-bridge');
  if (!node) {
    node = document.createElement('div');
    node.id = 'livemark-bridge';
    node.setAttribute('hidden', '');
    node.style.display = 'none';
    document.documentElement.appendChild(node);
  }
  node.dataset.cc = ccOn() ? '1' : '0';
  node.dataset.text = captionText();
  node.dataset.track = trackUrl();
}

publish();
window.setInterval(publish, 350);
