import type { CaptionCue } from '../types.ts';
import { formatClock } from '../time.ts';
import { finalizeCues } from './cues.ts';

export function buildTranscript(
  cues: CaptionCue[],
  opts: { timestamps: boolean } = { timestamps: true },
): string {
  const finalized = finalizeCues(cues);
  const lines: string[] = [];
  for (const cue of finalized) {
    const text = cue.text.trim();
    if (!text) continue;
    if (opts.timestamps) {
      lines.push(`[${formatClock(cue.startMs)}] ${text}`);
    } else {
      lines.push(text);
    }
  }
  return lines.join('\n') + (lines.length ? '\n' : '');
}

export function transcriptFilename(videoId: string, date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${videoId || 'stream'}-${y}${m}${d}.txt`;
}
