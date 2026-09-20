import type { TimestampMark } from '../types.ts';
import { formatChapterTime, isZeroChapterTime } from '../time.ts';

export const YOUTUBE_MIN_CHAPTERS = 3;

export interface ChapterExportResult {
  text: string;
  markCount: number;
  needsMoreForYoutube: boolean;
}

export function buildChapterBlock(
  marks: TimestampMark[],
  opts: { prependStreamStart: boolean } = { prependStreamStart: true },
): ChapterExportResult {
  const sorted = [...marks].sort((a, b) => a.elapsedMs - b.elapsedMs);
  const lines: string[] = [];

  const first = sorted[0];
  const alreadyZero = first && isZeroChapterTime(first.elapsedMs);
  if (opts.prependStreamStart && !alreadyZero) {
    lines.push(`0:00 Stream start`);
  }

  for (const mark of sorted) {
    const title = mark.title.trim() || 'Mark';
    lines.push(`${formatChapterTime(mark.elapsedMs)} ${title}`);
  }

  const publishedLines = lines.filter((l) => !l.startsWith('#'));
  return {
    text: publishedLines.join('\n'),
    markCount: sorted.length,
    needsMoreForYoutube: publishedLines.length < YOUTUBE_MIN_CHAPTERS,
  };
}
