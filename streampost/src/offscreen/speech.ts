/**
 * Offscreen SpeechRecognition. Chrome's Web Speech API listens to the mic
 * (the streamer's voice), not delayed YouTube CC. Partials update the mark
 * title; finals also become transcript cues stamped with the player clock.
 */

interface Rec {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((event: {
    resultIndex: number;
    results: ArrayLike<{ isFinal: boolean; 0?: { transcript?: string } }>;
  }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

const SpeechRec = (
  window as unknown as { webkitSpeechRecognition?: new () => Rec; SpeechRecognition?: new () => Rec }
).webkitSpeechRecognition || (window as unknown as { SpeechRecognition?: new () => Rec }).SpeechRecognition;

let rec: Rec | null = null;
let wantOn = false;
let lastPartialSent = '';

function post(msg: Record<string, unknown>): void {
  chrome.runtime.sendMessage(msg).catch(() => undefined);
}

function start(): void {
  wantOn = true;
  if (!SpeechRec) {
    post({ type: 'VOICE_STATUS', listening: false, error: 'Speech recognition is not available in this Chrome.' });
    return;
  }
  if (rec) {
    try {
      rec.start();
    } catch {
      /* already started */
    }
    return;
  }
  rec = new SpeechRec();
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = navigator.language || 'en-US';
  rec.onresult = (event) => {
    let interim = '';
    let finals = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const piece = event.results[i][0]?.transcript || '';
      if (event.results[i].isFinal) finals += `${piece} `;
      else interim += piece;
    }
    const finalText = finals.replace(/\s+/g, ' ').trim();
    const interimText = interim.replace(/\s+/g, ' ').trim();
    if (finalText) post({ type: 'VOICE_FINAL', text: finalText });
    if (interimText && interimText !== lastPartialSent) {
      lastPartialSent = interimText;
      post({ type: 'VOICE_PARTIAL', text: interimText });
    }
  };
  rec.onerror = (event) => {
    if (event.error === 'no-speech' || event.error === 'aborted') return;
    const hint =
      event.error === 'not-allowed'
        ? 'Microphone permission denied. Allow mic for Livemark in Chrome site settings.'
        : event.error;
    post({ type: 'VOICE_STATUS', listening: false, error: hint });
  };
  rec.onend = () => {
    if (!wantOn) {
      post({ type: 'VOICE_STATUS', listening: false });
      return;
    }
    window.setTimeout(() => {
      if (!wantOn || !rec) return;
      try {
        rec.start();
        post({ type: 'VOICE_STATUS', listening: true, error: '' });
      } catch {
        /* ignore restart races */
      }
    }, 250);
  };
  try {
    rec.start();
    post({ type: 'VOICE_STATUS', listening: true, error: '' });
  } catch (err) {
    post({ type: 'VOICE_STATUS', listening: false, error: String(err) });
  }
}

function stop(): void {
  wantOn = false;
  lastPartialSent = '';
  try {
    rec?.stop();
  } catch {
    /* ignore */
  }
  rec = null;
  post({ type: 'VOICE_STATUS', listening: false, error: '' });
}

chrome.runtime.onMessage.addListener((msg: { type?: string }) => {
  if (msg?.type === 'VOICE_START') start();
  if (msg?.type === 'VOICE_STOP') stop();
});

start();
