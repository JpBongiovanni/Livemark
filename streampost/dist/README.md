# Livemark

Owner-only YouTube Live post-production side panel. During a live, hit a hotkey to save a timestamp + title. The extension silently accumulates live caption cues. When the broadcast ends, export YouTube chapters, a plain transcript, `.sbv`, and `.srt`.

v1 is owner-only. Storage, session model, and UI shell are structured so a later mod/editor mode can land without a rewrite.

## Install (unpacked)

```bash
cd streampost
npm run build
```

From the repo root you can also run `npm run ext:build`.

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** and select this unzipped folder (the one with `manifest.json`)
4. Pin the Livemark icon
5. Open a YouTube **live** (live captions / CC on the player if you want a transcript)
6. Open the side panel from the toolbar icon (or `Alt+Shift+E`)

## Default hotkeys

| Action | Shortcut |
| --- | --- |
| Save a mark | `Alt+Shift+S` |
| Open side panel | `Alt+Shift+E` |

Change them in `chrome://extensions/shortcuts`.

## What you get

- **Copy chapters** — `0:00 Title` block for the VOD description. YouTube needs **at least 3** chapter lines to render chapters; the UI warns if you have fewer. No fake placeholder chapters are inserted.
- **Download .txt** — plain transcript, one cue per line, `[M:SS]` prefix on by default.
- **Download .sbv** — YouTube native captions.
- **Download .srt** — standard SubRip.

Offset is applied to exported times. Live `video.currentTime` is not VOD `0:00`. After the replay processes, pick one mark, type its time on the VOD (or press **Mark is here** while that frame is on screen). Every chapter and caption, including `.sbv`, shifts by that amount. ±1s / ±5s remain for a last tweak.

## Known limits

- Live **CC must be on** for transcript / SBV / SRT capture. Marks still work without CC.
- No tab audio capture, Whisper, or YouTube Data API in v1.
- Last **20 sessions** kept locally (FIFO).
- Do not scrape signed YouTube internals; we only read public player state + caption DOM.

## Options

`chrome://extensions` → Livemark → Details → Extension options.

- Default mark title
- Auto-prepend “Stream start”
- Caption timestamps in transcript
- Default offset
- Placeholders for YouTube account + invite mods (disabled)

## Dev

```bash
npm run build   # icons + dist/
npm test        # exporter unit tests
```

Requires Chrome 120+.

This workspace also ships an in-browser studio that uses the same exporters, so the owner workflow can be tried without loading the unpacked build.
