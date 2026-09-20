import { Captions, Radio, RotateCcw, Tv } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatClock, applyOffset } from "@/lib/streampost";
import { useDemoStore } from "@/lib/demo-store";

export function PlayerStage() {
  const onYoutube = useDemoStore((s) => s.onYoutube);
  const ccOn = useDemoStore((s) => s.ccOn);
  const session = useDemoStore((s) => s.session);
  const rawElapsedMs = useDemoStore((s) => s.rawElapsedMs);
  const lastCaptionText = useDemoStore((s) => s.lastCaptionText);
  const setOnYoutube = useDemoStore((s) => s.setOnYoutube);
  const setCcOn = useDemoStore((s) => s.setCcOn);
  const setStatus = useDemoStore((s) => s.setStatus);
  const loadSample = useDemoStore((s) => s.loadSample);
  const resetSession = useDemoStore((s) => s.resetSession);

  const elapsed = applyOffset(rawElapsedMs, session.timeOffsetMs);
  const live = session.status === "live";
  const progress = Math.min(100, (rawElapsedMs / (3 * 3600 * 1000)) * 100);

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="player-wash relative aspect-video w-full overflow-hidden">
        <div className="player-grid absolute inset-0" />
        <div
          className="absolute bottom-10 left-0 h-px bg-paper/70"
          style={{ width: `${Math.max(8, progress)}%` }}
        />
        <div className="absolute left-4 top-4 flex items-center gap-2">
          <Badge variant={live && onYoutube ? "live" : "ended"}>
            <span
              className={`size-1.5 rounded-full bg-live ${live && onYoutube ? "live-dot" : ""}`}
            />
            {onYoutube ? session.status : "offline"}
          </Badge>
          <span className="font-mono text-xs text-muted-foreground">{session.videoId}</span>
        </div>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-faint">
            Simulated live
          </p>
          <h2 className="max-w-lg text-xl font-medium tracking-tight text-foreground sm:text-2xl">
            {session.title}
          </h2>
          <p className="font-mono text-3xl tabular-nums text-paper sm:text-4xl">
            {formatClock(elapsed)}
          </p>
        </div>
        {ccOn && onYoutube && lastCaptionText ? (
          <div className="absolute inset-x-0 bottom-4 mx-auto max-w-xl px-4">
            <p className="rounded-md bg-ink/80 px-3 py-2 text-center text-sm text-paper">
              {lastCaptionText}
            </p>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 border-t border-border p-3 sm:flex-row sm:flex-wrap sm:items-center">
        <Button
          type="button"
          variant={ccOn ? "default" : "secondary"}
          size="sm"
          onClick={() => setCcOn(!ccOn)}
          aria-pressed={ccOn}
        >
          <Captions />
          {ccOn ? "CC on" : "CC off"}
        </Button>
        <Button
          type="button"
          variant="live"
          size="sm"
          onClick={() => setStatus(live ? "ended" : "live")}
        >
          <Radio />
          {live ? "End live" : "Go live"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => setOnYoutube(!onYoutube)}
        >
          <Tv />
          {onYoutube ? "Leave YouTube" : "Open live"}
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={() => loadSample()}>
          Load sample
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => resetSession()}>
          <RotateCcw />
          Reset session
        </Button>
      </div>
    </section>
  );
}
