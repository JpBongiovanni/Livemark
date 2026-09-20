import type { CaptionCue } from '../types.ts';
import { formatSrtTimestamp } from '../time.ts';
import { finalizeCues } from './cues.ts';

export function buildSrt(cues: CaptionCue[]): string {
  const finalized = finalizeCues(cues);
  const blocks: string[] = [];
  let i = 1;
  for (const cue of finalized) {
    const text = cue.text.trim();
    if (!text) continue;
    blocks.push(
      `${i}\n${formatSrtTimestamp(cue.startMs)} --> ${formatSrtTimestamp(cue.endMs)}\n${text}`,
    );
    i += 1;
  }
  return blocks.join('\n\n') + (blocks.length ? '\n' : '');
}

export function srtFilename(videoId: string, date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${videoId || 'stream'}-${y}${m}${d}.srt`;
}
