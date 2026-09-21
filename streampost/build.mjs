import { build } from 'vite';
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(root, 'dist');

const entries = [
  { entry: resolve(root, 'src/background/serviceWorker.ts'), fileName: 'service-worker.js', name: 'LivemarkSW' },
  { entry: resolve(root, 'src/content/youtubeContent.ts'), fileName: 'content.js', name: 'LivemarkContent' },
  { entry: resolve(root, 'src/content/captionBridge.ts'), fileName: 'caption-bridge.js', name: 'LivemarkCaptionBridge' },
  { entry: resolve(root, 'src/sidepanel/sidepanel.ts'), fileName: 'sidepanel.js', name: 'LivemarkPanel' },
  { entry: resolve(root, 'src/options/options.ts'), fileName: 'options.js', name: 'LivemarkOptions' },
  { entry: resolve(root, 'src/offscreen/speech.ts'), fileName: 'offscreen.js', name: 'LivemarkSpeech' },
];

let first = true;
for (const e of entries) {
  await build({
    configFile: false,
    root,
    logLevel: 'warn',
    build: {
      emptyOutDir: first,
      outDir,
      sourcemap: false,
      minify: false,
      lib: {
        entry: e.entry,
        name: e.name,
        formats: ['iife'],
        fileName: () => e.fileName,
      },
      rollupOptions: {
        output: { inlineDynamicImports: true },
      },
    },
  });
  first = false;
}

mkdirSync(resolve(outDir, 'sidepanel'), { recursive: true });
mkdirSync(resolve(outDir, 'options'), { recursive: true });
mkdirSync(resolve(outDir, 'offscreen'), { recursive: true });
mkdirSync(resolve(outDir, 'icons'), { recursive: true });

const panelHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Livemark</title>
    <link rel="stylesheet" href="sidepanel.css" />
  </head>
  <body>
    <div id="app"></div>
    <script src="../sidepanel.js"></script>
  </body>
</html>
`;
const optionsHtml = readFileSync(resolve(root, 'src/options/index.html'), 'utf8')
  .replace('./options.css', 'options.css')
  .replace('<script type="module" src="./options.ts"></script>', '<script src="../options.js"></script>');

writeFileSync(resolve(outDir, 'sidepanel/index.html'), panelHtml);
writeFileSync(resolve(outDir, 'options/index.html'), optionsHtml);
cpSync(resolve(root, 'src/offscreen/index.html'), resolve(outDir, 'offscreen/index.html'));
cpSync(resolve(root, 'src/sidepanel/sidepanel.css'), resolve(outDir, 'sidepanel/sidepanel.css'));
cpSync(resolve(root, 'src/options/options.css'), resolve(outDir, 'options/options.css'));
cpSync(resolve(root, 'manifest.json'), resolve(outDir, 'manifest.json'));
cpSync(resolve(root, 'README.md'), resolve(outDir, 'README.md'));

const iconsSrc = resolve(root, 'public/icons');
if (existsSync(iconsSrc)) cpSync(iconsSrc, resolve(outDir, 'icons'), { recursive: true });

const zipBase = resolve(root, '../public/livemark-unpacked');
try {
  execFileSync('python3', ['-c', 'import shutil, sys; shutil.make_archive(sys.argv[1], "zip", sys.argv[2])', zipBase, outDir], {
    stdio: 'inherit',
  });
} catch (err) {
  console.warn('zip skipped', err);
}

console.log('Livemark unpacked build →', outDir);
