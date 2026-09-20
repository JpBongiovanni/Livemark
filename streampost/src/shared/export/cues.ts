import type { CaptionCue } from '../types.ts';

const DEFAULT_CUE_MS = 3000;
const OVERLAP_GAP_MS = 50;

export function normalizeCueText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function similar(a: string, b: string): boolean {
  const x = normalizeCueText(a).toLowerCase();
  const y = normalizeCueText(b).toLowerCase();
  if (!x || !y) return false;
  if (x === y) return true;
  if (x.includes(y) || y.includes(x)) return true;
  return false;
}

/**
 * Collapse rolling live-CC chips (same/overlapping window, near-identical text).
 * Keep the later, longer chip when one extends the other.
 */
export function dedupeCaptionCues(cues: CaptionCue[]): CaptionCue[] {
  const sorted = [...cues].sort((a, b) => a.startMs - b.startMs || a.capturedAtMs - b.capturedAtMs);
  const out: CaptionCue[] = [];
  for (const cue of sorted) {
    const text = normalizeCueText(cue.text);
    if (!text) continue;
    const last = out[out.length - 1];
    if (last && similar(last.text, text)) {
      const overlap = cue.startMs <= last.endMs + 400;
      if (overlap) {
        const keepLonger = text.length >= normalizeCueText(last.text).length;
        if (keepLonger) {
          out[out.length - 1] = {
            ...cue,
            text,
            startMs: Math.min(last.startMs, cue.startMs),
            endMs: Math.max(last.endMs, cue.endMs),
          };
        } else {
          last.endMs = Math.max(last.endMs, cue.endMs);
        }
        continue;
      }
    }
    out.push({ ...cue, text });
  }
  return out;
}

/** Fill missing ends: start+3s or next.start-50ms, whichever is safer. */
export function finalizeCues(cues: CaptionCue[]): CaptionCue[] {
  const deduped = dedupeCaptionCues(cues);
  return deduped.map((cue, i) => {
    const next = deduped[i + 1];
    let end = cue.endMs;
    if (!Number.isFinite(end) || end <= cue.startMs) {
      const fallback = cue.startMs + DEFAULT_CUE_MS;
      if (next) {
        end = Math.min(fallback, Math.max(cue.startMs + 200, next.startMs - OVERLAP_GAP_MS));
      } else {
        end = fallback;
      }
    } else if (next && end > next.startMs) {
      end = Math.max(cue.startMs + 200, next.startMs - OVERLAP_GAP_MS);
    }
    return { ...cue, endMs: end };
  });
}
