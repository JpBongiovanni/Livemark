import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { PlayerStage } from "@/components/studio/player-stage";
import { SidePanel } from "@/components/studio/side-panel";
import { AppHeader } from "@/components/studio/app-header";
import { bindDemoPersist, hydrateDemoStore, useDemoStore } from "@/lib/demo-store";

export function StudioShell() {
  const [mounted, setMounted] = useState(false);
  const saveMark = useDemoStore((s) => s.saveMark);
  const onYoutube = useDemoStore((s) => s.onYoutube);
  const ingestCaption = useDemoStore((s) => s.ingestCaption);
  const tick = useDemoStore((s) => s.tick);
  const ccOn = useDemoStore((s) => s.ccOn);
  const status = useDemoStore((s) => s.session.status);

  useEffect(() => {
    setMounted(true);
    hydrateDemoStore();
    bindDemoPersist();
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const id = window.setInterval(() => tick(250), 250);
    return () => window.clearInterval(id);
  }, [tick, mounted]);

  useEffect(() => {
    if (!mounted || !ccOn || status !== "live" || !onYoutube) return;
    const id = window.setInterval(() => ingestCaption(), 3800);
    ingestCaption();
    return () => window.clearInterval(id);
  }, [ccOn, status, onYoutube, ingestCaption, mounted]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.altKey && e.shiftKey)) return;
      if (e.code === "KeyS") {
        e.preventDefault();
        saveMark("", "hotkey");
        document.getElementById("mark-title")?.focus();
      }
      if (e.code === "KeyE") {
        e.preventDefault();
        document.getElementById("mark-title")?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveMark]);

  return (
    <div className="min-h-dvh bg-background">
      <AppHeader />

      <main className="mx-auto grid max-w-7xl gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="order-1 lg:col-start-1">
          <p className="mb-3 max-w-xl text-sm text-muted-foreground">
            Owner-only YouTube Live side panel. Save timestamp marks while you stream, keep
            live captions, then export chapters, transcript, SBV, and SRT.
          </p>
          <PlayerStage />
        </div>
        <div className="order-2 lg:col-start-2 lg:row-span-2">
          <SidePanel />
        </div>
        <div className="order-3 lg:col-start-1">
          <HowItWorks />
        </div>
      </main>
    </div>
  );
}

function HowItWorks() {
  return (
    <section className="rounded-xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-sm font-semibold tracking-tight">How the owner workflow runs</h2>
        <Link
          to="/help"
          className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          Full help
        </Link>
      </div>
      <ol className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <li>
          <p className="font-mono text-[11px] text-faint">01</p>
          <p className="mt-1 text-sm font-medium">Mark the live</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Hit Alt+Shift+S or Save mark. Titles stay editable.
          </p>
        </li>
        <li>
          <p className="font-mono text-[11px] text-faint">02</p>
          <p className="mt-1 text-sm font-medium">Leave CC on</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Live captions on the player feed the transcript. Marks still work if CC is off.
          </p>
        </li>
        <li>
          <p className="font-mono text-[11px] text-faint">03</p>
          <p className="mt-1 text-sm font-medium">Align to the VOD</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Live time is not replay time. Pick one mark, scrub the VOD to that
            frame, Align. Then export.
          </p>
        </li>
        <li>
          <p className="font-mono text-[11px] text-faint">04</p>
          <p className="mt-1 text-sm font-medium">Export once</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Copy chapters, download .txt / .sbv / .srt. YouTube needs 3+ chapter
            lines. No fake placeholders.
          </p>
        </li>
      </ol>
      <p className="mt-5 text-sm text-muted-foreground">
        Chrome 120+: load unpacked from the unzipped Livemark folder, pin the icon, open a YouTube
        live. This studio uses the same exporters as the extension so you can try the path here.
      </p>
    </section>
  );
}
