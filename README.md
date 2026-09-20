# Livemark

Owner-only YouTube Live post-production. Save timestamp marks while you stream, capture live captions, then export chapters, a transcript, `.sbv`, and `.srt`.

This repo contains:

- **Chrome extension** — Manifest V3 side panel in `streampost/`
- **Studio** — in-browser practice UI that uses the same exporters

v1 is local and owner-only. No Whisper, no YouTube Data API, no account connect.

## Chrome install (unpacked)

1. Build: `npm install` then `npm run ext:build`
2. Chrome → `chrome://extensions` → Developer mode → **Load unpacked**
3. Select `streampost/dist` (or unzip `public/livemark-unpacked.zip`)
4. Pin Livemark. Open a YouTube live. `Alt+Shift+S` marks, `Alt+Shift+E` opens the panel.

Live captions / CC must be on for transcript / SBV / SRT. Align one mark to the VOD clock before you export — live time is not replay time.

Full notes: [streampost/README.md](streampost/README.md)
