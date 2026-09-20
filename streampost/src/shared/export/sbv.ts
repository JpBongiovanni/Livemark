import type { CaptionCue } from '../types.ts';
import { formatSbvTimestamp } from '../time.ts';
import { finalizeCues } from './cues.ts';

/**
 * YouTube native SBV:
 *   H:MM:SS.mmm,H:MM:SS.mmm
 *   text
 */
export function buildSbv(cues: CaptionCue[]): string {
  const finalized = finalizeCues(cues);
  const blocks: string[] = [];
  for (const cue of finalized) {
    const text = cue.text.trim();
    if (!text) continue;
    blocks.push(
      `${formatSbvTimestamp(cue.startMs)},${formatSbvTimestamp(cue.endMs)}\n${text}`,
    );
  }
  return blocks.join('\n\n') + (blocks.length ? '\n' : '');
}

export function sbvFilename(videoId: string, date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${videoId || 'stream'}-${y}${m}${d}.sbv`;
}
