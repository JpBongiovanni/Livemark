import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  applyOffset,
  buildChapterBlock,
  buildSbv,
  buildSrt,
  buildTranscript,
  formatClock,
  parseClockInput,
  sbvFilename,
  srtFilename,
  transcriptFilename,
} from "@/lib/streampost";
import { useDemoStore } from "@/lib/demo-store";

function download(filename: string, text: string) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function SidePanel() {
  const onYoutube = useDemoStore((s) => s.onYoutube);
  const ccOn = useDemoStore((s) => s.ccOn);
  const session = useDemoStore((s) => s.session);
  const marksRaw = useDemoStore((s) => s.marks);
  const cuesRaw = useDemoStore((s) => s.cues);
  const rawElapsedMs = useDemoStore((s) => s.rawElapsedMs);
  const autoPrependStreamStart = useDemoStore((s) => s.autoPrependStreamStart);
  const transcriptTimestamps = useDemoStore((s) => s.transcriptTimestamps);
  const chrono = useDemoStore((s) => s.chrono);
  const saveMark = useDemoStore((s) => s.saveMark);
  const updateMark = useDemoStore((s) => s.updateMark);
  const deleteMark = useDemoStore((s) => s.deleteMark);
  const nudgeOffset = useDemoStore((s) => s.nudgeOffset);
  const setOffsetSeconds = useDemoStore((s) => s.setOffsetSeconds);
  const alignMarkToVod = useDemoStore((s) => s.alignMarkToVod);
  const setChrono = useDemoStore((s) => s.setChrono);
  const setAutoPrepend = useDemoStore((s) => s.setAutoPrepend);
  const setTranscriptTimestamps = useDemoStore((s) => s.setTranscriptTimestamps);
  const draftTitle = useDemoStore((s) => s.draftTitle);
  const setDraftTitle = useDemoStore((s) => s.setDraftTitle);
  const voiceEnabled = useDemoStore((s) => s.voiceEnabled);
  const voiceInterim = useDemoStore((s) => s.voiceInterim);
  const voiceLastFinal = useDemoStore((s) => s.voiceLastFinal);
  const voiceError = useDemoStore((s) => s.voiceError);
  const setVoiceEnabled = useDemoStore((s) => s.setVoiceEnabled);
  const setVoiceHeard = useDemoStore((s) => s.setVoiceHeard);
  const ingestSpeech = useDemoStore((s) => s.ingestSpeech);
  const [alignMarkId, setAlignMarkId] = useState("");
  const [alignVod, setAlignVod] = useState("");
  const [alignError, setAlignError] = useState("");

  useEffect(() => {
    if (!voiceEnabled) return;
    type Rec = {
      continuous: boolean;
      interimResults: boolean;
      lang: string;
      start: () => void;
      stop: () => void;
      onresult: ((event: {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean; 0?: { transcript?: string } }>;
      }) => void) | null;
      onerror: ((event: { error: string }) => void) | null;
    };
    const w = window as unknown as {
      SpeechRecognition?: new () => Rec;
      webkitSpeechRecognition?: new () => Rec;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setVoiceHeard({ error: "Speech recognition is not available in this browser." });
      return;
    }
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = navigator.language || "en-US";
    rec.onresult = (event) => {
      let interim = "";
      let finals = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) finals += `${piece} `;
        else interim += piece;
      }
      const finalText = finals.replace(/\s+/g, " ").trim();
      const interimText = interim.replace(/\s+/g, " ").trim();
      if (interimText) setVoiceHeard({ interim: interimText, error: "" });
      if (finalText) ingestSpeech(finalText);
    };
    rec.onerror = (event) => {
      if (event.error === "no-speech" || event.error === "aborted") return;
      setVoiceHeard({
        error:
          event.error === "not-allowed"
            ? "Microphone blocked. Allow mic for this page."
            : event.error,
      });
    };
    try {
      rec.start();
    } catch {
      /* already started */
    }
    return () => {
      try {
        rec.stop();
      } catch {
        /* ignore */
      }
    };
  }, [voiceEnabled, ingestSpeech, setVoiceHeard]);

  const offset = session.timeOffsetMs;

  const marks = useMemo(
    () =>
      marksRaw.map((m) => ({
        ...m,
        elapsedMs: applyOffset(m.rawElapsedMs, offset),
      })),
    [marksRaw, offset],
  );
  const cues = useMemo(
    () =>
      cuesRaw.map((c) => ({
        ...c,
        startMs: applyOffset(c.startMs, offset),
        endMs: applyOffset(c.endMs, offset),
      })),
    [cuesRaw, offset],
  );

  const ordered = useMemo(() => {
    const copy = [...marks];
    copy.sort((a, b) => (chrono ? a.elapsedMs - b.elapsedMs : b.createdAtMs - a.createdAtMs));
    return copy;
  }, [marks, chrono]);

  const chapters = buildChapterBlock(marks, { prependStreamStart: autoPrependStreamStart });
  const canExport = marks.length + cues.length > 0;
  const previewCues = [...cues].sort((a, b) => b.startMs - a.startMs).slice(0, 20);
  const elapsed = applyOffset(rawElapsedMs, offset);
  const live = session.status === "live";

  function submitMark(source: "hotkey" | "button") {
    saveMark(draftTitle, source);
    toast("Mark saved");
  }

  if (!onYoutube) {
    return (
      <aside className="flex min-h-[28rem] flex-col rounded-xl border border-border bg-surface p-6 text-center lg:sticky lg:top-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">
          Livemark
        </p>
        <h2 className="mt-4 text-lg font-semibold tracking-tight">No YouTube live</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Open a YouTube live to start a session.
        </p>
        <p className="mt-auto pt-8 text-xs text-faint">
          Owner mode — collaborator access coming later.
        </p>
      </aside>
    );
  }

  return (
    <aside className="flex flex-col gap-3 rounded-xl border border-border bg-background p-3 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-auto">
      <header className="rounded-lg border border-border bg-surface p-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">
          Livemark
        </p>
        <h2 className="mt-1 text-[15px] font-semibold leading-snug tracking-tight">
          {session.title}
        </h2>
        <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
          <Badge variant={live ? "live" : "ended"}>
            <span className={`size-1.5 rounded-full bg-live ${live ? "live-dot" : ""}`} />
            {session.status}
          </Badge>
          <span>{session.videoId}</span>
          <span className="tabular-nums">{formatClock(elapsed)}</span>
        </div>
      </header>

      <section className="rounded-lg border border-border bg-surface p-3">
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
          Offset
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => nudgeOffset(-5000)}>
            −5s
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={() => nudgeOffset(-1000)}>
            −1s
          </Button>
          <div className="min-w-16 text-center font-mono text-sm tabular-nums">
            {offset >= 0 ? "+" : ""}
            {(offset / 1000).toFixed(1)}s
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={() => nudgeOffset(1000)}>
            +1s
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={() => nudgeOffset(5000)}>
            +5s
          </Button>
          <Input
            type="number"
            step={1}
            aria-label="Offset seconds"
            className="h-9 w-[4.5rem]"
            value={Math.round(offset / 1000)}
            onChange={(e) => setOffsetSeconds(Number(e.target.value))}
          />
        </div>
        <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
          Align to VOD
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Open the replay, find one moment you marked live, type that VOD time. Every
          chapter and caption shifts by the same amount.
        </p>
        <form
          className="mt-2 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const markId = alignMarkId || marksRaw[0]?.id;
            if (!markId) {
              setAlignError("Save a mark first.");
              return;
            }
            const vodMs = parseClockInput(alignVod);
            if (vodMs == null) {
              setAlignError("Use 12:47 or 1:12:47");
              return;
            }
            if (!alignMarkToVod(markId, vodMs)) {
              setAlignError("That mark is gone.");
              return;
            }
            setAlignError("");
            const next = useDemoStore.getState().session.timeOffsetMs;
            toast(
              `Offset ${next >= 0 ? "+" : ""}${(next / 1000).toFixed(1)}s — re-export SBV`,
            );
          }}
        >
          <select
            aria-label="Mark to align"
            className="h-9 w-full rounded-sm border border-border bg-subtle px-2 text-sm"
            value={alignMarkId}
            onChange={(e) => setAlignMarkId(e.target.value)}
          >
            <option value="">
              {marksRaw.length ? "Choose a mark" : "No marks yet"}
            </option>
            {marksRaw.map((m) => (
              <option key={m.id} value={m.id}>
                {formatClock(applyOffset(m.rawElapsedMs, offset))} {m.title}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <Input
              placeholder="Time on VOD — 12:47"
              aria-label="VOD timestamp"
              value={alignVod}
              onChange={(e) => {
                setAlignVod(e.target.value);
                setAlignError("");
              }}
            />
            <Button type="submit" disabled={!marksRaw.length}>
              Align
            </Button>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!marksRaw.length}
            onClick={() => {
              const markId = alignMarkId || marksRaw[0]?.id;
              if (!markId) return;
              if (!alignMarkToVod(markId, rawElapsedMs)) {
                setAlignError("That mark is gone.");
                return;
              }
              setAlignVod(formatClock(rawElapsedMs));
              setAlignError("");
              const next = useDemoStore.getState().session.timeOffsetMs;
              toast(
                `Offset ${next >= 0 ? "+" : ""}${(next / 1000).toFixed(1)}s from current clock`,
              );
            }}
          >
            Mark is here
          </Button>
        </form>
        {alignError ? <p className="mt-2 text-xs text-warn">{alignError}</p> : null}
      </section>

      <section className="rounded-lg border border-border bg-surface p-3">
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
          Voice titles
        </h3>
        <Button
          type="button"
          size="sm"
          variant={voiceEnabled ? "default" : "secondary"}
          onClick={() => setVoiceEnabled(!voiceEnabled)}
        >
          {voiceEnabled ? "Listening" : "Listen to mic"}
        </Button>
        <p className="mt-2 text-xs text-muted-foreground">
          {voiceError
            ? voiceError
            : voiceEnabled
              ? voiceInterim || voiceLastFinal
                ? `Heard: ${voiceInterim || voiceLastFinal}`
                : "Speak, then save a mark. Uses your mic on the live clock — not delayed YouTube CC."
              : "Optional. Smash a mark and the title is what you just said."}
        </p>
      </section>

      <section className="rounded-lg border border-border bg-surface p-3">
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
          New mark
        </h3>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submitMark("button");
          }}
        >
          <Input
            id="mark-title"
            maxLength={80}
            placeholder="What you just said, or type a title"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            aria-label="Mark title"
          />
          <Button type="submit">Save mark</Button>
        </form>
      </section>

      <section className="rounded-lg border border-border bg-surface p-3">
        <div className="mb-2 flex items-center gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
            Marks
          </h3>
          <button
            type="button"
            className="ml-auto text-xs text-muted-foreground"
            onClick={() => setChrono(!chrono)}
          >
            {chrono ? "Chronological" : "Newest first"}
          </button>
        </div>
        <div className="mark-list flex max-h-56 flex-col gap-1.5 overflow-auto">
          {ordered.length ? (
            ordered.map((m) => (
              <div
                key={m.id}
                className="grid grid-cols-[auto_1fr_auto] items-center gap-2 rounded-md bg-subtle p-2"
              >
                <time className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {formatClock(m.elapsedMs)}
                </time>
                <Input
                  className="h-9"
                  value={m.title}
                  aria-label={`Edit mark ${m.title}`}
                  onChange={(e) => updateMark(m.id, e.target.value)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => deleteMark(m.id)}
                >
                  Delete
                </Button>
              </div>
            ))
          ) : (
            <p className="py-2 text-xs text-muted-foreground">
              No marks yet. Press Alt+Shift+S during the live.
            </p>
          )}
        </div>
        {chapters.needsMoreForYoutube ? (
          <p className="mt-2 text-xs text-warn">
            Add at least 3 marks for YouTube chapters to activate.
          </p>
        ) : null}
      </section>

      <section className="rounded-lg border border-border bg-surface p-3">
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
          Transcript preview
        </h3>
        {ccOn || previewCues.length ? (
          <div className="cue-list max-h-44 overflow-auto">
            {previewCues.length ? (
              previewCues.map((c) => (
                <div
                  key={c.id}
                  className="border-b border-border py-1.5 text-xs text-muted-foreground last:border-0"
                >
                  <b className="mr-2 font-mono font-medium text-foreground tabular-nums">
                    {formatClock(c.startMs)}
                  </b>
                  {c.text}
                </div>
              ))
            ) : (
              <p className="py-2 text-xs text-muted-foreground">Waiting for caption chips…</p>
            )}
          </div>
        ) : (
          <p className="py-2 text-xs text-muted-foreground">
            CC not detected. Enable Live captions / CC on the YouTube player so Livemark can
            accumulate cues.
          </p>
        )}
      </section>

      <section className="rounded-lg border border-border bg-surface p-3">
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
          Export
        </h3>
        <div className="mb-3 flex flex-col gap-2 text-xs text-muted-foreground">
          <Label className="flex items-center gap-2 text-foreground">
            <input
              type="checkbox"
              className="size-4 accent-paper"
              checked={autoPrependStreamStart}
              onChange={(e) => setAutoPrepend(e.target.checked)}
              suppressHydrationWarning
            />
            Auto-prepend Stream start
          </Label>
          <Label className="flex items-center gap-2 text-foreground">
            <input
              type="checkbox"
              className="size-4 accent-paper"
              checked={transcriptTimestamps}
              onChange={(e) => setTranscriptTimestamps(e.target.checked)}
              suppressHydrationWarning
            />
            Caption timestamps in transcript
          </Label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!canExport}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(chapters.text);
                toast("Chapters copied");
              } catch {
                toast("Select the chapter block below");
              }
            }}
          >
            Copy chapters
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!canExport}
            onClick={() =>
              download(
                transcriptFilename(session.videoId),
                buildTranscript(cues, { timestamps: transcriptTimestamps }),
              )
            }
          >
            Download .txt
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!canExport}
            onClick={() => download(sbvFilename(session.videoId), buildSbv(cues))}
          >
            Download .sbv
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!canExport}
            onClick={() => download(srtFilename(session.videoId), buildSrt(cues))}
          >
            Download .srt
          </Button>
        </div>
        {chapters.text ? (
          <pre className="mt-3 max-h-36 overflow-auto rounded-md bg-subtle p-3 font-mono text-[11px] leading-relaxed text-paper">
            {chapters.text}
          </pre>
        ) : null}
      </section>

      <p className="pb-1 text-center text-[11px] text-faint">
        Owner mode — collaborator access coming later.
      </p>
    </aside>
  );
}
