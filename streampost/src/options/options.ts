import { loadStore, saveOptions } from '../shared/storage';

async function init(): Promise<void> {
  const { options } = await loadStore();
  const title = document.getElementById('defaultMarkTitle') as HTMLInputElement;
  const prepend = document.getElementById('autoPrependStreamStart') as HTMLInputElement;
  const ts = document.getElementById('transcriptTimestamps') as HTMLInputElement;
  const off = document.getElementById('defaultOffsetSec') as HTMLInputElement;
  title.value = options.defaultMarkTitle;
  prepend.checked = options.autoPrependStreamStart;
  ts.checked = options.transcriptTimestamps;
  off.value = String(Math.round(options.defaultOffsetMs / 1000));

  const persist = () => {
    void saveOptions({
      defaultMarkTitle: title.value,
      autoPrependStreamStart: prepend.checked,
      transcriptTimestamps: ts.checked,
      defaultOffsetMs: Number(off.value) * 1000 || 0,
    });
  };
  title.addEventListener('change', persist);
  prepend.addEventListener('change', persist);
  ts.addEventListener('change', persist);
  off.addEventListener('change', persist);
}

void init();
