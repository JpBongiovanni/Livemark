import { loadStore, saveOptions } from '../shared/storage';

async function init(): Promise<void> {
  const { options } = await loadStore();
  const title = document.getElementById('defaultMarkTitle') as HTMLInputElement;
  const prepend = document.getElementById('autoPrependStreamStart') as HTMLInputElement;
  const ts = document.getElementById('transcriptTimestamps') as HTMLInputElement;
  const voice = document.getElementById('voiceTitles') as HTMLInputElement;
  const off = document.getElementById('defaultOffsetSec') as HTMLInputElement;
  title.value = options.defaultMarkTitle;
  prepend.checked = options.autoPrependStreamStart;
  ts.checked = options.transcriptTimestamps;
  voice.checked = options.voiceTitles;
  off.value = String(Math.round(options.defaultOffsetMs / 1000));

  const persist = () => {
    void saveOptions({
      defaultMarkTitle: title.value,
      autoPrependStreamStart: prepend.checked,
      transcriptTimestamps: ts.checked,
      defaultOffsetMs: Number(off.value) * 1000 || 0,
      voiceTitles: voice.checked,
    });
    void chrome.runtime.sendMessage({ type: voice.checked ? 'VOICE_ENABLE' : 'VOICE_DISABLE' });
  };
  title.addEventListener('change', persist);
  prepend.addEventListener('change', persist);
  ts.addEventListener('change', persist);
  voice.addEventListener('change', persist);
  off.addEventListener('change', persist);

  const status = document.getElementById('shortcut-status');
  try {
    const cmds = await chrome.commands.getAll();
    const save = cmds.find((c) => c.name === 'save-mark');
    const panel = cmds.find((c) => c.name === 'open-panel');
    if (status) {
      status.textContent = save?.shortcut
        ? `Chrome binding: Save mark ${save.shortcut}${panel?.shortcut ? ` · Panel ${panel.shortcut}` : ''}`
        : 'Chrome has not bound Alt+Shift+S (typical for unpacked extensions). Click below to assign it, or just press Alt+Shift+S while the YouTube tab or the Livemark panel is focused.';
    }
  } catch {
    if (status) status.textContent = 'Open Chrome shortcut settings to bind Alt+Shift+S.';
  }
  document.getElementById('open-shortcuts')?.addEventListener('click', () => {
    void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  });
}

void init();
