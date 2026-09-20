/** Page-level fallback when Chrome has not bound unpacked-extension commands. */

export function isLivemarkHotkey(e: KeyboardEvent): 'save-mark' | 'open-panel' | null {
  if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.repeat) return null;
  if (e.code === 'KeyS' || e.key === 'S' || e.key === 's') return 'save-mark';
  if (e.code === 'KeyE' || e.key === 'E' || e.key === 'e') return 'open-panel';
  return null;
}
